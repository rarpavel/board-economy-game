/**
 * Spec §25 З1000: who plays round this device. Names are optional («Гравець 2»), kept only here for the next time, and
 * the note about rewards stands above the button (D1240).
 */
import { useState } from 'react';
import {
  LIMIT_STEP_MIN,
  MAX_LIMIT_MIN,
  MAX_ROOM_SEATS,
  MIN_LIMIT_MIN,
  MIN_ROOM_SEATS,
} from '@rollisle/protocol';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { lastBotLevel } from '../net/botLevel.ts';
import { soloLimitMin } from '../screens/soloLimit.ts';
import { Stepper, TextInput } from '../ui/forms/index.ts';
import { ContextButton } from '../ui/index.ts';
import { DeviceNote } from './DeviceCard.tsx';
import type { DeviceSetup } from './deviceLink.ts';

export const TOGETHER_NAMES_KEY = 'rl.together';
/** A name has to fit a seat's chip on a phone. */
export const NAME_MAX = 12;

function lastNames(): string[] {
  try {
    const raw: unknown = JSON.parse(deviceStorage().getItem(TOGETHER_NAMES_KEY) ?? 'null');
    if (Array.isArray(raw))
      return raw
        .filter((n): n is string => typeof n === 'string')
        .slice(0, MAX_ROOM_SEATS)
        .map((n) => n.slice(0, NAME_MAX));
  } catch {
    // Unreadable: the form starts empty.
  }
  return [];
}

export function TogetherForm({
  busy,
  onStart,
}: {
  readonly busy: boolean;
  readonly onStart: (setup: DeviceSetup) => void;
}) {
  const { t } = useI18n();
  const [typed, setTyped] = useState<readonly string[]>(lastNames);
  const [people, setPeople] = useState(() => Math.max(MIN_ROOM_SEATS, typed.length));
  const [bots, setBots] = useState(0);
  const [limitChoice, setLimit] = useState<number | null>(null);
  const maxBots = MAX_ROOM_SEATS - people;
  const botsNow = Math.min(bots, maxBots);
  const limit = limitChoice ?? soloLimitMin(people + botsNow, false);
  const seats = Array.from({ length: people }, (_, i) => i);
  const fallback = (i: number): string => t('ui.together.name', { n: i + 1 });
  const names = seats.map((i) => typed[i]?.trim().replace(/\s+/g, ' ') || fallback(i));
  const same = new Set(names.map((n) => n.toLocaleLowerCase())).size < names.length;

  const start = (): void => {
    if (busy || same) return;
    try {
      // What was typed, so a seat left empty stays «Гравець N» in any language.
      const keep = seats.map((i) => typed[i]?.trim() ?? '');
      deviceStorage().setItem(TOGETHER_NAMES_KEY, JSON.stringify(keep));
    } catch {
      // No room on the device: the names are just not remembered.
    }
    onStart({ kind: 'together', names, bots: botsNow, limitMin: limit, level: lastBotLevel() });
  };

  return (
    <div className="together-form">
      <Stepper
        label={t('ui.together.people')}
        downLabel={`${t('ui.together.people')} −`}
        upLabel={`${t('ui.together.people')} +`}
        value={people}
        min={MIN_ROOM_SEATS}
        max={MAX_ROOM_SEATS}
        onChange={setPeople}
        valueTestId="together-people"
      />
      <div className="together-names">
        {seats.map((i) => (
          <TextInput
            key={i}
            aria-label={fallback(i)}
            placeholder={fallback(i)}
            value={typed[i] ?? ''}
            maxLength={NAME_MAX}
            autoComplete="off"
            enterKeyHint="done"
            data-testid="together-name"
            onChange={(e) => {
              const { value } = e.target;
              setTyped((was) =>
                Array.from({ length: Math.max(was.length, i + 1) }, (_, k) =>
                  k === i ? value : (was[k] ?? ''),
                ),
              );
            }}
          />
        ))}
      </div>
      {same && (
        <p className="hint" role="alert" data-testid="together-same">
          {t('ui.together.sameName')}
        </p>
      )}
      {maxBots > 0 && (
        <Stepper
          label={t('ui.hub.bots')}
          downLabel={`${t('ui.hub.bots')} −`}
          upLabel={`${t('ui.hub.bots')} +`}
          value={botsNow}
          min={0}
          max={maxBots}
          onChange={setBots}
          valueTestId="together-bots"
        />
      )}
      <Stepper
        label={t('ui.room.limit')}
        downLabel={`${t('ui.room.limit')} −`}
        upLabel={`${t('ui.room.limit')} +`}
        value={limit}
        min={MIN_LIMIT_MIN}
        max={MAX_LIMIT_MIN}
        step={LIMIT_STEP_MIN}
        onChange={setLimit}
        format={(v) => t('ui.room.limitValue', { limit: v })}
        valueTestId="together-limit"
      />
      <p className="meta">{t('ui.together.namesNote')}</p>
      <DeviceNote />
      <ContextButton aria-disabled={busy || same} onClick={start} data-testid="together-start">
        {t('ui.together.start')}
      </ContextButton>
    </div>
  );
}
