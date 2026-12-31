from app.plan_parser import parse_explain_result, walk


def _node(node_type: str, time: float, loops: int = 1, plans=(), **extra) -> dict:
    return {
        "Node Type": node_type,
        "Actual Total Time": time,
        "Actual Loops": loops,
        "Actual Rows": 10,
        "Plan Rows": 10,
        "Plans": list(plans),
        **extra,
    }


def _parse(plan: dict) -> dict:
    root = parse_explain_result([{"Plan": plan, "Execution Time": 100.0}]).root
    return {node.id: node for node in walk(root)}


def test_ids_encode_the_path_from_the_root() -> None:
    nodes = _parse(_node("Hash Join", 9, plans=[_node("Seq Scan", 1), _node("Hash", 2, plans=[_node("Seq Scan", 1)])]))

    assert list(nodes) == ["0", "0.0", "0.1", "0.1.0"]


def test_self_time_excludes_inputs_and_multiplies_loops() -> None:
    nodes = _parse(
        _node("Nested Loop", 100, plans=[_node("Seq Scan", 10), _node("Index Scan", 0.5, loops=120)])
    )

    assert nodes["0.1"].total_time_ms == 60
    assert nodes["0.1"].total_rows == 1200
    assert nodes["0"].self_time_ms == 30
    assert nodes["0"].self_time_share == 0.3


def test_parallel_loops_overlap_in_time() -> None:
    nodes = _parse(
        _node("Gather", 50, plans=[_node("Seq Scan", 40, loops=3)], **{"Workers Planned": 2, "Workers Launched": 2})
    )

    assert nodes["0.0"].total_time_ms == 40
    assert nodes["0.0"].total_rows == 30
    assert nodes["0"].self_time_ms == 10


def test_cte_time_is_counted_once() -> None:
    cte = _node("Aggregate", 80, plans=[], **{"Subplan Name": "CTE totals", "Parent Relationship": "InitPlan"})
    scan = _node("CTE Scan", 82, **{"CTE Name": "totals"})
    nodes = _parse(_node("Sort", 90, plans=[cte, scan]))

    assert nodes["0"].self_time_ms == 8
    assert nodes["0.0"].self_time_ms == 80
    assert nodes["0.1"].self_time_ms == 2


def test_never_executed_nodes_have_no_time() -> None:
    nodes = _parse(_node("Append", 5, plans=[_node("Seq Scan", 0, loops=0)]))

    assert nodes["0.0"].total_rows == 0
    assert nodes["0.0"].self_time_ms == 0


def test_conditions_and_explanations_are_exposed() -> None:
    nodes = _parse(_node("Sort", 5, **{"Sort Key": ["a", "b DESC"], "Filter": "(a = 1)"}))

    assert {c.label: c.value for c in nodes["0"].conditions} == {
        "Filter": "(a = 1)",
        "Sort Key": "a, b DESC",
    }
    assert "work_mem" in nodes["0"].explanation
