/**
 * Waiting room (ux-spec-v2 §6.2, D86; #93 decision 3, mockup R01; redesign «Глина і мед 2.0» line S7): the espresso
 * code card with share and copy, seats as player rows (portrait in the player colour, «Ти» on the own row, a crown on
 * the host, open places that wait for people), the «Новачок» chip (D132), room settings (#68: host edits, the others
 * read them) with switches for the tempos, and the host's «Старт» in a bar at the bottom. Kicking asks in the
 * redesign's modal. Bots take the places still open only at the start (§12 «боти заповнюють вільні місця»): until
 * then an open place says so, so a fresh room does not look full of bots.
 */
import { copyText } from '../app/copyText.ts';
import { RuleCards } from '../onboarding/RuleCards.tsx';
import { FieldPicker } from '../skin/FieldPicker.tsx';
import { DEFAULT_ROOM_SKIN, type FieldChoice } from '../skin/roomSkin.ts';
import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/engine.ts';
import {
  MAX_ROOM_SEATS,
  MIN_ROOM_SEATS,
  type Appearance,
  type RoomSettingsInput,
  type ServerMessage,
} from '@rollisle/protocol';
import { FrameRing, WornTitle } from '../profile/Worn.tsx';
import { initialsOf } from './League.tsx';
import { RoomQr } from './RoomQr.tsx';
import type { BotLevel } from '../net/botLevel.ts';
import { seatRows } from '../net/session.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Banner, Button, ContextButton } from '../ui/index.ts';
import { Select, Stepper, Switch } from '../ui/forms/index.ts';
import { Portrait } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { ConfirmModal } from '../ui/overlay/index.ts';
import { WatchAllow, type Watching } from '../match/WatchAllow.tsx';
import { ReportReasons } from '../match/ReportReasons.tsx';
import {
  LIMIT_CHOICES,
  realMin,
  RESERVE_CHOICES,
  STEP_CHOICES,
  withValue,
  startZapasMs,
} from './roomSettings.ts';

type Lobby = Extract<ServerMessage, { type: 'lobby' }>;

export interface WaitingRoomProps {
  readonly lobby: Lobby;
  readonly link: string;
  readonly onStart: () => void;
  /**
   * Scenario audit r7 g3 L-3 (spec §25 З441): this device has no connection to the room now («Відновлюємо зв'язок…»
   * above). «Старт» looked live and a tap did nothing; it is off until the room answers again.
   */
  readonly offline?: boolean;
  readonly onKick: (slot: number) => void;
  readonly onLeave: () => void;
  readonly onSettings?: (patch: Partial<RoomSettingsInput>) => void;
  /** Issue 237 (D208): members paying on the web, and whether the host's start waits for them. */
  readonly paying?: { readonly slots: readonly number[]; readonly startInMs: number | null };
  /** Issue 112 decision 5: what each member wears, by lobby slot (frame ring, title under the name). */
  readonly appearance?: ReadonlyMap<number, Appearance>;
  /** Issue 97 decision 5: the room's bot level, read-only in the settings; null until the room says. */
  readonly botLevel?: BotLevel | null;
  /** Round-3 audit u4 M3: the members' nicks by lobby slot (`lobbyNicks`; a 13–17 player's alias, or null for themself, D191, D431). */
  readonly nicks?: readonly { readonly slot: number; readonly nick: string | null }[];
  /** Round-3 audit u4 M2: the viewer's own nick for their own row, which the room may name to nobody (D191). */
  readonly ownNick?: string | null;
  /** Scenario audit r4 g5 H-1 (D438): the alias the others see this 13–17 viewer by (`selfAlias`). */
  readonly selfAlias?: string | null;
  /** Scenario audit r1 group 4 M7: the room's board skin (`roomSkin`), named in the seats panel. */
  readonly skin?: string;
  /** Spec §25 З740: the host picks the field here; `random` = «Випадкове» drew it. Absent = nobody picks. */
  readonly field?: { readonly random: boolean; readonly onPick: (choice: FieldChoice) => void };
  /**
   * Safety audit r1 H3 (D314): block or report another member by seat (the room knows seats, not ids); resolves to
   * whether the server took it. Absent = no person menu.
   */
  readonly onSafety?: (slot: number, action: RoomSafetyAction) => Promise<boolean>;
  /** Scenario audit r2 group 1 M-4 (З111): the host changes the number of seats. Absent = not offered. */
  readonly onSeats?: (seats: number) => void;
  /**
   * Scenario audit r2 group 4 M-1: the viewer's friends who could come (not in a match), called to this room with
   * «Запросити». Absent or empty = no list (guests, solo rooms, no friends yet).
   */
  readonly friends?: readonly RoomFriend[];
  readonly onInviteFriend?: (userId: string) => void;
  /** З930: friends may watch the match; null = this room has none of it. */
  readonly watching?: Watching | null;
  readonly onWatch?: (allowed: boolean) => void;
}

/** A friend row in the waiting room; `invited` once the invite was sent from here. */
export interface RoomFriend {
  readonly userId: string;
  readonly nick: string;
  readonly invited: boolean;
}

export type RoomSafetyAction = 'block' | 'nick' | 'request' | 'other';

/** D314: «…» on another member's row: report the nick, another reason, or block behind a confirmation. */
function SeatSafety({
  name,
  onAction,
}: {
  readonly name: string;
  readonly onAction: (action: RoomSafetyAction) => Promise<boolean>;
}) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'closed' | 'menu' | 'reasons' | 'block'>('closed');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<
    'ui.friends.reported' | 'ui.room.blockedHere' | 'ui.hub.noConnection' | null
  >(null);
  const act = (action: RoomSafetyAction): void => {
    if (busy) return;
    setBusy(true);
    void onAction(action).then((ok) => {
      setBusy(false);
      setMode('closed');
      setNote(
        ok
          ? action === 'block'
            ? // Safety audit r2 L4 (D342): the block holds from the next room; this one is shared until someone leaves.
              'ui.room.blockedHere'
            : 'ui.friends.reported'
          : 'ui.hub.noConnection',
      );
    });
  };
  return (
    <span
      className={
        mode === 'closed' && note === null ? 'person-actions' : 'person-actions seat-safety-open'
      }
      data-testid="seat-safety"
    >
      <Button
        className="person-more"
        data-testid="seat-more"
        aria-expanded={mode !== 'closed'}
        aria-label={t('ui.react.player', { nick: name })}
        onClick={() => setMode((m) => (m === 'closed' ? 'menu' : 'closed'))}
      >
        …
      </Button>
      {mode === 'menu' && (
        <span className="person-menu" role="group">
          <Button data-testid="seat-report" aria-disabled={busy} onClick={() => act('nick')}>
            {t('ui.friends.report')}
          </Button>
          <Button
            data-testid="seat-report-more"
            aria-disabled={busy}
            onClick={() => setMode('reasons')}
          >
            {t('ui.report.more')}
          </Button>
          <Button data-testid="seat-block" aria-disabled={busy} onClick={() => setMode('block')}>
            {t('ui.friends.block')}
          </Button>
        </span>
      )}
      {mode === 'reasons' && (
        <ReportReasons
          busy={busy}
          reasons={['request', 'other']}
          onCancel={() => setMode('closed')}
          onPick={(reason) => act(reason === 'behavior' ? 'other' : reason)}
        />
      )}
      {mode === 'block' && (
        <span className="person-menu" role="group" data-testid="seat-block-confirm">
          <span>{t('ui.friends.blockConfirm', { nick: name })}</span>
          {/* Clarity audit r3 M22 (D447): whether they learn of it and how it is undone. */}
          <span className="block-note">{t('ui.friends.blockNote')}</span>
          <Button aria-disabled={busy} data-testid="seat-block-yes" onClick={() => act('block')}>
            {t('ui.friends.block')}
          </Button>
          <Button onClick={() => setMode('closed')}>{t('ui.friends.cancel')}</Button>
        </span>
      )}
      {note !== null && (
        <span role="status" className="person-note" data-testid="seat-safety-note">
          {t(note)}
        </span>
      )}
    </span>
  );
}

function SettingsPanel({
  lobby,
  settings,
  editable,
  onSettings,
  botLevel,
}: {
  lobby: Lobby;
  settings: RoomSettingsInput;
  editable: boolean;
  onSettings: (patch: Partial<RoomSettingsInput>) => void;
  botLevel: BotLevel | null;
}) {
  const { t } = useI18n();
  const real = realMin(settings);
  const seats = seatRows(lobby).length;
  const paces = [
    ...(settings.learningPace ? [t('ui.tempo.learn.name')] : []),
    ...(settings.calmPace ? [t('ui.tempo.calm.name')] : []),
  ];
  // Round 2 re-audit u5 M1 / u4 M4: the kit's Select, not the browser's (a guest reads it disabled).
  const select = (
    id: string,
    label: string,
    value: number,
    choices: readonly number[],
    text: (v: number) => string,
    key: 'limitMin' | 'stepSec' | 'reserveSec',
  ) => (
    <div className="wr-setting">
      <Select
        testId={id}
        label={label}
        value={String(value)}
        disabled={!editable}
        options={withValue(choices, value).map((v) => ({ value: String(v), label: text(v) }))}
        onChange={(v) => onSettings({ [key]: Number(v) })}
      />
    </div>
  );
  const check = (
    id: string,
    label: string,
    desc: string,
    value: boolean,
    key: 'calmPace' | 'learningPace' | 'noTimers',
  ) => (
    <Switch
      testId={id}
      label={label}
      hint={desc === '' ? undefined : desc}
      checked={value}
      disabled={!editable}
      onChange={(checked) => onSettings({ [key]: checked })}
    />
  );
  return (
    <section
      aria-labelledby="settings-h"
      data-testid="room-settings"
      className="wr-panel room-settings"
    >
      <h2 id="settings-h">{t('ui.room.settings')}</h2>
      {botLevel !== null && (
        <p className="meta" data-testid="room-bot-level">
          {t(`ui.hub.botLevel.${botLevel}`)}
        </p>
      )}
      {/* Menus clarity audit r1 H1: one line says how long the game takes, above every clock and timer. */}
      <p className="room-length" data-testid="tempo-desc">
        {settings.noTimers
          ? t('ui.tempo.notimers.desc')
          : t('ui.tempo.normal.desc', { 'room.realMin': real })}
      </p>
      {/* Menus clarity r1 re-check: right under the length, not after the switches, so «Годинник партії» below reads. */}
      {!settings.noTimers && <p className="note">{t('ui.tempo.realNote')}</p>}
      {select(
        'set-limit',
        t('ui.room.limit'),
        settings.limitMin,
        LIMIT_CHOICES,
        (v) => t('ui.room.limitValue', { limit: v }),
        'limitMin',
      )}
      {/* Р6-К5: only a solo room (one person, the rest bots) can play without timers. */}
      {lobby.members.length === 1 &&
        check('set-notimers', t('ui.tempo.notimers.desc'), '', settings.noTimers, 'noTimers')}
      {/* З465: seven times in one list read by nobody; the length and the clock stay, the finer times fold. What is on
          inside is named on the fold, so a guest sees it without opening. */}
      <details className="room-more" data-testid="room-more">
        <summary>
          {t('ui.room.more')}
          {paces.length > 0 && <span className="room-more-on"> · {paces.join(', ')}</span>}
        </summary>
        {select(
          'set-step',
          t('ui.room.step'),
          settings.stepSec,
          STEP_CHOICES,
          (v) => t('ui.room.secValue', { sec: v }),
          'stepSec',
        )}
        {/* Clarity check r3: «базова частина 60 с» beside «на старті 7:40» read by no one; each choice is the start total. */}
        {select(
          'set-reserve',
          t('ui.room.zapasPick'),
          settings.reserveSec,
          RESERVE_CHOICES,
          (v) => minSecText(t, startTotalMs({ ...settings, reserveSec: v }, seats)),
          'reserveSec',
        )}
        {!settings.noTimers && (
          <p className="meta" data-testid="zapas-total">
            {t('ui.room.zapasHow')}
          </p>
        )}
        {check(
          'set-learning',
          t('ui.tempo.learn.name'),
          // H1: the auto-on learning pace says why it is on; one switch, no second «Вимкнути» banner.
          lobby.learningAuto === true ? t('ui.tempo.learn.auto') : t('ui.tempo.learn.desc'),
          settings.learningPace,
          'learningPace',
        )}
        {check(
          'set-calm',
          t('ui.tempo.calm.name'),
          t('ui.tempo.calm.desc'),
          settings.calmPace,
          'calmPace',
        )}
      </details>
    </section>
  );
}

/** How long «Скопійовано» stays on the copy button. */
/** «6 хв 30 с», not «6:30», which a reader took for a time of day (clarity check r3). */
function minSecText(t: ReturnType<typeof useI18n>['t'], ms: number): string {
  const sec = Math.floor(ms / 1000);
  const min = Math.floor(sec / 60);
  return sec % 60 === 0
    ? t('ui.room.limitValue', { limit: min })
    : t('ui.room.minSecValue', { min, sec: sec % 60 });
}

/** «Запас» a seat starts the match with: the reserve plus its share of the clock (server matchSetup). */
function startTotalMs(s: RoomSettingsInput, seats: number): number {
  const z = startZapasMs(s, seats);
  return z.reserveMs + z.bankMs;
}

const COPIED_MS = 2000;
const NOBODY_PAYING = { slots: [], startInMs: null } as const;
const NOBODY_WEARS: ReadonlyMap<number, Appearance> = new Map();
const NO_NICKS: readonly { readonly slot: number; readonly nick: string | null }[] = [];
const NO_FRIENDS: readonly RoomFriend[] = [];

export function WaitingRoom({
  lobby,
  link,
  onStart,
  onKick,
  onLeave,
  onSettings = () => undefined,
  paying = NOBODY_PAYING,
  appearance = NOBODY_WEARS,
  botLevel = null,
  nicks = NO_NICKS,
  ownNick = null,
  selfAlias = null,
  skin = DEFAULT_ROOM_SKIN,
  field,
  onSafety,
  onSeats,
  friends = NO_FRIENDS,
  onInviteFriend,
  watching = null,
  onWatch = () => undefined,
  offline = false,
}: WaitingRoomProps) {
  const { t } = useI18n();
  /** Round-3 audit u4 M3: who sits in a row, by nick; «Гравець N» for a member the room names to nobody. */
  const nickOf = (row: {
    readonly member: { readonly slot: number } | null;
    readonly isYou: boolean;
  }) => {
    if (row.member === null) return null;
    const slot = row.member.slot;
    // D431: the others see a 13–17 player by an alias; the player sees their own nick.
    const sent = nicks.find((n) => n.slot === slot)?.nick ?? null;
    return row.isYou ? (ownNick ?? sent) : sent;
  };
  const worn = (member: { readonly slot: number } | null): Appearance | undefined =>
    member === null ? undefined : appearance.get(member.slot);
  const amHost = lobby.host === lobby.you;
  const rows = seatRows(lobby);
  const [kickSlot, setKickSlot] = useState<number | null>(null);
  const kickRow = rows.find((r) => r.member !== null && r.member.slot === kickSlot);
  // Round-3 audit u4 M3: the host sees whom they kick.
  const kickNick = kickRow === undefined ? null : nickOf(kickRow);
  /**
   * Scenario audit r5 g1 C-1: who is not connected when the host taps «Старт». A member away longer than the match
   * window loses the seat to a bot at the start, so the host is asked first.
   */
  const [startAsk, setStartAsk] = useState(false);
  const droppedNames = rows
    .filter((r) => r.member !== null && !r.isYou && !r.member.connected)
    .map((r) => nickOf(r) ?? t('ui.react.player', { nick: `${(r.member?.slot ?? r.index) + 1}` }));
  // Everyone back: the ask closes for good, so a later drop does not open it without a tap on «Старт».
  if (startAsk && droppedNames.length === 0) setStartAsk(false);

  /** Scenario audit r1 M-2: a copy says so on its button for a moment. */
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(id);
  }, [copied]);
  const copy = async (): Promise<void> => {
    // Not allowed: the link stays on screen as the code.
    if (await copyText(link)) setCopied(true);
  };
  const share = async (): Promise<void> => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ url: link });
        return;
      } catch {
        // Cancelled or not allowed: fall back to copying.
      }
    }
    await copy();
  };
  /** Scenario audit r1 M-8: the host role came to this player while in the room (the host left or is away). */
  const [wasHost, setWasHost] = useState(amHost);
  const [becameHost, setBecameHost] = useState(false);
  useEffect(() => {
    if (amHost && !wasHost) setBecameHost(true);
    if (!amHost) setBecameHost(false);
    setWasHost(amHost);
  }, [amHost, wasHost]);
  /** Scenario audit r1 M-8: the host's «Вийти» asks first, saying what happens to the room. */
  const [leaveAsk, setLeaveAsk] = useState(false);
  // The room hands the role to the earliest other member (D86); members come in join order.
  const nextHost = lobby.members.find((m) => m.slot !== lobby.you) ?? null;
  const nextHostNick =
    nextHost === null
      ? null
      : (nicks.find((n) => n.slot === nextHost.slot)?.nick ??
        t('ui.react.player', { nick: `${nextHost.slot + 1}` }));
  const people = lobby.members.length;
  const free = rows.length - people;
  // Scenario audit r3 g1 M-7: a seat more or less can move the match clock (20 → 25 min for five); say so by the seats.
  const limit = lobby.settings?.limitMin ?? null;
  const [seenShape, setSeenShape] = useState({ seats: rows.length, limit });
  const [clockMoved, setClockMoved] = useState<number | null>(null);
  if (seenShape.seats !== rows.length || seenShape.limit !== limit) {
    setClockMoved(seenShape.seats !== rows.length && seenShape.limit !== limit ? limit : null);
    setSeenShape({ seats: rows.length, limit });
  }
  // Sound audit M5 (D318): a friend who comes in is heard; the player waits with the phone in hand, eyes elsewhere.
  const seenPeople = useRef(people);
  useEffect(() => {
    if (people > seenPeople.current) audio().play('sfx.island.join');
    seenPeople.current = people;
  }, [people]);
  const hostNick = (() => {
    const row = rows.find((r) => r.isHost);
    return row === undefined ? null : nickOf(row);
  })();

  const codeCard = (
    <section key="code" aria-labelledby="code-h" className="wr-code">
      <h2 id="code-h">{t('ui.room.code')}</h2>
      <p className="room-code" data-testid="room-code" lang="en">
        {lobby.code}
      </p>
      {/* Scenario audit r3 g1 L-2: no free seat, nobody to sit on one. */}
      {free > 0 && (
        <p className="wr-invite" data-testid="room-invite">
          {t('ui.room.invite')}
        </p>
      )}
      {becameHost && (
        <p className="wr-status" data-testid="room-now-host" role="status">
          {t('ui.room.nowHost')}
        </p>
      )}
      {/* Scenario audit r2 group 1 L-2: «Чекаємо друзів…» only while nobody has come yet. */}
      {amHost && free > 0 && people === 1 && (
        <p className="wr-status" data-testid="room-status">
          {t('ui.room.waitFriends')}
        </p>
      )}
      <div className="room-code-actions">
        <Button onClick={() => void share()}>
          <Icon name="share" size={20} />
          {t('ui.room.share')}
        </Button>
        <RoomQr link={link} code={lobby.code} people={people} seats={rows.length} />
        <Button onClick={() => void copy()} data-testid="room-copy">
          <Icon name={copied ? 'check' : 'copy'} size={20} />
          <span aria-live="polite">{t(copied ? 'ui.room.copied' : 'ui.room.copy')}</span>
        </Button>
      </div>
      {/* Scenario audit r2 group 4 M-1: a friend is called into this room, not into a new one. */}
      {onInviteFriend !== undefined && free > 0 && friends.length > 0 && (
        <div className="wr-friends" data-testid="room-friends">
          <h3 className="wr-friends-h">{t('ui.call.button')}</h3>
          <ul>
            {friends.map((f) => (
              <li key={f.userId} data-friend={f.userId}>
                <span className="wr-friend-nick">{f.nick}</span>
                {/* Always there, so a screen reader hears the answer when it takes the button's place (З469). */}
                <span role="status" className="wr-friend-status">
                  {f.invited && (
                    <span className="wr-friend-sent" data-testid="room-friend-invited">
                      {t('ui.friends.invited')}
                    </span>
                  )}
                </span>
                {!f.invited && (
                  <Button
                    onClick={() => onInviteFriend(f.userId)}
                    data-testid="room-friend-invite"
                    aria-label={`${t('ui.friends.invite')}: ${f.nick}`}
                  >
                    {t('ui.friends.invite')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
  const seatsPanel = (
    <section key="seats" aria-labelledby="seats-h" className="wr-panel wr-seats">
      <h2 id="seats-h">{t('ui.room.seats')}</h2>
      <p className="wr-count" data-testid="room-count" aria-live="polite">
        {t('ui.room.peopleCount', { people, seats: rows.length })}
      </p>
      {/* Scenario audit r2 group 1 M-4: a fifth friend fits without a new room; never below a taken seat. */}
      {amHost && onSeats !== undefined && (
        <Stepper
          label={t('ui.room.seats')}
          downLabel={`${t('ui.room.seats')} −`}
          upLabel={`${t('ui.room.seats')} +`}
          value={rows.length}
          min={Math.max(MIN_ROOM_SEATS, ...lobby.members.map((m) => m.slot + 1))}
          max={MAX_ROOM_SEATS}
          onChange={onSeats}
          valueTestId="room-seats"
        />
      )}
      {clockMoved !== null && (
        <p className="wr-count" data-testid="room-clock-moved" role="status">
          {t('ui.room.clockMoved', { limit: clockMoved })}
        </p>
      )}
      <ol className="seats" data-testid="seats-list">
        {rows.map((row) => {
          const nick = nickOf(row);
          if (row.member === null) {
            return (
              <li key={row.index} data-testid="seat" data-kind="free">
                {/* Clarity r1 H6: no «+», the row is not a button. */}
                <span className="seat-free-mark" aria-hidden="true" />
                <span className="seat-name">
                  <span className="seat-title">{t('ui.room.freeSeat')}</span>{' '}
                  <span className="seat-sub">{t('ui.room.freeSeatBot')}</span>
                </span>
              </li>
            );
          }
          return (
            <li
              key={row.index}
              data-testid="seat"
              data-kind="member"
              data-host={row.isHost || undefined}
              aria-current={row.isYou || undefined}
            >
              <FrameRing frame={worn(row.member)?.frame}>
                {/* Scenario audit r1 L-2: the colour follows the member's slot, so it stays when someone leaves. */}
                <Portrait
                  player={(row.member?.slot ?? row.index) + 1}
                  initials={
                    nick !== null ? initialsOf(nick) : `${(row.member?.slot ?? row.index) + 1}`
                  }
                />
              </FrameRing>
              <span className="seat-name">
                <span className="seat-title">
                  <span className="seat-nick">
                    {nick ??
                      t('ui.react.player', { nick: `${(row.member?.slot ?? row.index) + 1}` })}
                  </span>
                  {row.isHost && <Icon name="crown" size={16} className="seat-host" />}
                  {row.isYou && <span className="seat-you">{t('ui.hud.you')}</span>}
                </span>
                <WornTitle id={worn(row.member)?.title} />
                {/* Scenario audit r2 group 5 H-1: a 13–17 player learns the name the others see (D191). */}
                {row.isYou &&
                  row.member !== null &&
                  nicks.some((n) => n.slot === row.member?.slot && n.nick === null) && (
                    <span className="seat-sub" data-testid="seen-as">
                      {t('ui.room.seenAs', {
                        name: selfAlias ?? t('ui.react.player', { nick: `${row.member.slot + 1}` }),
                      })}
                    </span>
                  )}
                {/* Scenario audit r2 group 1 H-1: the chips and «Відновлюємо зв'язок…» sit under the nick, so on a
                    phone they no longer squeeze it to nothing next to «…» and «Вигнати». */}
                {(row.member?.newcomer === true ||
                  (row.member !== null && paying.slots.includes(row.member.slot)) ||
                  (row.member !== null && !row.member.connected)) && (
                  <span className="seat-tags">
                    {row.member?.newcomer === true && (
                      <span className="seat-chip" data-testid="newcomer">
                        {t('ui.room.newcomer')}
                      </span>
                    )}
                    {row.member !== null && paying.slots.includes(row.member.slot) && (
                      <span className="seat-chip" data-testid="seat-paying">
                        {t('ui.room.paying')}
                      </span>
                    )}
                    {row.member !== null && !row.member.connected && (
                      <span className="dropped">{t('ui.banner.reconnecting')}</span>
                    )}
                  </span>
                )}
              </span>
              {onSafety !== undefined && row.member !== null && !row.isYou && (
                <SeatSafety
                  name={nick ?? t('ui.react.player', { nick: `${row.member.slot + 1}` })}
                  onAction={(action) => onSafety(row.member?.slot ?? -1, action)}
                />
              )}
              {amHost && row.member !== null && !row.isYou && (
                <Button className="kick" onClick={() => setKickSlot(row.member?.slot ?? null)}>
                  {t('ui.room.kick')}
                </Button>
              )}
            </li>
          );
        })}
      </ol>
      {/* Scenario audit r1 group 4 M7: the board of the match, before the start; З740: seen, and the host picks it.
          Under the seats, so on a small phone it does not push the players down. */}
      <FieldPicker
        testId="room-field"
        skin={skin}
        random={field?.random ?? false}
        disabled={offline}
        onPick={amHost ? field?.onPick : undefined}
      />
    </section>
  );

  return (
    <main className={amHost ? 'screen waiting-room' : 'screen waiting-room guest'}>
      {/* Clarity r1 H6, scenario group 2 M2: a guest learns first who starts the game, also on a 360×640 phone. */}
      {!amHost && (
        <p className="wr-wait-host" data-testid="room-wait-host">
          {hostNick === null
            ? t('ui.room.waitHost')
            : t('ui.room.waitHostNick', { nick: hostNick })}
        </p>
      )}
      {/* З464: a guest is already in, so who else is here comes first; the host invites, so the code does. */}
      {amHost ? [codeCard, seatsPanel] : [seatsPanel, codeCard]}

      {/* Re-audit u2 M9: the seats come right under the code; the newcomer's rule cards and the settings follow (a
          second column from 768 px). */}
      {rows.find((r) => r.isYou)?.member?.newcomer === true && lobby.settings !== undefined && (
        <RuleCards limit={lobby.settings.limitMin} />
      )}

      {lobby.settings !== undefined && (
        <SettingsPanel
          lobby={lobby}
          settings={lobby.settings}
          editable={amHost}
          onSettings={onSettings}
          botLevel={botLevel}
        />
      )}

      {watching !== null && (watching.mine || watching.allowed) && (
        <div className="wr-panel">
          <WatchAllow watching={watching} onChange={onWatch} disabled={offline} />
        </div>
      )}

      {paying.startInMs !== null && (
        <Banner tone="hint" className="banner" testId="paying-hold">
          {t('ui.room.payingHold')}
        </Banner>
      )}

      <div className={amHost ? 'actions room-actions' : 'actions room-actions guest'}>
        {/* Clarity audit r3 M16 (D445): the host need not wait for everyone; a friend can take a bot's seat later.
            Inside the bar, so it stays right above «Старт» on a phone and in the desktop grid. */}
        {amHost && free > 0 && onInviteFriend !== undefined && (
          <p className="hint wr-call-later" data-testid="room-call-later">
            {t('ui.room.callLater')}
          </p>
        )}
        {amHost && (
          <ContextButton
            disabled={offline}
            data-testid="room-start"
            onClick={() => (droppedNames.length > 0 ? setStartAsk(true) : onStart())}
          >
            {t('ui.room.start')}
          </ContextButton>
        )}
        {/* Re-audit u5 L1: a button beside «Старт», not an underlined link. */}
        <Button onClick={amHost ? () => setLeaveAsk(true) : onLeave}>{t('ui.room.leave')}</Button>
      </div>

      <ConfirmModal
        open={leaveAsk}
        title={t('ui.room.leaveAsk')}
        description={
          people > 1
            ? t('ui.room.leaveNextHost', { nick: nextHostNick ?? '' })
            : t('ui.room.leaveCloses')
        }
        confirmLabel={t('ui.room.leave')}
        cancelLabel={t('ui.room.back')}
        danger
        testId="leave-room"
        onConfirm={() => {
          setLeaveAsk(false);
          onLeave();
        }}
        onCancel={() => setLeaveAsk(false)}
      />
      <ConfirmModal
        // З441: offline, the question closes with the button it came from.
        open={startAsk && droppedNames.length > 0 && !offline}
        title={t('ui.room.startAwayAsk', { nicks: droppedNames.join(', ') })}
        description={t(
          droppedNames.length === 1 ? 'ui.room.startAwayWhyOne' : 'ui.room.startAwayWhy',
        )}
        confirmLabel={t('ui.room.start')}
        cancelLabel={t('ui.room.startWait')}
        testId="start-away"
        onConfirm={() => {
          setStartAsk(false);
          onStart();
        }}
        onCancel={() => setStartAsk(false)}
      />
      <ConfirmModal
        open={kickSlot !== null}
        title={t('ui.room.kick')}
        description={kickNick}
        confirmLabel={t('ui.room.kick')}
        cancelLabel={t('ui.room.back')}
        danger
        testId="kick"
        onConfirm={() => {
          if (kickSlot !== null) onKick(kickSlot);
          setKickSlot(null);
        }}
        onCancel={() => setKickSlot(null)}
      />
    </main>
  );
}
