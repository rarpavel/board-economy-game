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
import type { MessageKey, SkinKey } from '../i18n/i18n.ts';
import { Button } from '../ui/index.ts';
import { Modal } from '../ui/overlay/index.ts';

const TERMS = Array.from({ length: 20 }, (_, i) => i + 1);
const DEFAULT_SEATS = 4;
/**
 * Scenario audit r1 group 5 H5: the board says «Карантин документів» and «Довідка», the glossary «Затримка» and
 * «пропуск». A term the skin renames also shows the names the player sees on this board.
 */
const BOARD_NAMES: Readonly<Partial<Record<number, readonly SkinKey[]>>> = {
  1: ['term.property'],
  10: ['term.start'],
  11: ['term.jail', 'term.pass'],
  12: ['term.fair'],
  13: ['term.event'],
  14: ['term.islandEvent'],
  15: ['term.tax'],
};
/** texts-v1 §6.2 room defaults: debt timer and the turn after «Запас». */
const ROOM_DEBT_SEC = 45;
const ROOM_POST_SPARE_TURN_SEC = 12;

export function HowToPlay({
  config = null,
  dialog = false,
}: {
  readonly config?: Config | null;
  /**
   * Round 2 (u2 L2): the terms open in their own dialog over the match menu, so the menu stays short and «Здатися» /
   * «Вийти» stay in reach. Settings keeps the disclosure in place.
   */
  readonly dialog?: boolean;
}) {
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
  const terms = (
    <dl id={listId} className="glossary" aria-label={t('ui.glossary.title')}>
      {TERMS.map((n) => {
        const term = t(`gloss.${n}.term` as MessageKey);
        const names = (BOARD_NAMES[n] ?? [])
          .map((k) => t(k))
          .filter((name) => !term.toLowerCase().includes(name.toLowerCase()));
        return (
          <div key={n} className="glossary-row">
            <dt>{term}</dt>
            <dd>
              {t(`gloss.${n}.text` as MessageKey, params)}
              {names.length > 0 && (
                <span className="glossary-board" data-testid={`gloss-board-${n}`}>
                  {' '}
                  {t('ui.glossary.onBoard', { names: names.join(' · ') })}
                </span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
  return (
    <div className="settings-group how-to-play" data-testid="how-to-play">
      <Button aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}>
        {t('ui.settings.howToPlay')}
      </Button>
      {dialog ? (
        <Modal
          open={open}
          onClose={() => setOpen(false)}
          title={t('ui.glossary.title')}
          closeLabel={t('ui.common.close')}
          testId="glossary-dialog"
        >
          {terms}
        </Modal>
      ) : (
        open && terms
      )}
    </div>
  );
}
