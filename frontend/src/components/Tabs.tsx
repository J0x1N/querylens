import { useId, type KeyboardEvent, type ReactNode } from "react";

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
}

interface TabsProps<T extends string> {
  label: string;
  items: Array<TabItem<T>>;
  active: T;
  onChange: (id: T) => void;
  className: string;
  tabClassName: string;
  panelClassName: string;
  children: ReactNode;
}

/** Tab list with roving focus: arrow keys, Home and End move between tabs. */
export function Tabs<T extends string>({
  label, items, active, onChange, className, tabClassName, panelClassName, children,
}: TabsProps<T>) {
  const baseId = useId();

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = items.findIndex((item) => item.id === active);
    const target = {
      ArrowRight: (index + 1) % items.length,
      ArrowLeft: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onChange(items[target].id);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[target]?.focus();
  }

  return (
    <>
      <div className={className} role="tablist" aria-label={label} onKeyDown={handleKeyDown}>
        {items.map((item) => (
          <button
            key={item.id}
            id={`${baseId}-${item.id}`}
            className={`${tabClassName}${item.id === active ? ` ${tabClassName}--active` : ""}`}
            type="button"
            role="tab"
            aria-selected={item.id === active}
            aria-controls={`${baseId}-panel`}
            tabIndex={item.id === active ? 0 : -1}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className={panelClassName} id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-${active}`}>
        {children}
      </div>
    </>
  );
}
