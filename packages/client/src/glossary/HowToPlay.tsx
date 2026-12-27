/**
 * «Як грати» (#96 decision 7, D64, UX v2 §3): the 20 glossary terms of texts-v1 §2, opened from the match menu and
 * from Settings. A disclosure button, then a definition list, so the keyboard and screen readers read it as text.
 * Rule numbers come from the match config (or the default 4-seat config outside a match); room timers use the room
 * defaults of texts-v1 §6.2, which the definitions also spell out in brackets.
 */
import { useId, useState } from 'react';
import { createRulesetConfig } from '@rollisle/engine';
import { defaultLimitMin } from '@rollisle/protocol';
import { analytics } from '../analytics/instance.ts';
import type { Config } from '../board/model.ts';
import type { SkinManifest } from '@rollisle/skins';
import { skinCellName } from '../match/buyCard.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { Locale, MessageKey, SkinKey } from '../i18n/i18n.ts';
import { Button } from '../ui/index.ts';
import { Modal } from '../ui/overlay/index.ts';
import { ROOM_DEBT_SEC, ROOM_POST_SPARE_TURN_SEC } from './roomDefaults.ts';

const TERMS = Array.from({ length: 20 }, (_, i) => i + 1);
const DEFAULT_SEATS = 4;
/**
 * Scenario audit r1 group 5 H5: the board says «Карантин документів» and «Довідка», the glossary «Затримка» and
 * «пропуск». A term the skin renames also shows the names the player sees on this board.
 */
const BOARD_NAMES: Readonly<Partial<Record<number, readonly SkinKey[]>>> = {
  1: ['term.property'],
  10: ['term.start'],
  11: ['term.jail'],
  12: ['term.fair'],
  13: ['term.event'],
  14: ['term.islandEvent'],
  15: ['term.tax'],
};
/**
 * Clarity check r1: the pack names each payment and event cell on its own («Комуналка», «Плата за вивіску»), so
 * «Платіж» matched nothing on the board. In a match the row lists the names of its cells instead of the term.
 */
const BOARD_KINDS: Readonly<Partial<Record<number, Config['board'][number]['kind']>>> = {
  10: 'start',
  11: 'jail',
  13: 'event',
  15: 'tax',
};

function cellNames(config: Config, skin: SkinManifest, kind: string, locale: Locale): string[] {
  const names = config.board.flatMap((c, i) =>
    c.kind === kind ? [skinCellName(skin, i, locale)].filter((x): x is string => x !== null) : [],
  );
  return [...new Set(names)];
}
/** The «Затримка» row also names the pass card, in its own sentence. */
const PASS_ROW = 11;

export function HowToPlay({
  config = null,
  skin = null,
  dialog = false,
}: {
  readonly config?: Config | null;
  /** The match's pack: the rows of corner, event and payment cells name this board's cells. */
  readonly skin?: SkinManifest | null;
  /**
   * Round 2 (u2 L2): the terms open in their own dialog over the match menu, so the menu stays short and «Здатися» /
   * «Вийти» stay in reach. Settings keeps the disclosure in place.
   */
  readonly dialog?: boolean;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const toggle = (): void => {
    if (!open) analytics().track('glossary_open', { source: dialog ? 'menu' : 'settings' });
    setOpen(!open);
  };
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
        const kind = BOARD_KINDS[n];
        const fromBoard =
          config !== null && skin !== null && kind !== undefined
            ? cellNames(config, skin, kind, locale)
            : [];
        const terms = (BOARD_NAMES[n] ?? []).map((k) => t(k));
        const names = (fromBoard.length > 0 ? fromBoard : terms).filter(
          (name) => !term.toLowerCase().includes(name.toLowerCase()),
        );
        return (
          <div key={n} className="glossary-row">
            <dt>{term}</dt>
            <dd>
              {t(`gloss.${n}.text` as MessageKey, params)}
              {names.length > 0 && (
                <span className="glossary-board" data-testid={`gloss-board-${n}`}>
                  {' '}
                  {t('ui.glossary.onBoard', { names: names.join(' · ') })}
                  {/* Clarity check r1: «Карантин документів · Довідка» read as two names of the corner. */}
                  {n === PASS_ROW && ` ${t('ui.glossary.passName', { name: t('term.pass') })}`}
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
      <Button aria-expanded={open} aria-controls={listId} onClick={toggle}>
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
