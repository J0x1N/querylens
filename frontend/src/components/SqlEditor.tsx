import { useMemo } from "react";
import CodeMirror, { Prec } from "@uiw/react-codemirror";
import { PostgreSQL, sql } from "@codemirror/lang-sql";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView, keymap } from "@codemirror/view";

interface SqlEditorProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  label: string;
  height: string;
  wrapLines: boolean;
  disabled?: boolean;
}

export function SqlEditor({ value, onChange, onSubmit, label, height, wrapLines, disabled = false }: SqlEditorProps) {
  const extensions = useMemo(() => [
    sql({ dialect: PostgreSQL }),
    wrapLines ? EditorView.lineWrapping : [],
    EditorView.contentAttributes.of({ "aria-label": label }),
    Prec.high(keymap.of([{
      key: "Mod-Enter",
      run: () => {
        onSubmit?.();
        return true;
      },
    }])),
  ], [label, onSubmit, wrapLines]);

  return (
    <div className="editor-window">
      <CodeMirror
        value={value}
        onChange={onChange}
        extensions={extensions}
        theme={oneDark}
        basicSetup={{
          lineNumbers: true,
          foldGutter: false,
          highlightActiveLine: true,
          bracketMatching: true,
          autocompletion: false,
        }}
        editable={!disabled}
        className="sql-code-editor"
        height={height}
      />
    </div>
  );
}
