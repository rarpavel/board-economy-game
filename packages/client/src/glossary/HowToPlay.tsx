/**
 * «Як грати» (#96 decision 7, D64, UX v2 §3): the 20 glossary terms of texts-v1 §2, opened from the match menu and
 * from Settings. A disclosure button, then a definition list, so the keyboard and screen readers read it as text.
 * Rule numbers come from the match config (or the default 4-seat config outside a match); room timers use the room
 * defaults of texts-v1 §6.2, which the definitions also spell out in brackets.
 */
import { useId, useState } from 'react';
import { createRulesetConfig } from '@rollisle/engine';
import { defaultLimitMin } from '@rollisle/protocol';
import type { Config } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import { Button } from '../ui/index.ts';

const TERMS = Array.from({ length: 20 }, (_, i) => i + 1);
const DEFAULT_SEATS = 4;
/** texts-v1 §6.2 room defaults: debt timer and the turn after «Запас». */
const ROOM_DEBT_SEC = 45;
const ROOM_POST_SPARE_TURN_SEC = 12;

export function HowToPlay({ config = null }: { readonly config?: Config | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const rules = config ?? createRulesetConfig(defaultLimitMin(DEFAULT_SEATS), DEFAULT_SEATS);
  const params = {
    limit: rules.limitMin,
    'rules.jailPassValue': rules.jailFine,
    'room.debtSec': ROOM_DEBT_SEC,
    'room.postSpareTurnSec': ROOM_POST_SPARE_TURN_SEC,
  };
  return (
    <div className="settings-group how-to-play" data-testid="how-to-play">
      <Button aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        {t('ui.settings.howToPlay')}
      </Button>
      {open && (
        <dl id={listId} className="glossary" aria-label={t('ui.glossary.title')}>
          {TERMS.map((n) => (
            <div key={n} className="glossary-row">
              <dt>{t(`gloss.${n}.term` as MessageKey)}</dt>
              <dd>{t(`gloss.${n}.text` as MessageKey, params)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
