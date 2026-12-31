import { useElementSize } from "../hooks/useElementSize";
import type { DatabaseSchema, TableInfo } from "../types";

const HEADER = 32;
const ROW = 23;
const CARD_BORDER = 2;
const GAP_X = 54;
const GAP_Y = 24;
const MAX_CARD_WIDTH = 230;
const SHORT_TYPES: Record<string, string> = {
  "timestamp with time zone": "timestamptz",
  "timestamp without time zone": "timestamp",
  "character varying": "varchar",
};

/** Referenced tables go to the left of the tables that reference them. */
function tableColumn(schema: DatabaseSchema, name: string, visited: string[] = []): number {
  const parents = schema.relationships
    .filter((item) => item.from_table === name && item.to_table !== name && !visited.includes(item.to_table))
    .map((item) => tableColumn(schema, item.to_table, [...visited, name]) + 1);
  return Math.max(0, ...parents);
}

export function SchemaDiagram({ schema }: { schema: DatabaseSchema }) {
  const [ref, { width }] = useElementSize<HTMLDivElement>();
  const columns = new Map<number, TableInfo[]>();
  schema.tables.forEach((table) => {
    const index = tableColumn(schema, table.name);
    columns.set(index, [...(columns.get(index) ?? []), table]);
  });
  const count = Math.max(...columns.keys(), 0) + 1;
  const cardWidth = Math.max(130, Math.min(MAX_CARD_WIDTH, (width - GAP_X * (count - 1)) / count));
  const left = Math.max(0, (width - cardWidth * count - GAP_X * (count - 1)) / 2);

  const placed = new Map<string, { table: TableInfo; x: number; y: number; column: number }>();
  let height = 0;
  columns.forEach((tables, column) => {
    let y = 0;
    tables.forEach((table) => {
      placed.set(table.name, { table, x: left + column * (cardWidth + GAP_X), y, column });
      y += HEADER + table.columns.length * ROW + GAP_Y;
    });
    height = Math.max(height, y - GAP_Y + CARD_BORDER);
  });

  function anchorY(tableName: string, columnName: string): number {
    const item = placed.get(tableName)!;
    const row = item.table.columns.findIndex((column) => column.name === columnName);
    return item.y + HEADER + (row + 0.5) * ROW;
  }

  return (
    <div className="schema-diagram" ref={ref}>
      {width > 0 && (
        <div style={{ position: "relative", height, minWidth: cardWidth * count + GAP_X * (count - 1) }}>
          <svg className="schema-edges" width="100%" height={height} aria-hidden="true">
            {schema.relationships.map((item) => {
              const from = placed.get(item.from_table);
              const to = placed.get(item.to_table);
              if (!from || !to || from === to) return null;
              const x1 = to.x + cardWidth;
              const y1 = anchorY(item.to_table, item.to_columns[0]);
              const x2 = from.x;
              const y2 = anchorY(item.from_table, item.from_columns[0]);
              const middle = (x1 + x2) / 2;
              return (
                <g key={item.name}>
                  <path d={`M${x1},${y1} C${middle},${y1} ${middle},${y2} ${x2},${y2}`} />
                  <circle cx={x1} cy={y1} r={3} /><circle cx={x2} cy={y2} r={3} />
                  <text x={x1 + 8} y={y1 - 6}>1</text>
                  <text x={x2 - 8} y={y2 - 6} textAnchor="end">N</text>
                </g>
              );
            })}
          </svg>
          {[...placed.values()].map(({ table, x, y, column }) => (
            <article key={table.name} className={`schema-card schema-card--${column % 2}`} style={{ left: x, top: y, width: cardWidth }}>
              <h3 style={{ height: HEADER }}>{table.name}</h3>
              <ul>
                {table.columns.map((item) => (
                  <li key={item.name} style={{ height: ROW }} title={`${item.name} ${item.type}`}>
                    <span className={item.is_primary_key ? "schema-key" : undefined}>{item.name}</span>
                    <small>{SHORT_TYPES[item.type] ?? item.type}</small>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
