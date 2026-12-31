from collections.abc import Iterator
from typing import Any

from app.explanations import explain_operation
from app.schemas import AnalyzeResponse, PlanCondition, PlanNode

_CONDITION_KEYS = (
    "Index Cond",
    "Recheck Cond",
    "Hash Cond",
    "Merge Cond",
    "Join Filter",
    "Filter",
    "One-Time Filter",
    "TID Cond",
    "Order By",
    "Sort Key",
    "Presorted Key",
    "Group Key",
    "Cache Key",
    "Function Name",
    "CTE Name",
)


def _number(value: Any, target: type[int] | type[float]) -> Any:
    if value is None:
        return None
    return target(value)


def _conditions(plan: dict[str, Any]) -> list[PlanCondition]:
    conditions = []
    for key in _CONDITION_KEYS:
        value = plan.get(key)
        if value:
            text = ", ".join(map(str, value)) if isinstance(value, list) else str(value)
            conditions.append(PlanCondition(label=key, value=text))
    return conditions


def _to_node(plan: dict[str, Any], node_id: str = "0", processes: int = 1) -> PlanNode:
    """Convert a plan node; `processes` is how many processes run it in parallel."""
    loops = _number(plan.get("Actual Loops"), int)
    rows = _number(plan.get("Actual Rows"), float)
    time = _number(plan.get("Actual Total Time"), float)
    # PostgreSQL reports per-loop averages. Loops of parallel processes overlap,
    # so elapsed time only accumulates over the loops within one process.
    sequential_loops = None if loops is None else loops / max(1, min(processes, loops))
    launched = _number(plan.get("Workers Launched"), int)
    child_processes = processes if launched is None else launched + 1
    node_type = plan.get("Node Type", "Unknown")

    return PlanNode(
        id=node_id,
        node_type=node_type,
        relation_name=plan.get("Relation Name"),
        schema_name=plan.get("Schema"),
        alias=plan.get("Alias"),
        index_name=plan.get("Index Name"),
        join_type=plan.get("Join Type"),
        strategy=plan.get("Strategy"),
        subplan_name=plan.get("Subplan Name"),
        parallel_aware=bool(plan.get("Parallel Aware")),
        startup_cost=_number(plan.get("Startup Cost"), float),
        total_cost=_number(plan.get("Total Cost"), float),
        estimated_rows=_number(plan.get("Plan Rows"), int),
        actual_rows=_number(rows, int),
        actual_loops=loops,
        actual_startup_time_ms=_number(plan.get("Actual Startup Time"), float),
        actual_total_time_ms=time,
        total_rows=None if rows is None or loops is None else round(rows * loops),
        total_time_ms=(
            None
            if time is None or sequential_loops is None
            else round(time * sequential_loops, 3)
        ),
        rows_removed_by_filter=_number(plan.get("Rows Removed by Filter"), int),
        rows_removed_by_join_filter=_number(plan.get("Rows Removed by Join Filter"), int),
        rows_removed_by_index_recheck=_number(
            plan.get("Rows Removed by Index Recheck"), int
        ),
        heap_fetches=_number(plan.get("Heap Fetches"), int),
        shared_hit_blocks=_number(plan.get("Shared Hit Blocks"), int),
        shared_read_blocks=_number(plan.get("Shared Read Blocks"), int),
        temp_read_blocks=_number(plan.get("Temp Read Blocks"), int),
        temp_written_blocks=_number(plan.get("Temp Written Blocks"), int),
        sort_method=plan.get("Sort Method"),
        sort_space_kb=_number(plan.get("Sort Space Used"), int),
        sort_space_type=plan.get("Sort Space Type"),
        hash_batches=_number(plan.get("Hash Batches", plan.get("HashAgg Batches")), int),
        peak_memory_kb=_number(plan.get("Peak Memory Usage"), int),
        workers_planned=_number(plan.get("Workers Planned"), int),
        workers_launched=launched,
        conditions=_conditions(plan),
        explanation=explain_operation(
            node_type,
            plan.get("Strategy"),
            plan.get("Join Type"),
            plan.get("Partial Mode"),
        ),
        children=[
            _to_node(child, f"{node_id}.{index}", child_processes)
            for index, child in enumerate(plan.get("Plans", []))
        ],
    )


def walk(node: PlanNode) -> Iterator[PlanNode]:
    yield node
    for child in node.children:
        yield from walk(child)


def _is_cte(node: PlanNode) -> bool:
    return (node.subplan_name or "").startswith("CTE ")


def _assign_self_times(root: PlanNode) -> None:
    """Estimate the time spent in each node excluding the nodes below it."""
    nodes = list(walk(root))
    # The time of a WITH query is already contained in the first scan that reads
    # it, not in the node PostgreSQL attaches it to.
    pending_cte_time = {
        f"CTE Scan {node.subplan_name.removeprefix('CTE ')}": node.total_time_ms or 0
        for node in nodes
        if node.subplan_name and _is_cte(node)
    }
    for node in nodes:
        if node.total_time_ms is None:
            continue
        below = sum(
            child.total_time_ms or 0 for child in node.children if not _is_cte(child)
        )
        if node.node_type == "CTE Scan":
            name = next((c.value for c in node.conditions if c.label == "CTE Name"), "")
            below += pending_cte_time.pop(f"CTE Scan {name}", 0)
        node.self_time_ms = round(max(0.0, node.total_time_ms - below), 3)

    total = root.total_time_ms
    if total:
        for node in nodes:
            if node.self_time_ms is not None:
                node.self_time_share = round(min(1.0, node.self_time_ms / total), 4)


def parse_explain_result(result: list[dict[str, Any]]) -> AnalyzeResponse:
    document = result[0]
    root = _to_node(document["Plan"])
    _assign_self_times(root)
    return AnalyzeResponse(
        planning_time_ms=_number(document.get("Planning Time"), float),
        execution_time_ms=_number(document.get("Execution Time"), float),
        root=root,
        raw_plan=result,
    )
