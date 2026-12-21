/**
 * issue 101 decision 5: «Реакції» opens two rows, the 12 phrases and the 8 emoji (44 px targets, plain buttons so the
 * keyboard and screen readers work). After a send the button rests for 2 s, the room's limit (decision 2).
 * Round 2 H2: Esc or a tap outside closes it; the page may hold the open state (the phone's dock slot shows it).
 */
import { useEffect, useRef, useState } from 'react';
import {
  EMOJI_IDS,
  QUICK_PHRASE_IDS,
  REACTION_INTERVAL_MS,
  type ReactionId,
} from '@rollisle/protocol';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { hasModal } from '../ui/overlay/layers.ts';
import { Icon } from '../ui/icon/index.ts';
import { EMOJI_ICONS } from './reactions.ts';

/** A press here opens or closes the picker itself (the phone's dock slot): not a tap outside. */
const TOGGLES = '[data-testid="dock-reactions"]';

export interface ReactionPickerProps {
  readonly onReact: (id: ReactionId) => void;
  /** Held by the page when given, with `onOpenChange`; else the picker holds it. */
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

export function ReactionPicker({ onReact, open: held, onOpenChange }: ReactionPickerProps) {
  const { t } = useI18n();
  const [own, setOwn] = useState(false);
  const open = held ?? own;
  const change = useRef<(o: boolean) => void>(() => undefined);
  change.current = (o: boolean): void => {
    if (held === undefined) setOwn(o);
    onOpenChange?.(o);
  };
  const setOpen = (o: boolean | ((was: boolean) => boolean)): void =>
    change.current(typeof o === 'function' ? o(open) : o);
  const [resting, setResting] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      // A dialog over it, or a layer that took this Esc first (the board's tip), keeps it open.
      if (e.key !== 'Escape' || e.defaultPrevented || hasModal()) return;
      e.preventDefault();
      // Focus inside the picker goes back to what opened it: the dock's slot on a phone, else the button.
      if (root.current?.contains(document.activeElement) === true) {
        const back =
          document.querySelector<HTMLElement>(TOGGLES) ??
          root.current.querySelector<HTMLElement>('button[data-key="reactions"]');
        back?.focus();
      }
      change.current(false);
    };
    const onDown = (e: PointerEvent): void => {
      const at = e.target;
      if (!(at instanceof Node) || root.current?.contains(at) === true) return;
      if (at instanceof Element && at.closest(TOGGLES) !== null) return;
      change.current(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [open]);
  useEffect(() => {
    if (!resting) return;
    const id = window.setTimeout(() => setResting(false), REACTION_INTERVAL_MS);
    return () => window.clearTimeout(id);
  }, [resting]);
  const send = (id: ReactionId): void => {
    onReact(id);
    setOpen(false);
    setResting(true);
  };
  return (
    <div className="reactions" data-testid="reactions" ref={root}>
      <button
        type="button"
        className="rl-btn2"
        data-key="reactions"
        aria-expanded={open}
        aria-controls="reaction-picker"
        disabled={resting}
        onClick={() => setOpen((o) => !o)}
      >
        {t('ui.react.open')}
      </button>
      {open && (
        <div id="reaction-picker" className="rl-card reaction-picker">
          <div role="group" aria-label={t('ui.react.phrases')} className="reaction-row">
            {QUICK_PHRASE_IDS.map((id) => (
              <button key={id} type="button" data-reaction={id} onClick={() => send(id)}>
                {t(id)}
              </button>
            ))}
          </div>
          <div role="group" aria-label={t('ui.react.emoji')} className="reaction-row emoji">
            {EMOJI_IDS.map((id) => (
              <button
                key={id}
                type="button"
                data-reaction={id}
                aria-label={t(id)}
                title={t(id)}
                onClick={() => send(id)}
              >
                <Icon name={EMOJI_ICONS[id]} size={26} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
