import { useState } from "react";
import type { DatabaseSchema } from "../types";
import { formatNumber } from "../utils/format";
import { EmptyState } from "./Feedback";
import { SchemaDiagram } from "./SchemaDiagram";
import { Tabs } from "./Tabs";

export function RelationshipList({ schema }: { schema: DatabaseSchema }) {
  if (schema.relationships.length === 0) return <p className="table-note">There are no foreign keys.</p>;
  return (
    <ul className="relationship-list">
      {schema.relationships.map((item) => (
        <li key={item.name}>
          <code>{item.from_table}.{item.from_columns.join(", ")}</code>
          <span aria-label="references">→</span>
          <code>{item.to_table}.{item.to_columns.join(", ")}</code>
          <small>Many {item.from_table} rows can reference one {item.to_table} row · {item.name}</small>
        </li>
      ))}
    </ul>
  );
}

export function DatabaseSchemaPanel({ schema, error }: { schema: DatabaseSchema | null; error: string | null }) {
  const [tab, setTab] = useState<"tables" | "relationships">("tables");
  return (
    <section className="panel schema-panel" aria-labelledby="schema-title">
      <h2 id="schema-title" className="schema-panel-title">Database Schema</h2>
      <Tabs
        label="Schema view"
        active={tab}
        onChange={setTab}
        className="schema-tabs"
        tabClassName="schema-tab"
        panelClassName="schema-panel-body"
        items={[{ id: "tables", label: "Tables" }, { id: "relationships", label: "Relationships" }]}
      >
        {!schema && (
          <EmptyState icon="relationship" title={error ? "Schema unavailable" : "Loading schema"}>
            {error ?? "Reading the PostgreSQL catalog…"}
          </EmptyState>
        )}
        {schema && tab === "tables" && (
          <>
            <SchemaDiagram schema={schema} />
            <p className="table-note">
              {schema.tables.map((table) => `${table.name}: about ${formatNumber(table.estimated_rows)} rows`).join(" · ")}
            </p>
          </>
        )}
        {schema && tab === "relationships" && <RelationshipList schema={schema} />}
      </Tabs>
    </section>
  );
}
