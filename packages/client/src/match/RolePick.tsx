/**
 * Role pick (#93 decision 3, mockup M10, UX v2 §6.3; redesign «Глина і мед 2.0» line S7): a decision card with a honey
 * ribbon, the timer in it and two character cards. One tap on a card picks (same as the grey screen, so the pick stays
 * one action). A newcomer in the room marks the roles that work on their own «Проста» (Р6-К7, texts-v1 §4.10). The
 * skin's character name is shown when the skin pack is loaded (texts-v1 §5.5). On a phone in portrait the card covers
 * the board, so the start object of a 5-player room is listed here (D53): «Моє майно» and the cell with its nominal.
 * The character's portrait comes from the pack (#79); until it loads, the ring shows the role's first letter.
 */
import { usePageEdge } from '../app/pageEdge.ts';
import { useEffect, useRef, useState } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import { audio } from '../audio/engine.ts';
import type { Config } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { focusIfFree } from '../plan/matchKeys.ts';
import { SkinArt } from '../skin/SkinArt.tsx';
import { formatAmount } from '../i18n/i18n.ts';
import { roleValues, type RoleId } from './roleText.ts';
import { TimerRing } from './TimerRing.tsx';
// The card frame and ribbon are the decision card's (redesign line E).
import '../ui/hud/cards.css';

/** Р6-К7: roles with no decisions of their own. */
export const SIMPLE_ROLES: ReadonlySet<RoleId> = new Set<RoleId>(['builder', 'logist', 'traveler']);

/** The viewer's place in the turn order and its start cash; null when every seat starts the same (spec §11). */
export interface StartOrder {
  readonly n: number;
  readonly players: number;
  readonly cash: number;
}

/** Scenario audit r1 L-1: seats are in turn order and each later seat starts with the step more (D192, D200). */
export function startOrder(
  config: Config,
  seat: number | null,
  players: number,
): StartOrder | null {
  if (seat === null || config.startCashStepPerSeat <= 0) return null;
  return { n: seat + 1, players, cash: config.startCash + config.startCashStepPerSeat * seat };
}

export interface RolePickProps {
  readonly roles: readonly [RoleId, RoleId];
  readonly config: Config;
  readonly busy: boolean;
  readonly newcomerRoom: boolean;
  readonly skin: SkinManifest | null;
  readonly deadline: { readonly msLeft: number; readonly receivedAt: number } | null;
  /** D53: what the viewer already owns (the start object on 5 players), as «name · nominal». */
  readonly holdings?: readonly string[];
  /** Scenario audit r1 L-1: why the start cash differs by seat. */
  readonly order?: StartOrder | null;
  readonly onPick: (role: RoleId) => void;
}

export function RolePick({
  roles,
  config,
  busy,
  newcomerRoom,
  skin,
  deadline,
  holdings = [],
  order = null,
  onPick,
}: RolePickProps) {
  // The top of `.role-pick` (role-pick.css): the honey glow on espresso, over the island's water.
  usePageEdge(
    'color-mix(in srgb, var(--honey) 18%, color-mix(in srgb, var(--espresso) 82%, var(--island-water)))',
    'layer',
  );
  const { t, locale } = useI18n();
  /** The card just tapped, shown as chosen (the other dims) while the pick is on its way (redesign G3). */
  const [picked, setPicked] = useState<RoleId | null>(null);
  // Scenario audit r1 group 7 H3: the pick has a short timer, so from the keyboard it starts on the first role (when
  // focus is free, as at «Твій хід»), not 12 Tabs away through the whole screen.
  const first = useRef<HTMLButtonElement>(null);
  // Scenario audit r5 group 7 M-3 (spec §25 З374): without scrolling to it, so the pick keeps its title and timer in
  // view (the focus on the first role scrolled them off a 360×640 phone at 200 %).
  useEffect(() => {
    focusIfFree(document, first.current, { preventScroll: true });
  }, []);
  // Sound audit r2 M2 (D399): the match starts here (after «Старт» or a rematch) on a short timer; it is heard at once,
  // not first by «час спливає».
  useEffect(() => {
    audio().play('sfx.island.join');
  }, []);
  return (
    <section className="role-pick" aria-labelledby="role-pick-title" data-testid="role-pick">
      <div className="rl2-card role-pick-card">
        <div className="rib honey">
          <div className="heading">
            <h3 id="role-pick-title">{t('ui.role.pick')}</h3>
          </div>
          {deadline !== null && (
            <TimerRing msLeft={deadline.msLeft} receivedAt={deadline.receivedAt} sound="warn" />
          )}
        </div>
        <div className="body">
          {order !== null && (
            <p className="role-pick-holdings" data-testid="role-order">
              {t('ui.role.order', {
                n: order.n,
                players: order.players,
                cash: formatAmount(locale, order.cash),
              })}
            </p>
          )}
          {holdings.length > 0 && (
            <p className="role-pick-holdings" data-testid="role-pick-holdings">
              {t('ui.property.open')}: {holdings.join(', ')}
            </p>
          )}
          {/* Menus clarity audit r1 M7: one tap picks, and what happens without a pick. */}
          {deadline !== null && (
            <p className="role-pick-note" data-testid="role-pick-note">
              {t('ui.role.timeoutNote')}
            </p>
          )}
          <div className={busy && picked !== null ? 'role-cards has-pick' : 'role-cards'}>
            {roles.map((role) => {
              const simple = newcomerRoom && SIMPLE_ROLES.has(role);
              const name = t(`role.${role}.name`);
              const character =
                skin === null
                  ? undefined
                  : (skin.locales[locale]?.[`role.${role}.character`] ??
                    skin.roles[role].characterName);
              return (
                <button
                  key={role}
                  ref={role === roles[0] ? first : undefined}
                  type="button"
                  className={busy && picked === role ? 'role-card picked' : 'role-card'}
                  aria-disabled={busy}
                  onClick={() => {
                    if (!busy) setPicked(role);
                    onPick(role);
                  }}
                >
                  <span className="role-ring" aria-hidden="true">
                    <span className="role-initial">{name.slice(0, 1)}</span>
                    <SkinArt id={skin?.roles[role].portrait} className="role-portrait" />
                  </span>
                  {simple && <span className="role-simple">{t('ui.role.simple')}</span>}
                  <strong className="role-name">{name}</strong>
                  {character !== undefined && <span className="role-character">{character}</span>}
                  <span className="role-desc">
                    {t(`role.${role}.desc`, roleValues(config, role, locale, t))}
                  </span>
                  {simple && <span className="role-tip">{t('ui.role.simpleTip')}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
