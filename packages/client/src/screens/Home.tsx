/** Grey hub: «З друзями» = create a room or enter a code (ux-spec-v2 §3), and why the last room ended. */
import { useState, type FormEvent } from 'react';
import { MAX_ROOM_SEATS, MIN_ROOM_SEATS, ROOM_CODE_LENGTH } from '@rollisle/protocol';
import type { MessageKey } from '../i18n/i18n.ts';
import type { RoomEnd } from '../net/connection.ts';
import { normaliseCode } from '../net/connection.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';

const NOTICE: Record<RoomEnd, MessageKey> = {
  kicked: 'ui.room.kicked',
  expired: 'ui.room.closed',
  replaced: 'ui.room.closed',
  roomGone: 'ui.room.closed',
  codeInvalid: 'ui.room.codeInvalid',
  roomFull: 'ui.room.full',
  versionMismatch: 'ui.hub.noConnection',
  network: 'ui.hub.noConnection',
};

export interface HomeProps {
  readonly notice: RoomEnd | null;
  readonly busy: boolean;
  readonly onCreate: (seats: number) => void;
  readonly onJoin: (code: string) => void;
}

export function Home({ notice, busy, onCreate, onJoin }: HomeProps) {
  const { t } = useI18n();
  const [seats, setSeats] = useState(4);
  const [code, setCode] = useState('');
  const valid = normaliseCode(code);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (valid !== null && !busy) onJoin(valid);
  };

  return (
    <main className="screen home">
      <h1>{t('ui.hub.withFriends')}</h1>
      {notice !== null && (
        <p role="alert" className="notice" data-testid="notice">
          {t(NOTICE[notice])}
        </p>
      )}

      <section aria-labelledby="create-h">
        <h2 id="create-h">{t('ui.hub.createRoom')}</h2>
        <div className="stepper" role="group" aria-label={t('ui.room.seats')}>
          <span>{t('ui.room.seats')}</span>
          <button
            type="button"
            aria-label={`${t('ui.room.seats')} −`}
            aria-disabled={seats <= MIN_ROOM_SEATS}
            onClick={() => setSeats((n) => Math.max(MIN_ROOM_SEATS, n - 1))}
          >
            −
          </button>
          <output aria-live="polite" data-testid="seats">
            {seats}
          </output>
          <button
            type="button"
            aria-label={`${t('ui.room.seats')} +`}
            aria-disabled={seats >= MAX_ROOM_SEATS}
            onClick={() => setSeats((n) => Math.min(MAX_ROOM_SEATS, n + 1))}
          >
            +
          </button>
        </div>
        <button type="button" className="primary" disabled={busy} onClick={() => onCreate(seats)}>
          {notice === 'expired' ? t('ui.room.createNew') : t('ui.hub.createRoom')}
        </button>
      </section>

      <section aria-labelledby="join-h">
        <h2 id="join-h">{t('ui.hub.enterCode')}</h2>
        <form onSubmit={submit}>
          <input
            aria-label={t('ui.room.code')}
            value={code}
            maxLength={ROOM_CODE_LENGTH + 2}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" disabled={busy || valid === null}>
            {t('ui.hub.enterCode')}
          </button>
        </form>
      </section>
    </main>
  );
}
