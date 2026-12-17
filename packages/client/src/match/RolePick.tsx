/**
 * Role pick (#93 decision 3, mockup M10, UX v2 §6.3): a screen over the board with the timer and two character
 * cards. One tap on a card picks (same as the grey screen, so the pick stays one action). A newcomer in the room
 * marks the roles that work on their own «Проста» (Р6-К7, texts-v1 §4.10). The skin's character name is shown when
 * the skin pack is loaded (texts-v1 §5.5).
 */
import type { SkinManifest } from '@rollisle/skins';
import type { Config } from '../board/model.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Badge } from '../ui/index.ts';
import { roleValues, type RoleId } from './roleText.ts';
import { TimerRing } from './TimerRing.tsx';

/** Р6-К7: roles with no decisions of their own. */
export const SIMPLE_ROLES: ReadonlySet<RoleId> = new Set<RoleId>(['builder', 'logist', 'traveler']);

export interface RolePickProps {
  readonly roles: readonly [RoleId, RoleId];
  readonly config: Config;
  readonly busy: boolean;
  readonly newcomerRoom: boolean;
  readonly skin: SkinManifest | null;
  readonly deadline: { readonly msLeft: number; readonly receivedAt: number } | null;
  readonly onPick: (role: RoleId) => void;
}

export function RolePick({
  roles,
  config,
  busy,
  newcomerRoom,
  skin,
  deadline,
  onPick,
}: RolePickProps) {
  const { t, locale } = useI18n();
  return (
    <section className="role-pick" aria-labelledby="role-pick-title" data-testid="role-pick">
      <header>
        <h2 id="role-pick-title">{t('ui.role.pick')}</h2>
        {deadline !== null && (
          <TimerRing msLeft={deadline.msLeft} receivedAt={deadline.receivedAt} sound="warn" />
        )}
      </header>
      <div className="role-cards">
        {roles.map((role) => {
          const simple = newcomerRoom && SIMPLE_ROLES.has(role);
          const character =
            skin === null
              ? undefined
              : (skin.locales[locale]?.[`role.${role}.character`] ??
                skin.roles[role].characterName);
          return (
            <button
              key={role}
              type="button"
              className="role-card"
              aria-disabled={busy}
              onClick={() => onPick(role)}
            >
              {simple && <Badge>{t('ui.role.simple')}</Badge>}
              <strong>{t(`role.${role}.name`)}</strong>
              {character !== undefined && <span className="meta">{character}</span>}
              <span>{t(`role.${role}.desc`, roleValues(config, role, locale, t))}</span>
              {simple && <span className="meta">{t('ui.role.simpleTip')}</span>}
            </button>
          );
        })}
      </div>
    </section>
  );
}
