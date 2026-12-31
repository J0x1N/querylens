import type { Finding, IndexSuggestion, Severity } from "../types";
import { EmptyState } from "./Feedback";
import { Icon } from "./Icon";

const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Critical",
  warning: "Warning",
  info: "Info",
};

export function SeverityIcon({ severity }: { severity: Severity }) {
  return (
    <span className={`severity severity--${severity}`} title={SEVERITY_LABELS[severity]}>
      <Icon name={severity} size={14} />
      <span className="visually-hidden">{SEVERITY_LABELS[severity]}:</span>
    </span>
  );
}

interface FindingsListProps {
  findings: Finding[];
  onShowNode?: (nodeId: string) => void;
  onTestIndex?: (suggestion: IndexSuggestion) => void;
}

export function FindingsList({ findings, onShowNode, onTestIndex }: FindingsListProps) {
  if (findings.length === 0) {
    return (
      <EmptyState icon="findings" title="No rule was triggered">
        None of the checks found a potentially expensive pattern in this plan.
      </EmptyState>
    );
  }
  return (
    <ul className="findings-list">
      {findings.map((finding) => (
        <li key={`${finding.rule}-${finding.node_id}`} className="finding">
          <SeverityIcon severity={finding.severity} />
          <div className="finding-body">
            <strong>{finding.title}</strong>
            <p>{finding.explanation}</p>
            <ul className="finding-evidence">
              {finding.evidence.map((item) => <li key={item}>{item}</li>)}
            </ul>
            {finding.recommendation && <p className="finding-recommendation">{finding.recommendation}</p>}
            <div className="button-row">
              {onShowNode && (
                <button className="small-button" type="button" onClick={() => onShowNode(finding.node_id)}>
                  <Icon name="execution" size={13} /> Show in plan
                </button>
              )}
              {onTestIndex && finding.index_suggestion && (
                <button className="small-button small-button--primary" type="button" onClick={() => onTestIndex(finding.index_suggestion!)}>
                  <Icon name="experiment" size={13} /> Test this index
                </button>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
