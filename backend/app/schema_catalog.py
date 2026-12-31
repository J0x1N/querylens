"""Reads real table metadata from the PostgreSQL catalog."""

import psycopg

from app.schemas import (
    ColumnInfo,
    IndexInfo,
    RelationshipInfo,
    SchemaResponse,
    TableInfo,
)

_TABLES = """
SELECT c.oid, n.nspname, c.relname,
       CASE WHEN c.reltuples < 0 THEN NULL ELSE c.reltuples::bigint END,
       pg_total_relation_size(c.oid)
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = %s AND c.relkind IN ('r', 'p')
  AND has_table_privilege(c.oid, 'SELECT')
ORDER BY c.relname
"""

_COLUMNS = """
SELECT a.attrelid, a.attname, format_type(a.atttypid, a.atttypmod), NOT a.attnotnull,
       pg_get_expr(d.adbin, d.adrelid),
       EXISTS (
           SELECT 1 FROM pg_index AS i
           WHERE i.indrelid = a.attrelid AND i.indisprimary AND a.attnum = ANY(i.indkey)
       )
FROM pg_attribute AS a
LEFT JOIN pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE a.attrelid = ANY(%s) AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY a.attrelid, a.attnum
"""

_INDEXES = """
SELECT i.indrelid, c.relname, m.amname,
       ARRAY(
           SELECT pg_get_indexdef(i.indexrelid, position, true)
           FROM generate_series(1, i.indnkeyatts) AS position
           ORDER BY position
       ),
       i.indisunique, i.indisprimary, pg_relation_size(c.oid),
       pg_get_indexdef(i.indexrelid)
FROM pg_index AS i
JOIN pg_class AS c ON c.oid = i.indexrelid
JOIN pg_am AS m ON m.oid = c.relam
WHERE i.indrelid = ANY(%s)
ORDER BY i.indisprimary DESC, c.relname
"""

_RELATIONSHIPS = """
SELECT k.conname, k.conrelid, k.confrelid,
       ARRAY(
           SELECT a.attname::text FROM unnest(k.conkey) WITH ORDINALITY AS key(attnum, position)
           JOIN pg_attribute AS a ON a.attrelid = k.conrelid AND a.attnum = key.attnum
           ORDER BY key.position
       ),
       ARRAY(
           SELECT a.attname::text FROM unnest(k.confkey) WITH ORDINALITY AS key(attnum, position)
           JOIN pg_attribute AS a ON a.attrelid = k.confrelid AND a.attnum = key.attnum
           ORDER BY key.position
       )
FROM pg_constraint AS k
WHERE k.contype = 'f' AND k.conrelid = ANY(%s) AND k.confrelid = ANY(%s)
ORDER BY k.conname
"""


def read_schema(connection: psycopg.Connection, schema: str = "public") -> SchemaResponse:
    tables: dict[int, TableInfo] = {}
    for oid, schema_name, name, rows, size in connection.execute(_TABLES, (schema,)):
        tables[oid] = TableInfo(
            schema_name=schema_name,
            name=name,
            estimated_rows=rows,
            total_bytes=size,
            columns=[],
            indexes=[],
        )
    oids = list(tables)

    for oid, name, type_name, nullable, default, primary in connection.execute(
        _COLUMNS, (oids,)
    ):
        tables[oid].columns.append(
            ColumnInfo(
                name=name,
                type=type_name,
                nullable=nullable,
                default=default,
                is_primary_key=primary,
            )
        )

    for oid, name, method, columns, unique, primary, size, definition in connection.execute(
        _INDEXES, (oids,)
    ):
        tables[oid].indexes.append(
            IndexInfo(
                name=name,
                method=method,
                columns=columns,
                is_unique=unique,
                is_primary=primary,
                size_bytes=size,
                definition=definition,
            )
        )

    relationships = [
        RelationshipInfo(
            name=name,
            from_table=tables[source].name,
            from_columns=source_columns,
            to_table=tables[target].name,
            to_columns=target_columns,
        )
        for name, source, target, source_columns, target_columns in connection.execute(
            _RELATIONSHIPS, (oids, oids)
        )
    ]
    database_name = connection.execute("SELECT current_database()").fetchone()[0]
    return SchemaResponse(
        database_name=database_name,
        tables=list(tables.values()),
        relationships=relationships,
    )
