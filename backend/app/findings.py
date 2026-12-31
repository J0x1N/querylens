"""Explainable rules that point out potentially expensive plan operations.

Every finding quotes the plan values that triggered it. Rules describe what
PostgreSQL measured; they never claim that a change will help without a test.
"""

from collections.abc import Callable

from pglast import ast, parse_sql
from pglast.enums import A_Expr_Kind, BoolExprType
from pglast.parser import ParseError

from app.plan_parser import walk
from app.schemas import AnalyzeResponse, Finding, IndexSuggestion, PlanNode

IndexColumns = dict[str, list[list[str]]]

MIN_ROWS_REMOVED = 1_000
MIN_REMOVED_SHARE = 0.9
MIN_MISESTIMATE_RATIO = 10
MIN_MISESTIMATE_ROWS = 100
MIN_INNER_LOOPS = 100
MIN_DOMINANT_SHARE = 0.5
MIN_DOMINANT_MS = 5.0
MIN_BLOCKS_READ = 1_000
MAX_SUGGESTED_COLUMNS = 3
# These nodes read all their input before returning rows, so an early stop
# above them does not reach the operations below.
_BLOCKING_NODES = {"Sort", "Aggregate", "Hash", "Bitmap Index Scan"}
_SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}


def _count(value: float) -> str:
    return f"{value:,.0f}"


def _target(node: PlanNode) -> str:
    return f"{node.node_type} on {node.relation_name}" if node.relation_name else node.node_type


def _column_name(expression: object) -> str | None:
    if isinstance(expression, ast.TypeCast):
        type_name = expression.typeName.names[-1].sval
        # varchar columns appear as (column)::text, which an index still serves.
        return _column_name(expression.arg) if type_name == "text" else None
    if isinstance(expression, ast.ColumnRef) and isinstance(expression.fields[-1], ast.String):
        return expression.fields[-1].sval
    return None


def _references_column(value: object) -> bool:
    if isinstance(value, (ast.ColumnRef, ast.SubLink)):
        return True
    if isinstance(value, ast.Node):
        return any(_references_column(getattr(value, field)) for field in value)
    if isinstance(value, (tuple, list)):
        return any(_references_column(item) for item in value)
    return False


def indexable_columns(filter_expression: str) -> list[str]:
    """Return columns compared with constants, equality comparisons first."""
    try:
        clause = parse_sql(f"SELECT 1 WHERE {filter_expression}")[0].stmt.whereClause
    except ParseError:
        # EXPLAIN prints some expressions, such as SubPlan references, that are not SQL.
        return []

    is_and = isinstance(clause, ast.BoolExpr) and clause.boolop == BoolExprType.AND_EXPR
    equality: list[str] = []
    ranges: list[str] = []
    for item in clause.args if is_and else [clause]:
        if not isinstance(item, ast.A_Expr) or _references_column(item.rexpr):
            continue
        column = _column_name(item.lexpr)
        operator = item.name[-1].sval
        if column is None:
            continue
        if operator == "=" and item.kind in (A_Expr_Kind.AEXPR_OP, A_Expr_Kind.AEXPR_OP_ANY):
            equality.append(column)
        elif operator in ("<", "<=", ">", ">=") and item.kind == A_Expr_Kind.AEXPR_OP:
            ranges.append(column)
    # A B-tree can only use one range column to bound the scan.
    return list(dict.fromkeys(equality + ranges[:1]))[:MAX_SUGGESTED_COLUMNS]


def _condition(node: PlanNode, label: str) -> str | None:
    return next((c.value for c in node.conditions if c.label == label), None)


def _selective_scan(node: PlanNode, indexes: Callable[[], IndexColumns]) -> Finding | None:
    if node.node_type != "Seq Scan" or not node.rows_removed_by_filter:
        return None
    removed = node.rows_removed_by_filter * (node.actual_loops or 1)
    read = removed + (node.total_rows or 0)
    share = removed / read
    if removed < MIN_ROWS_REMOVED or share < MIN_REMOVED_SHARE:
        return None

    # PostgreSQL reports a rounded average per loop.
    approximate = "About " if (node.actual_loops or 1) > 1 else ""
    expression = _condition(node, "Filter")
    columns = indexable_columns(expression) if expression else []
    suggestion = None
    recommendation = (
        "The filter cannot be matched to a plain column index. Check whether it can be "
        "rewritten as a direct comparison on a column."
    )
    if columns and node.relation_name:
        existing = indexes().get(node.relation_name, [])
        if any(index[: len(columns)] == columns for index in existing):
            recommendation = (
                f"An index on ({', '.join(columns)}) already exists; the planner estimated "
                "the sequential scan to be cheaper for this filter."
            )
        else:
            suggestion = IndexSuggestion(table=node.relation_name, columns=columns)
            recommendation = (
                f"Test an index on {node.relation_name} ({', '.join(columns)}) in the lab "
                "and compare the measured plans."
            )
    return Finding(
        rule="selective-seq-scan",
        severity="warning",
        node_id=node.id,
        title=f"Most rows read from {node.relation_name} are discarded",
        explanation=(
            "The sequential scan reads the whole table but its filter keeps only a small "
            "part of it. An index can locate those rows directly."
        ),
        evidence=[
            f"{approximate}{_count(removed)} of {_count(read)} rows removed by the filter ({share:.2%})",
            f"Filter: {expression}" if expression else "The plan shows no filter expression",
        ],
        recommendation=recommendation,
        index_suggestion=suggestion,
    )


def _misestimate_ratio(node: PlanNode) -> float:
    if node.estimated_rows is None or node.actual_rows is None or not node.actual_loops:
        return 1
    estimated, actual = max(node.estimated_rows, 1), max(node.actual_rows, 1)
    if max(estimated, actual) < MIN_MISESTIMATE_ROWS:
        return 1
    return max(estimated, actual) / min(estimated, actual)


def _misestimate(node: PlanNode, stopped_early: bool) -> Finding | None:
    ratio = _misestimate_ratio(node)
    if ratio < MIN_MISESTIMATE_RATIO:
        return None
    if stopped_early and node.actual_rows < node.estimated_rows:
        return None
    if any(_misestimate_ratio(child) >= MIN_MISESTIMATE_RATIO for child in node.children):
        return None  # The error comes from below; report it only where it starts.
    direction = "more" if node.actual_rows > node.estimated_rows else "fewer"
    recommendation = (
        f"Run ANALYZE {node.relation_name}. If the estimate stays wrong and the filter "
        "combines related columns, consider CREATE STATISTICS."
        if node.relation_name
        else "Check that the statistics of the tables involved are up to date with ANALYZE."
    )
    return Finding(
        rule="row-misestimate",
        severity="warning",
        node_id=node.id,
        title=f"Row estimate is off by {_count(ratio)}× at {_target(node)}",
        explanation=(
            f"The node returned far {direction} rows than the planner expected. Join order, "
            "join method and memory are chosen from that estimate."
        ),
        evidence=[
            f"Estimated {_count(node.estimated_rows)} rows per loop, "
            f"got {_count(node.actual_rows)}"
        ],
        recommendation=recommendation,
    )


def _repeated_scan(node: PlanNode) -> Finding | None:
    inputs = [child for child in node.children if child.subplan_name is None]
    if node.node_type != "Nested Loop" or len(inputs) < 2:
        return None
    inner = inputs[1]
    if inner.node_type != "Seq Scan" or (inner.actual_loops or 0) < MIN_INNER_LOOPS:
        return None
    return Finding(
        rule="nested-loop-seq-scan",
        severity="critical",
        node_id=inner.id,
        title=f"{inner.relation_name} is scanned in full {_count(inner.actual_loops)} times",
        explanation=(
            "The nested loop repeats this sequential scan for every outer row, so the cost "
            "grows with the product of both inputs."
        ),
        evidence=[
            f"{_count(inner.actual_loops)} loops",
            f"{inner.total_time_ms or 0:,.1f} ms accumulated in the inner scan",
        ],
        recommendation=(
            "Check that the join has an equality condition and that its column on "
            f"{inner.relation_name} is indexed."
        ),
    )


def _spill(node: PlanNode) -> Finding | None:
    if node.sort_space_type == "Disk":
        title = "The sort spilled to disk"
        evidence = [f"{node.sort_method}: {_count(node.sort_space_kb or 0)} kB on disk"]
    elif (node.hash_batches or 0) > 1:
        title = f"The {node.node_type} did not fit in memory"
        evidence = [f"Split into {_count(node.hash_batches)} batches"]
        if node.peak_memory_kb:
            evidence.append(f"Peak memory: {_count(node.peak_memory_kb)} kB")
    else:
        return None
    return Finding(
        rule="memory-spill",
        severity="warning",
        node_id=node.id,
        title=title,
        explanation=(
            "The operation needed more memory than work_mem allows, so PostgreSQL used "
            "temporary files, which are slower than memory."
        ),
        evidence=evidence,
        recommendation=(
            "Reduce the rows or columns that reach this step, or benchmark the query with a "
            "larger work_mem."
        ),
    )


def _dominant(node: PlanNode) -> Finding | None:
    share, time = node.self_time_share or 0, node.self_time_ms or 0
    if share < MIN_DOMINANT_SHARE or time < MIN_DOMINANT_MS:
        return None
    return Finding(
        rule="dominant-operation",
        severity="info",
        node_id=node.id,
        title=f"{_target(node)} takes {share:.0%} of the execution time",
        explanation="Changes to other operations can only affect the remaining time.",
        evidence=[f"{time:,.1f} ms spent in this node, excluding the nodes below it"],
    )


def _cold_reads(node: PlanNode) -> Finding | None:
    if node.children or (node.shared_read_blocks or 0) < MIN_BLOCKS_READ:
        return None
    read, hit = node.shared_read_blocks or 0, node.shared_hit_blocks or 0
    if read < hit:
        return None
    return Finding(
        rule="uncached-reads",
        severity="info",
        node_id=node.id,
        title=f"{_target(node)} read most pages from outside shared buffers",
        explanation=(
            "The pages were not in PostgreSQL's cache. Timings of a first run are not "
            "comparable with later ones."
        ),
        evidence=[f"{_count(read)} blocks read, {_count(hit)} found in cache"],
        recommendation="Run the analysis again before comparing times.",
    )


def _heap_fetches(node: PlanNode) -> Finding | None:
    fetches = node.heap_fetches or 0
    if node.node_type != "Index Only Scan" or fetches < MIN_ROWS_REMOVED:
        return None
    if fetches < (node.total_rows or 0) / 2:
        return None
    return Finding(
        rule="heap-fetches",
        severity="info",
        node_id=node.id,
        title="The index-only scan still visits the table",
        explanation="Pages not marked all-visible force a table lookup for each entry.",
        evidence=[f"{_count(fetches)} heap fetches for {_count(node.total_rows or 0)} rows"],
        recommendation=f"Run VACUUM {node.relation_name} to update its visibility map.",
    )


def _missing_workers(node: PlanNode) -> Finding | None:
    planned, launched = node.workers_planned or 0, node.workers_launched
    if launched is None or launched >= planned:
        return None
    return Finding(
        rule="missing-workers",
        severity="info",
        node_id=node.id,
        title="Fewer parallel workers started than planned",
        explanation="The server had no free workers, so the query ran with less parallelism.",
        evidence=[f"{launched} of {planned} planned workers launched"],
    )


def find_issues(
    analysis: AnalyzeResponse, load_indexes: Callable[[], IndexColumns] = dict
) -> list[Finding]:
    """Evaluate all rules. `load_indexes` is only called when a rule needs it."""
    findings: list[Finding | None] = []

    def visit(node: PlanNode, stopped_early: bool) -> None:
        findings.extend(
            [
                _selective_scan(node, load_indexes),
                _misestimate(node, stopped_early),
                _repeated_scan(node),
                _spill(node),
                _dominant(node),
                _cold_reads(node),
                _heap_fetches(node),
                _missing_workers(node),
            ]
        )
        below = (stopped_early or node.node_type == "Limit") and (
            node.node_type not in _BLOCKING_NODES
        )
        for child in node.children:
            visit(child, below)

    visit(analysis.root, False)
    return sorted(
        (finding for finding in findings if finding),
        key=lambda finding: _SEVERITY_ORDER[finding.severity],
    )


def uses_index(root: PlanNode, index_name: str) -> bool:
    return any(node.index_name == index_name for node in walk(root))
