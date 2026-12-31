import { useEffect, useState } from "react";

export interface Preferences {
  editorFontSize: number;
  wrapLines: boolean;
}

const STORAGE_KEY = "querylens.preferences";
const DEFAULTS: Preferences = { editorFontSize: 12.5, wrapLines: true };

function readPreferences(): Preferences {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Preferences>;
    return {
      editorFontSize:
        typeof stored.editorFontSize === "number"
          ? Math.min(18, Math.max(11, stored.editorFontSize))
          : DEFAULTS.editorFontSize,
      wrapLines: typeof stored.wrapLines === "boolean" ? stored.wrapLines : DEFAULTS.wrapLines,
    };
  } catch {
    return DEFAULTS;
  }
}

export function usePreferences() {
  const [preferences, setPreferences] = useState(readPreferences);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Preferences still apply to this visit when storage is unavailable.
    }
  }, [preferences]);
  return [preferences, setPreferences] as const;
}
