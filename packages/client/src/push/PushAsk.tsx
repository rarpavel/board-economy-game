/**
 * «Сказати, коли друг кличе грати?» on the results (issue 120 decision 3, UX v2 §4.1): our own card first, the
 * browser's prompt only after «Так». Shown once per device (`markAsked` when it appears), only after a match with a
 * friend and when the server has push on; for iPhone Safari outside the installed app it shows the 2 install steps.
 * Retention audit r3 M4 (spec §25 З268): the Home Screen app keeps its own storage, apart from Safari's, so a guest
 * there may start as a new player; a guest reads «link a sign-in first» before the steps.
 */
import { useEffect, useState } from 'react';
import { analytics } from '../analytics/instance.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { deviceStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { PushApi, pushKey } from '../net/push.ts';
import { Button, ContextButton } from '../ui/index.ts';
import { DecisionCard } from '../ui/hud/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { askKind, isStandalone, markAsked, needsInstall } from './ask.ts';
import { enablePush, pushSupported } from './worker.ts';

type View =
  | { readonly kind: 'ask'; readonly api: PushApi; readonly key: string }
  | { readonly kind: 'install'; readonly guest: boolean }
  | { readonly kind: 'line'; readonly text: 'ui.push.ask.done' | 'ui.settings.push.failed' }
  | null;

export interface PushAskProps {
  readonly withFriend: boolean;
  /** Whether the session is a guest's (null = not known); the server's by default (tests pass a stub). */
  readonly isGuest?: () => Promise<boolean | null>;
}

const serverGuest = (): Promise<boolean | null> => new AccountApi(ENDPOINT, TOKENS).isGuest();

export function PushAsk({ withFriend, isGuest = serverGuest }: PushAskProps) {
  const { t } = useI18n();
  const [view, setView] = useState<View>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!withFriend) return;
    let live = true;
    void (async () => {
      const install = needsInstall(navigator, isStandalone());
      const supported = pushSupported();
      if (!install && !supported) return;
      const token = await TOKENS.get();
      const key = token === null ? null : await pushKey(ENDPOINT);
      if (token === null || key === null || !live) return;
      const api = new PushApi(ENDPOINT, token);
      const prefs = await api.prefs();
      if (!live) return;
      const storage = deviceStorage();
      const kind = askKind({
        storage,
        now: new Date(),
        supported,
        install,
        permission: 'Notification' in window ? Notification.permission : null,
        withFriend,
        // The server's answer decides; without one, this device's age step.
        serverMinor: prefs === null ? null : prefs.minor,
      });
      if (kind === null) return;
      const guest = kind === 'install' && (await isGuest()) === true;
      if (!live) return;
      markAsked(storage);
      setView(kind === 'ask' ? { kind, api, key } : { kind, guest });
    })();
    return () => {
      live = false;
    };
  }, [withFriend, isGuest]);

  if (view === null) return null;

  if (view.kind === 'line')
    return (
      <p role="status" data-testid="push-ask-line">
        {t(view.text)}
      </p>
    );

  if (view.kind === 'install')
    return (
      <DecisionCard
        testId="push-ask"
        tone="honey"
        icon={<Icon name="people" />}
        label={t('ui.push.ask.title')}
        title={t('ui.push.ask.title')}
      >
        <p className="meta" data-testid="push-ask-install">
          {t(view.guest ? 'ui.push.ask.installGuest' : 'ui.push.ask.install')}
        </p>
        <ol className="push-steps">
          <li>{t('ui.push.ask.step1')}</li>
          <li>{t('ui.push.ask.step2')}</li>
        </ol>
        <div className="card-actions">
          <ContextButton onClick={() => setView(null)}>{t('ui.push.ask.ok')}</ContextButton>
        </div>
      </DecisionCard>
    );

  const yes = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const result = await enablePush(view.api, view.key);
    if (result !== 'failed') analytics().track('push_permission', { result });
    setBusy(false);
    if (result === 'granted') setView({ kind: 'line', text: 'ui.push.ask.done' });
    else if (result === 'failed') setView({ kind: 'line', text: 'ui.settings.push.failed' });
    else setView(null);
  };

  return (
    <DecisionCard
      testId="push-ask"
      tone="honey"
      icon={<Icon name="people" />}
      label={t('ui.push.ask.title')}
      title={t('ui.push.ask.title')}
    >
      <div className="card-actions">
        <ContextButton
          busy={busy}
          disabled={busy}
          onClick={() => void yes()}
          data-testid="push-ask-yes"
        >
          {t('ui.push.ask.yes')}
        </ContextButton>
        <Button disabled={busy} onClick={() => setView(null)}>
          {t('ui.push.ask.later')}
        </Button>
      </div>
    </DecisionCard>
  );
}
