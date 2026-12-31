from collections.abc import Iterator

from pglast import ast, parse_sql, prettify
from pglast.parser import ParseError


MAX_QUERY_LENGTH = 50_000
_WRITE_NODES = (
    ast.InsertStmt,
    ast.UpdateStmt,
    ast.DeleteStmt,
    ast.MergeStmt,
)


class SQLValidationError(ValueError):
    """A query is not a single, read-only SELECT statement."""


def _walk(value: object) -> Iterator[ast.Node]:
    if isinstance(value, ast.Node):
        yield value
        for field_name in value:
            yield from _walk(getattr(value, field_name))
    elif isinstance(value, (tuple, list)):
        for child in value:
            yield from _walk(child)


def validate_read_query(query: str) -> str:
    normalized = query.strip()
    if not normalized:
        raise SQLValidationError("Write a SQL query to analyze.")
    if len(normalized) > MAX_QUERY_LENGTH:
        raise SQLValidationError(
            f"The query exceeds the limit of {MAX_QUERY_LENGTH} characters."
        )

    try:
        statements = parse_sql(normalized)
    except ParseError as exc:
        raise SQLValidationError("The query has a SQL syntax error.") from exc

    if len(statements) != 1:
        raise SQLValidationError("Only one SQL statement is allowed per analysis.")

    root = statements[0].stmt
    if not isinstance(root, ast.SelectStmt):
        raise SQLValidationError("Only read-only SELECT queries are allowed.")

    for node in _walk(root):
        if isinstance(node, _WRITE_NODES):
            raise SQLValidationError(
                "WITH expressions can only contain read-only queries."
            )
        if isinstance(node, ast.SelectStmt):
            if node.intoClause is not None:
                raise SQLValidationError("SELECT INTO is not allowed.")
            if node.lockingClause:
                raise SQLValidationError("FOR UPDATE/SHARE clauses are not allowed.")

    return normalized



def validate_lab_query(query: str) -> str:
    """Validate a query that runs against a lab volume.

    Volumes are schemas selected through search_path, so a schema-qualified
    table would bypass the chosen volume.
    """
    normalized = validate_read_query(query)
    for node in _walk(parse_sql(normalized)[0].stmt):
        if (
            isinstance(node, ast.RangeVar)
            and node.schemaname
            and node.schemaname not in ("pg_catalog", "information_schema")
        ):
            raise SQLValidationError(
                "Lab queries must use table names without a schema, "
                f"such as {node.relname} instead of {node.schemaname}.{node.relname}."
            )
    return normalized


def format_query(query: str) -> str:
    formatted = prettify(validate_read_query(query), preserve_comments=True)
    return formatted if formatted.rstrip().endswith(";") else f"{formatted.rstrip()};"
