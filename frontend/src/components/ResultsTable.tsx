import { useCallback } from "react";
import { fetchRows } from "../api";
import { useRemote } from "../hooks/useRemote";
import { formatNumber } from "../utils/format";
import { ErrorNotice } from "./Feedback";

const NUMERIC_TYPES = new Set(["int2", "int4", "int8", "numeric", "float4", "float8"]);

/** Fetches the rows of an analyzed query when it is first shown. */
export function ResultsTable({ query }: { query: string }) {
  const load = useCallback(() => fetchRows(query), [query]);
  const { data, error } = useRemote(load);

  if (error) return <ErrorNotice title="The rows could not be loaded" message={error} />;
  if (!data) return <div className="result-state"><span className="large-spinner" /><strong>Loading rows</strong><span>Running the query again to read its rows…</span></div>;
  return (
    <>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Query result rows">
        <table className="data-table">
          <thead>
            <tr>{data.columns.map((column, index) => (
              <th key={index} scope="col" className={NUMERIC_TYPES.has(column.type) ? "numeric" : undefined}>
                {column.name}<small>{column.type}</small>
              </th>
            ))}</tr>
          </thead>
          <tbody>
            {data.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>{row.map((cell, index) => (
                <td key={index} className={NUMERIC_TYPES.has(data.columns[index].type) ? "numeric" : undefined}>
                  {cell === null ? <span className="null-value">NULL</span> : cell}
                </td>
              ))}</tr>
            ))}
          </tbody>
        </table>
        {data.rows.length === 0 && <p className="table-note">The query returned no rows.</p>}
      </div>
      <p className="cost-note">
        {data.truncated
          ? `Showing the first ${formatNumber(data.row_limit)} rows.`
          : `${formatNumber(data.rows.length)} ${data.rows.length === 1 ? "row" : "rows"}.`}
        {" "}The query ran a second time to read them.
      </p>
    </>
  );
}
