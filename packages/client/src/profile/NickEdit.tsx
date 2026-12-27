/**
 * The nick in the «Профіль» hero with «Змінити нік» (scenario audit g6 F6-H1): the same server change as the first-launch
 * nick step (#94 decision 5, `POST /api/profile/nick`), typed or «Інший». The server normalises and checks it.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { changeNick, type NickResult } from '../net/profile.ts';
import { nickReplacedAt } from '../net/me.ts';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { deviceStorage } from '../app/storage.ts';
import { Banner, Button, ContextButton, Icon } from '../ui/index.ts';
import { TextInput } from '../ui/forms/index.ts';

const NICK_ERROR: Record<Exclude<NickResult, { ok: true }>['error'], MessageKey> = {
  invalid: 'onb.nick.invalid',
  denied: 'onb.nick.denied',
  locked: 'onb.nick.locked',
  rate: 'onb.nick.rate',
  failed: 'ui.hub.noConnection',
};

export interface NickEditProps {
  readonly nick: string;
  readonly onChanged: (nick: string) => void;
  /** Tests pass a fetch; the app uses the global one. */
  readonly fetchFn?: typeof fetch;
}

const SEEN_KEY = 'rl.nickReplacedSeen';

function seenReplacement(): string | null {
  try {
    return deviceStorage().getItem(SEEN_KEY);
  } catch {
    return null;
  }
}

function markReplacementSeen(at: string): void {
  try {
    deviceStorage().setItem(SEEN_KEY, at);
  } catch {
    // Private mode: the note goes for this page only.
  }
}

export function NickEdit({ nick, onChanged, fetchFn = fetch }: NickEditProps) {
  const { t, locale } = useI18n();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  /** Holds a second tap that comes before `busy` renders. */
  const inFlight = useRef(false);
  // D335: moderation replaced the nick lately: say so once the profile opens (the server keeps it 30 days), until
  // the player picks a nick of their own; that replacement is then remembered as seen on this device.
  const [replaced, setReplaced] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void nickReplacedAt(ENDPOINT, TOKENS, fetchFn).then((at) => {
      if (live) setReplaced(at !== null && seenReplacement() !== at ? at : null);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);
  const replacedNote =
    replaced !== null ? (
      <Banner tone="hint" testId="nick-replaced">
        {t('ui.profile.nickReplaced', { email: OPERATOR_EMAIL })}
      </Banner>
    ) : null;

  const submit = async (request: { reroll: true } | { nick: string }): Promise<void> => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const token = await TOKENS.get();
      const result: NickResult =
        token === null
          ? { ok: false, error: 'failed' }
          : await changeNick(ENDPOINT, token, request, locale, fetchFn);
      if (!result.ok) return setError(NICK_ERROR[result.error]);
      onChanged(result.nick);
      setTyped('');
      if (replaced !== null) {
        markReplacementSeen(replaced);
        setReplaced(null);
      }
      // A typed nick closes the form; «Інший» stays open for another roll.
      if ('nick' in request) setOpen(false);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const save = (e?: FormEvent): void => {
    e?.preventDefault();
    if (typed.trim() === '') return;
    void submit({ nick: typed });
  };

  if (!open)
    return (
      <>
        <span className="profile-nick-row">
          <span className="profile-nick" data-testid="profile-nick">
            {nick}
          </span>
          <Button
            variant="text"
            data-testid="nick-edit"
            onClick={() => {
              setOpen(true);
              setError(null);
            }}
          >
            {t('ui.profile.nickEdit')}
          </Button>
        </span>
        {replacedNote}
      </>
    );

  return (
    <form className="profile-nick-form" onSubmit={save} data-testid="nick-form">
      <span className="profile-nick" data-testid="profile-nick" aria-live="polite">
        {nick}
      </span>
      {replacedNote}
      <label className="rl-link-field">
        {/* Scenario audit r2 group 6 L4: no «Або» here, there is no choice before it. */}
        {t('ui.profile.nickNew')}{' '}
        <TextInput
          data-testid="nick-edit-input"
          value={typed}
          maxLength={32}
          autoComplete="off"
          aria-invalid={error !== null}
          aria-describedby={error !== null ? `${id}-error` : undefined}
          onChange={(e) => {
            setTyped(e.target.value);
            setError(null);
          }}
        />
      </label>
      {error !== null && (
        <Banner tone="hint" role="alert" id={`${id}-error`} testId="nick-edit-error">
          {t(error)}
        </Banner>
      )}
      <span className="profile-nick-actions">
        <ContextButton
          busy={busy}
          disabled={busy || typed.trim() === ''}
          onClick={() => save()}
          data-testid="nick-save"
        >
          {t('ui.profile.nickSave')}
        </ContextButton>
        <Button
          disabled={busy}
          onClick={() => void submit({ reroll: true })}
          data-testid="nick-reroll"
        >
          <Icon name="dice" />
          {t('onb.nick.reroll')}
        </Button>
        <Button variant="text" onClick={() => setOpen(false)} data-testid="nick-cancel">
          {t('ui.shop.cancel')}
        </Button>
      </span>
    </form>
  );
}
