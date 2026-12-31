import { RelationshipList } from "../components/DatabaseSchemaPanel";
import { ErrorNotice } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { SchemaDiagram } from "../components/SchemaDiagram";
import type { DatabaseSchema, TableInfo } from "../types";
import { formatBytes, formatNumber } from "../utils/format";

function TableCard({ table, onOpenQuery }: { table: TableInfo; onOpenQuery: (query: string) => void }) {
  const preview = `SELECT ${table.columns.map((column) => column.name).join(", ")}\nFROM ${table.name}\nLIMIT 50;`;
  return (
    <section className="panel card" id={`table-${table.name}`} aria-labelledby={`table-title-${table.name}`}>
      <div className="card-heading">
        <div>
          <h2 id={`table-title-${table.name}`}>{table.name}</h2>
          <p>About {formatNumber(table.estimated_rows)} rows · {formatBytes(table.total_bytes)} with indexes</p>
        </div>
        <button className="small-button" type="button" onClick={() => onOpenQuery(preview)}><Icon name="query" size={13} /> Query this table</button>
      </div>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th scope="col">Column</th><th scope="col">Type</th><th scope="col">Nullable</th><th scope="col">Default</th></tr></thead>
          <tbody>
            {table.columns.map((column) => (
              <tr key={column.name}>
                <td>{column.name}{column.is_primary_key && <span className="key-badge"><Icon name="key" size={11} /> Primary key</span>}</td>
                <td>{column.type}</td><td>{column.nullable ? "Yes" : "No"}</td><td>{column.default ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Indexes</h3>
      <div className="table-scroll">
        <table className="data-table">
          <thead><tr><th scope="col">Index</th><th scope="col">Columns</th><th scope="col">Type</th><th scope="col">Unique</th><th scope="col" className="numeric">Size</th></tr></thead>
          <tbody>
            {table.indexes.map((index) => (
              <tr key={index.name} title={index.definition}>
                <td>{index.name}</td><td>{index.columns.join(", ")}</td><td>{index.method}</td>
                <td>{index.is_unique ? "Yes" : "No"}</td><td className="numeric">{formatBytes(index.size_bytes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {table.indexes.length === 0 && <p className="table-note">This table has no indexes.</p>}
      </div>
    </section>
  );
}

export function SchemaView({ schema, error, onOpenQuery }: {
  schema: DatabaseSchema | null;
  error: string | null;
  onOpenQuery: (query: string) => void;
}) {
  return (
    <div className="page">
      <header className="page-heading"><h1>Schema</h1><p>Tables, relationships and indexes read from the PostgreSQL catalog.</p></header>
      {error && <ErrorNotice title="The schema could not be loaded" message={error} />}
      {schema && (
        <>
          <section className="panel card" aria-labelledby="relationships-title">
            <h2 id="relationships-title">Relationships</h2>
            <SchemaDiagram schema={schema} />
            <RelationshipList schema={schema} />
          </section>
          {schema.tables.map((table) => <TableCard key={table.name} table={table} onOpenQuery={onOpenQuery} />)}
        </>
      )}
    </div>
  );
}
