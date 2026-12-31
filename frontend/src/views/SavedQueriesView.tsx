import { useState } from "react";
import { deleteQuery, errorMessage, listQueries } from "../api";
import { DeleteButton, EmptyState, ErrorNotice } from "../components/Feedback";
import { Icon } from "../components/Icon";
import { useRemote } from "../hooks/useRemote";
import { formatDate } from "../utils/format";

export function SavedQueriesView({ onOpen }: { onOpen: (query: string) => void }) {
  const { data, error, reload } = useRemote(listQueries);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete(id: string) {
    try {
      await deleteQuery(id);
      setDeleteError(null);
    } catch (caught) {
      setDeleteError(errorMessage(caught));
    }
    await reload();
  }

  return (
    <div className="page">
      <header className="page-heading"><h1>Saved Queries</h1><p>Queries you saved from the analyzer.</p></header>
      {error && <ErrorNotice title="The saved queries could not be loaded" message={error} />}
      {deleteError && <ErrorNotice title="The query was not deleted" message={deleteError} />}
      {data?.length === 0 && (
        <section className="panel"><EmptyState icon="saved" title="Nothing saved yet">Use Save in the Query Analyzer to keep a query here.</EmptyState></section>
      )}
      <ul className="card-list">
        {data?.map((item) => (
          <li className="panel card" key={item.id}>
            <div className="card-heading">
              <div><h2>{item.name}</h2><p>{item.description || `Saved ${formatDate(item.created_at)}`}</p></div>
              <div className="button-row">
                <button className="small-button small-button--primary" type="button" onClick={() => onOpen(item.query)}><Icon name="query" size={13} /> Open in analyzer</button>
                <DeleteButton label={item.name} onDelete={() => void handleDelete(item.id)} />
              </div>
            </div>
            <pre className="sql-block" tabIndex={0}>{item.query}</pre>
          </li>
        ))}
      </ul>
    </div>
  );
}
