/**
 * Select (redesign line B): our own list instead of the browser's, as the WAI-ARIA select-only combobox. Focus stays
 * on the combobox; the active option is `aria-activedescendant`.
 * Closed: ↓ ↑ Enter Space open on the chosen option, Home/End open on the first/last, a letter opens and jumps.
 * Open: ↓ ↑ Home End move, Enter/Space choose and close, Tab chooses and moves on, Esc closes without a change, typing
 * jumps to the option starting with the typed letters. A tap outside closes. The list opens upward when there is no
 * room below.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';

export interface SelectOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

export interface SelectProps<T extends string> {
  readonly value: T;
  readonly options: readonly SelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly label: string;
  readonly hideLabel?: boolean;
  readonly disabled?: boolean;
  readonly testId?: string;
}

const TYPEAHEAD_MS = 500;
/** Rough list height (5.5 rows of 44 pt) used to decide whether it opens upward. */
const LIST_ROOM_PX = 260;

/** Index of the first option after `from` (wrapping) whose label starts with `query`, or null. */
export function typeaheadIndex(
  labels: readonly string[],
  query: string,
  from: number,
  locale?: string,
): number | null {
  const q = query.toLocaleLowerCase(locale);
  if (q === '' || labels.length === 0) return null;
  // A repeated single letter cycles through the options with that letter; a longer query keeps the current match.
  const start = q.length === 1 ? from + 1 : from;
  for (let i = 0; i < labels.length; i += 1) {
    const at = (start + i) % labels.length;
    if ((labels[at] ?? '').toLocaleLowerCase(locale).startsWith(q)) return at;
  }
  return null;
}

export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  hideLabel = false,
  disabled = false,
  testId,
}: SelectProps<T>) {
  const base = useId();
  const labelId = `${base}-label`;
  const valueId = `${base}-value`;
  const listId = `${base}-list`;
  const optionId = (i: number): string => `${base}-opt-${i}`;
  /** -1 when `value` is not among the options: nothing shows as chosen. */
  const selected = options.findIndex((o) => o.value === value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(Math.max(0, selected));
  const [up, setUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const combo = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  /** A press on the list: WebKit on iPhone takes the focus off the combobox before the option hears the click. */
  const pressed = useRef(false);

  const show = (at: number): void => {
    if (options.length === 0) return;
    const box = combo.current?.getBoundingClientRect();
    setUp(
      box !== undefined && window.innerHeight - box.bottom < LIST_ROOM_PX && box.top > LIST_ROOM_PX,
    );
    setActive(Math.min(options.length - 1, Math.max(0, at)));
    pressed.current = false;
    setOpen(true);
  };
  const choose = (at: number): void => {
    const o = options[at];
    setOpen(false);
    if (o !== undefined && o.value !== value) onChange(o.value);
  };

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent): void => {
      if (!(e.target instanceof Node) || !root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = document.getElementById(optionId(active));
    el?.scrollIntoView?.({ block: 'nearest' });
    // optionId depends only on `base`, which is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [open, active]);

  const typeahead = (key: string): number | null => {
    const now = Date.now();
    const t = typed.current;
    t.text = now - t.at > TYPEAHEAD_MS ? key : t.text + key;
    t.at = now;
    const from = open ? active : Math.max(0, selected);
    // «aaa» behaves as a repeated «a».
    const labels = options.map((o) => o.label);
    const query = [...t.text].every((c) => c === t.text[0]) ? key : t.text;
    const found = typeaheadIndex(labels, query, from);
    if (found !== null || query === key) return found;
    // No option starts with the whole buffer: start a new search from this letter.
    t.text = key;
    return typeaheadIndex(labels, key, from);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled) return;
    const last = options.length - 1;
    const printable = e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) show(selected);
      else if (e.key === 'Home') show(0);
      else if (e.key === 'End') show(last);
      else if (printable) {
        const at = typeahead(e.key);
        show(at ?? selected);
      } else return;
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        setActive((a) => Math.min(last, a + 1));
        break;
      case 'ArrowUp':
        if (e.altKey) choose(active);
        else setActive((a) => Math.max(0, a - 1));
        break;
      case 'Home':
        setActive(0);
        break;
      case 'End':
        setActive(last);
        break;
      case 'Enter':
      case ' ':
        choose(active);
        break;
      case 'Escape':
        // The open list owns this Esc: screens close themselves on a window-level Esc.
        e.stopPropagation();
        setOpen(false);
        break;
      case 'Tab':
        choose(active);
        return;
      default: {
        if (!printable) return;
        const at = typeahead(e.key);
        if (at !== null) setActive(at);
      }
    }
    e.preventDefault();
  };

  const current = options[selected];
  return (
    <div className="rl-form-field rl-select-field" ref={root} data-testid={testId}>
      <span id={labelId} className={hideLabel ? 'rl-form-sr' : 'rl-form-label'}>
        {label}
      </span>
      <div
        ref={combo}
        role="combobox"
        tabIndex={disabled ? -1 : 0}
        className="rl-select"
        aria-labelledby={`${labelId} ${valueId}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-disabled={disabled || undefined}
        onClick={() => {
          if (disabled) return;
          if (open) setOpen(false);
          else show(selected);
        }}
        onKeyDown={onKeyDown}
        onBlur={(e) => {
          if (pressed.current) return;
          if (!(e.relatedTarget instanceof Node) || !root.current?.contains(e.relatedTarget)) {
            setOpen(false);
          }
        }}
      >
        <span id={valueId} className="rl-select-value">
          {current?.label}
        </span>
        <span className="rl-select-chevron" aria-hidden="true" />
      </div>
      <ul
        id={listId}
        role="listbox"
        aria-labelledby={labelId}
        hidden={!open}
        onPointerDown={(e) => {
          pressed.current = true;
          e.preventDefault();
        }}
        onMouseDown={(e) => e.preventDefault()}
        className={up ? 'rl-select-list rl-select-list--up' : 'rl-select-list'}
      >
        {options.map((o, i) => (
          <li
            key={o.value}
            id={optionId(i)}
            role="option"
            aria-selected={i === selected}
            className={i === active ? 'rl-select-option active' : 'rl-select-option'}
            onPointerMove={() => setActive(i)}
            onClick={() => choose(i)}
          >
            {o.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
