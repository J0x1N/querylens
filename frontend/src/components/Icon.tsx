import { AlignLeft, BookmarkPlus, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleAlert, ClipboardList, Clock, Code2, Database, Download, Ellipsis, Expand, FileText, FlaskConical, Gauge, GitMerge, Info, KeyRound, Lightbulb, List, ListFilter, Maximize, Menu, Minus, Network, PanelTop, Play, Plus, RotateCcw, Save, Scan, Settings, Share2, Shrink, Sigma, Table2, Trash2, TriangleAlert, Upload, Workflow, X, type LucideIcon } from "lucide-react";

const icons = {
  database: Database, query: FileText, saved: Save, experiment: FlaskConical, benchmark: Gauge,
  table: Table2, settings: Settings, menu: Menu, close: X, play: Play,
  clock: Clock, rows: List, schema: Network, relationship: Share2,
  execution: ChartNoAxesCombined, flow: Workflow, raw: Code2, results: ClipboardList, findings: Lightbulb,
  chevronDown: ChevronDown, chevronRight: ChevronRight, expand: Expand, collapse: Shrink,
  scan: Scan, join: GitMerge, aggregate: Sigma, sort: ListFilter,
  limit: PanelTop, other: Ellipsis,
  format: AlignLeft, bookmark: BookmarkPlus, key: KeyRound, trash: Trash2, rerun: RotateCcw,
  download: Download, upload: Upload, zoomIn: Plus, zoomOut: Minus, fit: Maximize,
  info: Info, warning: TriangleAlert, critical: CircleAlert,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;
interface IconProps { name: IconName; size?: number; className?: string; }
export function Icon({ name, size = 18, className }: IconProps) {
  const Component = icons[name];
  return <Component aria-hidden="true" size={size} className={className} strokeWidth={1.7} />;
}
