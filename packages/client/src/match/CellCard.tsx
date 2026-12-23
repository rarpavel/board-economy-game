/**
 * Card of the cell picked on the board (artboard M15, UX v2 §2): its number, name, what it is, whose it is and its
 * rents. It reads like the cell's line in «План»: the same template of texts-v1 §7 with the name taken out into the
 * title, so the board and the screen reader say one thing. It only informs; a tap on the cell again, on the water or
 * Esc puts it away. In the phone's card slot (island plan I-G3) its close button does too; the rest of the card lets
 * taps through to the board under it, so a double tap or a drag on a cell it covers still reaches the island.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import type { Config, State } from '../board/model.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import { CELL_A11Y_EN, CELL_A11Y_UK, cellA11yLabel } from '../plan/cellLabel.ts';
import { cellInputs } from '../plan/planModel.ts';
import { Button } from '../ui/index.ts';
import { CloseButton } from '../ui/overlay/index.ts';
import { buyCardModel } from './buyCard.ts';
import { requestCellAction } from './cellAction.ts';
import { requestHintAction } from './hintAction.ts';
import { buildGroups, holdings, manageMode, redeemAfterMortgage } from './manage.ts';
import { SellLevel } from './SellLevel.tsx';
import { useArmed } from './useArmed.ts';
import { cellRent, rentAtLevel, rentParts } from './why.ts';
import { rentWhyText } from './moneyNote.ts';

export function CellCard({
  state,
  config,
  cell,
  skin,
  you,
  atTop,
  onClose,
  floating = false,
  focusKey = 0,
  onFocused,
  inPanel = false,
}: {
  state: State;
  config: Config;
  cell: number;
  skin: SkinManifest | null;
  you: number | null;
  /** Over the top edge of the board (the cell is in its lower half), else over the bottom edge. */
  atTop: boolean;
  /** In the card slot over the dock (phone frame, I-G3): a close button puts it away. */
  onClose?: () => void;
  /** Over the board's edge with its close button (desktop, audit r2 i2 L5), not in the phone's card slot. */
  floating?: boolean;
  /** Island plan I-A3: a new non-zero value (Enter in «План») moves keyboard focus into the card once. */
  focusKey?: number;
  /** Called once focus moved in: the owner sets `focusKey` back to 0, so a later pick (a tap) leaves focus alone. */
  onFocused?: () => void;
  /**
   * Re-audit r3 A6: the cell the viewer stands on, in the desktop panel's «Хід» tab while the turn has no card. Its
   * own class and test id, so it is never taken for the card of a cell picked on the board.
   */
  inPanel?: boolean;
}) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const n = (v: number): string => formatAmount(locale, v);
  const box = useRef<HTMLDivElement | null>(null);
  /** Where keyboard focus came from when «План» moved it in (re-audit r2 island 2 M9): it goes back there. */
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(
    () => () => {
      // The card goes away (Esc, «Закрити», a tap elsewhere) with focus in it or lost: back to the cell's button in
      // «План», not to the top of the page (13 Tabs back to the plan).
      const back = opener.current;
      const now = document.activeElement;
      if (back === null || !back.isConnected) return;
      if (now === null || now === document.body || box.current?.contains(now) === true)
        back.focus();
    },
    [],
  );
  useEffect(() => {
    if (focusKey === 0) return;
    const el = box.current;
    const from = document.activeElement;
    opener.current = from instanceof HTMLElement && from !== document.body ? from : null;
    // Its first action, else the card itself: a screen reader reads the card's name and rents from there.
    const first = el?.querySelector<HTMLElement>(
      '.cell-actions button:not([aria-disabled="true"])',
    );
    if (first !== null && first !== undefined) first.focus();
    else el?.focus();
    onFocused?.();
    // Only a new request moves focus: not a new cell or a re-render (`onFocused` is a fresh arrow each render).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- predates the rule (tech-lead audit r1 M6); check what the effect must react to before adding
  }, [focusKey]);
  const input = cellInputs(state, config, you, { t, locale, skin, name: seatName })[cell];
  if (input === undefined) return null;
  const strings = { ...(locale === 'en' ? CELL_A11Y_EN : CELL_A11Y_UK), formatAmount: n };
  // «група Слобожанщина, вільно; тут: ти»: the template without the number and the name, which the title carries.
  const meta = cellA11yLabel({ ...input, name: '' }, strings).replace(/^\d+\.\s*/, '');
  const model = buyCardModel(config, cell, skin, locale);
  const number = t('ui.buy.number', { n: String(cell) });
  const labels =
    model === null
      ? []
      : model.group === null
        ? model.rents.map((_, i) =>
            t('ui.buy.infraCount', { n: String(i + 1), total: String(model.rents.length) }),
          )
        : [
            t('ui.buy.base'),
            ...(model.stageNames ?? model.rents.slice(1).map((_, i) => String(i + 1))),
          ];
  const group = model?.group ?? null;
  const rentWhy = rentWhyText(t, locale, rentParts(state, config, cell));
  const tone = group === null ? 'var(--infra)' : `var(--group-${group.toLowerCase()})`;
  return (
    <div
      ref={box}
      tabIndex={-1}
      className={
        inPanel
          ? 'cell-card-panel'
          : onClose === undefined || floating
            ? `cell-card ${atTop ? 'at-top' : 'at-bottom'}`
            : 'cell-card in-slot'
      }
    >
      {onClose !== undefined && <CloseButton label={t('ui.common.close')} onClick={onClose} />}
      {/* Re-audit r3 u5 M5: the cell card informs and decides nothing, so it is its own frame (`rl-card`, a group-coloured
          border and badge) and no longer a second DecisionCard next to the kit's one (ui/hud). */}
      <section
        className="rl-card"
        style={{ borderColor: tone }}
        aria-label={input.name}
        data-testid={inPanel ? 'turn-cell' : 'cell-card'}
      >
        <span className="rl-grp" style={{ background: tone }}>
          {model === null || model.groupName === null ? number : `${model.groupName} · ${number}`}
        </span>
        <h3>{input.name}</h3>
        <p className="meta">
          <span className="cell-meta">{meta}</span>
        </p>
        {/* Scenario audit r1 group 5 H5: «рента 9» stood beside «база 12» without a reason (a round event ×0,75). */}
        {rentWhy !== null && (
          <p className="meta" data-testid="cell-rent-why">
            {t('ui.cell.rentWhy', { why: rentWhy })}
          </p>
        )}
        {model !== null && state.cells[cell]?.owner == null && (
          // Re-audit r3 u4 M9: where the rents table does not fit (phone, phone held sideways), a free cell keeps its
          // price and base rent in one line; an owned cell's line above already names its rent now.
          <p className="cell-sum" data-testid="cell-sum">
            {t('ui.cell.priceRent', { price: n(model.price), rent: n(model.rents[0] ?? 0) })}
          </p>
        )}
        {model !== null && (
          <dl className="rents" aria-label={t('ui.buy.rents')}>
            {model.rents.map((r, i) => (
              <div key={i}>
                <dt>{labels[i]}</dt>
                <dd className="num">{n(r)}</dd>
              </div>
            ))}
          </dl>
        )}
        <CellActions state={state} config={config} cell={cell} you={you} />
      </section>
    </div>
  );
}

/**
 * UI redesign S5, island plan I-A1: what the viewer can do with the cell from its card. On an own holding: one more
 * level (opens the basket with it), mortgage, redeem or a level sale, by the same checks as «Моє майно»; on someone
 * else's: «Хочу це», a trade draft asking for it. Nothing for a spectator, a free cell or while management waits.
 */
function CellActions({
  state,
  config,
  cell,
  you,
}: {
  state: State;
  config: Config;
  cell: number;
  you: number | null;
}) {
  const { t, locale } = useI18n();
  const n = (v: number): string => formatAmount(locale, v);
  const sale = useArmed();
  const owner = state.cells[cell]?.owner ?? null;
  const me = state.seats.find((s) => s.seat === you)?.seat ?? null;
  if (me === null || owner === null || state.status !== 'playing') return null;
  const mode = manageMode(state, me);
  if (mode === 'none') return null;
  if (owner !== me) {
    if (mode !== 'all' || state.lastRound) return null;
    return (
      <div className="cell-actions">
        <button
          type="button"
          data-testid="cell-want"
          onClick={() =>
            requestHintAction({
              kind: 'trade',
              target: owner,
              cell,
              cash: 0,
              give: null,
              from: 'card',
            })
          }
        >
          {t('ui.cell.want')}
        </button>
      </div>
    );
  }
  const h = holdings(state, config, me).find((x) => x.cell === cell);
  if (h === undefined) return null;
  const cash = state.seats.find((s) => s.seat === me)?.cash ?? 0;
  const build =
    mode === 'all' &&
    buildGroups(state, config, me).some((g) =>
      g.rows.some((r) => r.cell === cell && r.block === null),
    );
  const redeem = mode === 'all' && h.redeem !== null && cash >= h.redeem ? h.redeem : null;
  if (!build && h.mortgage === null && redeem === null && h.sell === null) return null;
  return (
    <div className="cell-actions" data-testid="cell-actions">
      {build && (
        <Button
          variant="primary"
          onClick={() => requestHintAction({ kind: 'build', cell, from: 'card' })}
        >
          {t('ui.build.add')}
        </Button>
      )}
      {h.mortgage !== null && (
        <button type="button" onClick={() => requestCellAction({ kind: 'mortgage', cell })}>
          {t('ui.property.mortgage', { amount: n(h.mortgage) })}
          <small className="btn-note">
            {t('ui.property.mortgageNote', {
              amount: n(redeemAfterMortgage(state, config, me, cell)),
            })}
          </small>
        </button>
      )}
      {redeem !== null && (
        <button type="button" onClick={() => requestCellAction({ kind: 'redeem', cell })}>
          {t('ui.property.redeem', { amount: n(redeem) })}
        </button>
      )}
      {h.sell !== null && (
        <SellLevel
          cell={cell}
          sell={h.sell}
          off={false}
          ask={mode !== 'debt'}
          armed={sale.armed === cell}
          confirm={sale.confirm}
          rent={{
            from: cellRent(state, config, cell),
            to: rentAtLevel(state, config, cell, h.level - 1),
          }}
          onSell={() => requestCellAction({ kind: 'sell', cell })}
        />
      )}
    </div>
  );
}
