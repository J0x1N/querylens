import type { Route } from "../hooks/useHashRoute";
import type { ApiHealth, DatabaseSchema } from "../types";
import { formatNumber } from "../utils/format";
import type { ConnectionState } from "./TopBar";
import { Icon, type IconName } from "./Icon";

interface SidebarProps {
  route: Route;
  onNavigate: (route: Route) => void;
  connectionState: ConnectionState;
  health: ApiHealth | null;
  schema: DatabaseSchema | null;
  mobileOpen: boolean;
  onClose: () => void;
}

const workspaceItems: Array<{ label: string; icon: IconName; route: Route }> = [
  { label: "Query Analyzer", icon: "query", route: "analyzer" },
  { label: "Saved Queries", icon: "saved", route: "saved" },
  { label: "Experiments", icon: "experiment", route: "experiments" },
  { label: "Benchmarks", icon: "benchmark", route: "benchmarks" },
  { label: "Schema", icon: "schema", route: "schema" },
  { label: "Settings", icon: "settings", route: "settings" },
];

function connectionStatusText(state: ConnectionState) {
  if (state === "connected") return "Connected";
  if (state === "checking") return "Checking";
  return "Unavailable";
}

export function Sidebar({
  route,
  onNavigate,
  connectionState,
  health,
  schema,
  mobileOpen,
  onClose,
}: SidebarProps) {
  return (
    <>
      {mobileOpen && (
        <button
          className="sidebar-overlay"
          type="button"
          aria-label="Close workspace navigation"
          onClick={onClose}
        />
      )}
      <aside className={`sidebar${mobileOpen ? " sidebar--open" : ""}`} aria-label="Workspace navigation">
        <div className="sidebar-mobile-heading">
          <span>Workspace</span>
          <button type="button" aria-label="Close navigation" onClick={onClose}>
            <Icon name="close" size={19} />
          </button>
        </div>

        <div className="sidebar-section">
          <p className="sidebar-section-title">Workspace</p>
          <nav className="workspace-nav" aria-label="Workspace">
            {workspaceItems.map((item) => (
              <button
                className={`sidebar-item${item.route === route ? " sidebar-item--active" : ""}`}
                key={item.route}
                type="button"
                aria-current={item.route === route ? "page" : undefined}
                onClick={() => onNavigate(item.route)}
              >
                <Icon name={item.icon} size={17} />
                <span className="sidebar-item-label">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="sidebar-section sidebar-database-section">
          <p className="sidebar-section-title">Demo Database</p>
          <div className="sidebar-table-list" aria-label="Demo database tables">
            {schema?.tables.map((table) => (
              <div className="sidebar-table" key={table.name}>
                <Icon name="table" size={16} />
                <span>{table.name}<small>about {formatNumber(table.estimated_rows)} rows</small></span>
              </div>
            ))}
          </div>
        </div>

        <section className="sidebar-status-card" aria-label="Database status">
          <p className="sidebar-status-title">Database Status</p>
          <div className="sidebar-status-heading">
            <span className={`connection-dot connection-dot--${connectionState}`} />
            <span>{connectionStatusText(connectionState)}</span>
          </div>
          {connectionState === "connected" && health?.database_name && (
            <p className="sidebar-database-name">
              {health.database_name}
              <br />PostgreSQL {health.postgres_version}
            </p>
          )}
          {connectionState === "disconnected" && (
            <p className="sidebar-status-note">The API health check failed.</p>
          )}
          {connectionState === "checking" && (
            <p className="sidebar-status-note">Waiting for the API health check.</p>
          )}
        </section>
      </aside>
    </>
  );
}

