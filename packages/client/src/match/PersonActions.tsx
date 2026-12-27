/**
 * Issue 110 decisions 5 and 9: the person part of a player card (avatar menu in a match, a results row):
 * «Додати в друзі» (not for a friend, a blocked player or a sent request), «Заблокувати» behind a confirmation,
 * «Поскаржитися на нік» behind one too (scenario audit r1 group 4 M5: one tap sent it, by mistake, with no way back),
 * «Розблокувати» once blocked here (M6), and the answer of the last action as a status line.
 */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import type { PeopleView, Person } from './usePeople.ts';
import { ReportReasons } from './ReportReasons.tsx';

export function PersonActions({
  person,
  name,
  people,
  onBlocked,
  showName = false,
}: {
  person: Person;
  /** How the card names the player (the nick with its 4-digit tag, or the seat number). */
  name: string;
  people: PeopleView;
  onBlocked?: () => void;
  /** The results list names the player; the avatar menu sits under the avatar already. */
  showName?: boolean;
}) {
  const { t } = useI18n();
  const [confirm, setConfirm] = useState<'block' | 'report' | 'reasons' | null>(null);
  /**
   * Menus clarity audit r1 M3: on the results list «Заблокувати» and «Поскаржитися на нік» stood right under the win
   * («as if the game suggests reporting a colleague»); there they wait behind «…», as in the friends list. The avatar
   * menu of a match is a menu already and shows them at once.
   */
  const [more, setMore] = useState(!showName);
  /**
   * UI re-audit r6 architect M3 (D503): on 360×640 and 844×390 the confirm buttons fell below the card's fold with no
   * sign of a scroll; an opened confirmation brings its buttons into view.
   */
  const confirmRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (confirm !== 'block' && confirm !== 'report') return;
    const last = confirmRef.current?.lastElementChild;
    if (last instanceof HTMLElement && typeof last.scrollIntoView === 'function')
      last.scrollIntoView({ block: 'nearest' });
  }, [confirm]);
  const id = person.userId;
  const note = people.note(id);
  const blocked = people.blocked(id);
  return (
    <span className="person-actions" data-testid="person-actions" data-seat={person.seat}>
      {showName && <span className="nick">{name}</span>}
      {confirm === null && people.canAdd(id) && (
        <button
          type="button"
          className="rl-btn2"
          data-testid="add-friend"
          aria-disabled={people.busy}
          onClick={() => void people.add(id)}
        >
          {/* Scenario audit r3 g4 L-2: the hint says «відповісти в картці»; for a person who asked, it is «Прийняти». */}
          {people.incomingSeats.some((p) => p.userId === id)
            ? t('ui.friends.accept')
            : t('ui.people.addFriend')}
        </button>
      )}
      {showName && confirm === null && (
        <Button
          className="person-more"
          data-testid="person-more"
          aria-expanded={more}
          aria-label={t('ui.react.player', { nick: name })}
          onClick={() => setMore((m) => !m)}
        >
          …
        </Button>
      )}
      {more && confirm === null && !blocked && (
        <button
          type="button"
          className="rl-btn2"
          data-testid="block"
          aria-disabled={people.busy}
          onClick={() => setConfirm('block')}
        >
          {t('ui.friends.block')}
        </button>
      )}
      {more && confirm === null && blocked && (
        <Button
          data-testid="unblock"
          aria-disabled={people.busy}
          onClick={() => void people.unblock(id)}
        >
          {t('ui.friends.unblock')}
        </Button>
      )}
      {more && confirm === null && (
        <button
          type="button"
          className="rl-btn2"
          data-testid="report"
          aria-disabled={people.busy}
          onClick={() => setConfirm('report')}
        >
          {t('ui.friends.report')}
        </button>
      )}
      {confirm === 'report' && (
        <span className="person-menu" role="group" data-testid="report-confirm" ref={confirmRef}>
          <span>{t('ui.friends.reportConfirm', { nick: name })}</span>
          <Button
            data-testid="report-send"
            aria-disabled={people.busy}
            onClick={() =>
              // As the block: the question stays open while another action still runs (nothing was sent).
              void people.report(id).then((ok) => {
                if (ok !== null) setConfirm(null);
              })
            }
          >
            {t('ui.friends.report')}
          </Button>
          <Button variant="text" onClick={() => setConfirm(null)}>
            {t('ui.friends.cancel')}
          </Button>
        </span>
      )}
      {more && confirm === null && (
        <Button
          data-testid="report-more"
          aria-disabled={people.busy}
          onClick={() => setConfirm('reasons')}
        >
          {t('ui.report.more')}
        </Button>
      )}
      {confirm === 'reasons' && (
        <ReportReasons
          busy={people.busy}
          onCancel={() => setConfirm(null)}
          onPick={(reason) =>
            // As the nick report: the reasons stay open while another action still runs (nothing was sent).
            void people.report(id, reason).then((ok) => {
              if (ok !== null) setConfirm(null);
            })
          }
        />
      )}
      {confirm === 'block' && (
        <span className="person-menu" role="group" data-testid="block-confirm" ref={confirmRef}>
          <span>{t('ui.friends.blockConfirm', { nick: name })}</span>
          {/* Clarity audit r3 M22 (D447): whether they learn of it and how it is undone. */}
          <span className="block-note">{t('ui.friends.blockNote')}</span>
          <button
            type="button"
            aria-disabled={people.busy}
            onClick={() =>
              void people.block(id).then((ok) => {
                if (ok === null) return;
                setConfirm(null);
                if (ok) onBlocked?.();
              })
            }
          >
            {t('ui.friends.block')}
          </button>
          <button type="button" onClick={() => setConfirm(null)}>
            {t('ui.friends.cancel')}
          </button>
        </span>
      )}
      {note !== null && (
        <span role="status" className="person-note" data-testid="person-note">
          {t(note)}
        </span>
      )}
    </span>
  );
}

/** the nick with its 4-digit tag; a 13–17 player (no nick, D191) and a seat the room did not name keep the seat number. */
export function personName(person: Person | undefined, fallback: string): string {
  if (person?.nick == null) return fallback;
  return person.tag === null
    ? person.nick
    : `${person.nick} #${String(person.tag).padStart(4, '0')}`;
}
