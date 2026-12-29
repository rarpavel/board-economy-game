/**
 * Spec §25 З930: whether friends may watch this match and how many do. The host has the switch; the others at the table
 * see the line while it is on. In the waiting room and in «☰».
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { RoomSession } from '../net/session.ts';
import { Switch } from '../ui/forms/index.ts';
import { Icon } from '../ui/icon/index.ts';

export type Watching = NonNullable<RoomSession['watching']>;

export function WatchAllow({
  watching,
  onChange,
  disabled = false,
}: {
  readonly watching: Watching;
  readonly onChange: (allowed: boolean) => void;
  readonly disabled?: boolean;
}) {
  const { t } = useI18n();
  const { allowed, count, mine } = watching;
  if (!mine && !allowed) return null;
  return (
    <div className="watch-allow" data-testid="watch-allow">
      {mine ? (
        <Switch
          label={t('ui.watch.allow')}
          hint={t('ui.watch.allowHint')}
          checked={allowed}
          disabled={disabled}
          onChange={onChange}
          inputTestId="watch-switch"
        />
      ) : (
        <p>
          <Icon name="eye" size={18} /> {t('ui.watch.allow')}
        </p>
      )}
      {allowed && (
        <p className="meta" role="status" data-testid="watch-count">
          {t('ui.watch.count', { n: count })}
        </p>
      )}
    </div>
  );
}
