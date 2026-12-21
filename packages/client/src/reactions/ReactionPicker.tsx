/**
 * issue 101 decision 5: «Реакції» opens two rows, the 12 phrases and the 8 emoji (44 px targets, plain buttons so the
 * keyboard and screen readers work). After a send the button rests for 2 s, the room's limit (decision 2).
 */
import { useEffect, useState } from 'react';
import {
  EMOJI_IDS,
  QUICK_PHRASE_IDS,
  REACTION_INTERVAL_MS,
  type ReactionId,
} from '@rollisle/protocol';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { EMOJI_GLYPHS } from './reactions.ts';

export function ReactionPicker({ onReact }: { readonly onReact: (id: ReactionId) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [resting, setResting] = useState(false);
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
    <div className="reactions" data-testid="reactions">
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
              <button key={id} type="button" data-reaction={id} onClick={() => send(id)}>
                {EMOJI_GLYPHS[id]}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
