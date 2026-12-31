import pytest

from app.findings import find_issues, indexable_columns
from app.plan_parser import parse_explain_result


def _scan(**extra) -> dict:
    return {
        "Node Type": "Seq Scan",
        "Relation Name": "sales",
        "Plan Rows": 10,
        "Actual Rows": 10,
        "Actual Loops": 1,
        "Actual Total Time": 1.0,
        **extra,
    }


def _find(plan: dict, indexes=None) -> dict:
    analysis = parse_explain_result([{"Plan": plan, "Execution Time": 1.0}])
    return {item.rule: item for item in find_issues(analysis, lambda: indexes or {})}


SELECTIVE = _scan(**{"Filter": "(customer_id = 42)", "Rows Removed by Filter": 99_990})


@pytest.mark.parametrize(
    ("expression", "columns"),
    [
        ("(customer_id = 42)", ["customer_id"]),
        ("((sold_at >= now()) AND (quantity = 3))", ["quantity", "sold_at"]),
        ("((sold_at >= now()) AND (unit_price > '5'::numeric))", ["sold_at"]),
        ("(customer_id = ANY ('{1,2}'::integer[]))", ["customer_id"]),
        ("((code)::text = 'x'::text)", ["code"]),
        ("((quantity = 1) OR (customer_id = 2))", []),
        ("(lower(name) = 'x'::text)", []),
        ("(s.product_id = p.id)", []),
        ("(price > (InitPlan 1).col1)", []),
    ],
)
def test_indexable_columns(expression: str, columns: list[str]) -> None:
    assert indexable_columns(expression) == columns


def test_selective_scan_suggests_an_index_with_evidence() -> None:
    finding = _find(SELECTIVE)["selective-seq-scan"]

    assert finding.index_suggestion.columns == ["customer_id"]
    assert "99,990 of 100,000" in finding.evidence[0]


def test_selective_scan_does_not_suggest_an_existing_index() -> None:
    finding = _find(SELECTIVE, {"sales": [["customer_id", "sold_at"]]})["selective-seq-scan"]

    assert finding.index_suggestion is None
    assert "already exists" in finding.recommendation


def test_scan_that_keeps_most_rows_is_not_reported() -> None:
    plan = _scan(**{"Actual Rows": 90_000, "Plan Rows": 90_000, "Rows Removed by Filter": 10_000})

    assert "selective-seq-scan" not in _find(plan)


def test_misestimate_is_reported_where_it_starts() -> None:
    child = _scan(**{"Plan Rows": 10, "Actual Rows": 5_000})
    plan = {**child, "Node Type": "Sort", "Plans": [child]}

    assert _find(plan)["row-misestimate"].node_id == "0.0"


def test_limit_explains_fewer_rows_unless_a_sort_blocks_it() -> None:
    scan = _scan(**{"Plan Rows": 100_000, "Actual Rows": 10})
    limit = {**_scan(), "Node Type": "Limit"}
    sort = {**_scan(), "Node Type": "Sort"}

    assert "row-misestimate" not in _find({**limit, "Plans": [scan]})
    assert "row-misestimate" in _find({**limit, "Plans": [{**sort, "Plans": [scan]}]})


def test_repeated_inner_scan_is_critical_and_ignores_subplans() -> None:
    init_plan = _scan(**{"Subplan Name": "InitPlan 1"})
    inner = _scan(**{"Actual Loops": 500})
    plan = {**_scan(), "Node Type": "Nested Loop", "Plans": [init_plan, _scan(), inner]}

    finding = _find(plan)["nested-loop-seq-scan"]
    assert finding.severity == "critical"
    assert finding.node_id == "0.2"


@pytest.mark.parametrize(
    "extra",
    [
        {"Node Type": "Sort", "Sort Method": "external merge", "Sort Space Type": "Disk", "Sort Space Used": 4896},
        {"Node Type": "Hash", "Hash Batches": 4},
    ],
)
def test_spills_are_reported(extra: dict) -> None:
    assert "memory-spill" in _find(_scan(**extra))
