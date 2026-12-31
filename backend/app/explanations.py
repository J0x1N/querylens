"""Plain-language descriptions of PostgreSQL plan operations."""

_OPERATIONS = {
    "Seq Scan": "Reads every row of the table in storage order and keeps the ones that pass the filter. Efficient when most rows are needed or the table is small.",
    "Index Scan": "Walks an index to find matching entries, then visits the table for each one. Efficient when few rows match.",
    "Index Only Scan": "Answers from the index alone. It only visits the table for pages not marked all-visible (heap fetches).",
    "Bitmap Index Scan": "Collects the locations of all matching rows from an index into a bitmap, without reading the table yet.",
    "Bitmap Heap Scan": "Reads the table pages listed in a bitmap, in physical order. A middle ground between an index scan and a sequential scan.",
    "BitmapAnd": "Intersects several bitmaps so only rows matching all index conditions are read.",
    "BitmapOr": "Merges several bitmaps so rows matching any index condition are read.",
    "Tid Scan": "Fetches rows directly by physical location (ctid).",
    "Tid Range Scan": "Reads a range of physical row locations (ctid).",
    "Sample Scan": "Reads a random sample of the table (TABLESAMPLE).",
    "Subquery Scan": "Passes through the rows of a subquery, optionally filtering them.",
    "Function Scan": "Reads the rows returned by a function.",
    "Table Function Scan": "Reads the rows returned by a table function such as XMLTABLE or JSON_TABLE.",
    "Values Scan": "Reads rows from a literal VALUES list.",
    "CTE Scan": "Reads the stored output of a WITH query.",
    "WorkTable Scan": "Reads the rows produced by the previous step of a recursive query.",
    "Nested Loop": "Runs the inner side once for each outer row. Efficient when the outer side is small and the inner side is an indexed lookup.",
    "Hash Join": "Builds an in-memory hash table from one input and probes it with each row of the other. Efficient for large equality joins.",
    "Merge Join": "Walks two inputs sorted on the join key in parallel. Efficient when both sides are already sorted.",
    "Hash": "Loads its input into a hash table for the parent Hash Join.",
    "Sort": "Orders all input rows before returning the first one. It spills to disk when the data exceeds work_mem.",
    "Incremental Sort": "Sorts input that is already ordered by the leading keys, one group at a time.",
    "Aggregate": "Combines rows into aggregate results such as SUM or COUNT.",
    "Group": "Collapses sorted input into one row per group.",
    "WindowAgg": "Computes window functions over partitions of sorted rows.",
    "Unique": "Removes consecutive duplicates from sorted input.",
    "Limit": "Stops once the requested number of rows has been returned, so the operations below it may not run to completion.",
    "Materialize": "Stores its input so the parent can read it repeatedly without recomputing it.",
    "Memoize": "Caches results of the inner side of a nested loop by parameter, avoiding repeated lookups.",
    "Gather": "Collects rows from parallel workers, in no particular order.",
    "Gather Merge": "Collects sorted rows from parallel workers while preserving their order.",
    "Append": "Concatenates the output of several inputs, such as UNION ALL branches or partitions.",
    "Merge Append": "Merges several sorted inputs while preserving their order.",
    "Recursive Union": "Evaluates a recursive WITH query step by step until no new rows appear.",
    "SetOp": "Computes INTERSECT or EXCEPT.",
    "Result": "Computes a result without reading any table.",
    "ProjectSet": "Expands set-returning functions in the SELECT list.",
}

_AGGREGATE_STRATEGIES = {
    "Plain": "Plain strategy: all rows form a single group.",
    "Sorted": "Sorted strategy: input arrives ordered by the group key, so one group is processed at a time.",
    "Hashed": "Hashed strategy: groups are kept in a hash table, so the input needs no ordering.",
    "Mixed": "Mixed strategy: combines hashing and sorting to evaluate several grouping sets.",
}

_JOIN_TYPES = {
    "Left": "Left join: outer rows without a match are kept.",
    "Right": "Right join: inner rows without a match are kept.",
    "Full": "Full join: unmatched rows from both sides are kept.",
    "Semi": "Semi join: returns each outer row at most once if a match exists.",
    "Anti": "Anti join: returns only outer rows without a match.",
    "Right Semi": "Right semi join: returns each inner row at most once if a match exists.",
    "Right Anti": "Right anti join: returns only inner rows without a match.",
}

_PARTIAL_MODES = {
    "Partial": "This is the partial stage: each parallel worker aggregates its own share.",
    "Finalize": "This is the final stage: it combines the partial results of the parallel workers.",
}


def explain_operation(
    node_type: str,
    strategy: str | None = None,
    join_type: str | None = None,
    partial_mode: str | None = None,
) -> str | None:
    parts = [
        _OPERATIONS.get(node_type),
        _AGGREGATE_STRATEGIES.get(strategy or "") if node_type == "Aggregate" else None,
        _JOIN_TYPES.get(join_type or ""),
        _PARTIAL_MODES.get(partial_mode or ""),
    ]
    return " ".join(part for part in parts if part) or None
