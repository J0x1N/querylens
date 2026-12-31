export function formatNumber(value: number | null, digits = 0): string {
  if (value === null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatMilliseconds(value: number | null): string {
  return value === null ? "Not available" : `${formatNumber(value, 3)} ms`;
}

export function formatTotalTime(
  planningTime: number | null,
  executionTime: number | null,
): string {
  if (planningTime === null || executionTime === null) return "Not available";
  return formatMilliseconds(planningTime + executionTime);
}

export function formatPercent(share: number | null): string {
  if (share === null) return "—";
  if (share > 0 && share < 0.01) return "<1%";
  return `${Math.round(share * 100)}%`;
}

export function formatBytes(bytes: number): string {
  const units = ["B", "kB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${formatNumber(value, value < 10 && unit > 0 ? 1 : 0)} ${units[unit]}`;
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
}

/** Describes a change between two medians, such as "3.2× faster". */
export function formatChange(before: number, after: number): string {
  if (before <= 0 || after <= 0) return "—";
  const ratio = before / after;
  if (ratio >= 1.005) return `${formatNumber(ratio, ratio < 10 ? 2 : 0)}× faster`;
  if (ratio <= 0.995) return `${formatNumber(1 / ratio, 1 / ratio < 10 ? 2 : 0)}× slower`;
  return "No change";
}
