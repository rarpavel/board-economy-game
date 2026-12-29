/**
 * Settings → «Сповіщення» (issue 120 decision 8, UX v2 §4.4): three switches (Твій хід, Друзі, Тижневий підсумок)
 * and «Вимкнути все» once this browser is subscribed; otherwise «Увімкнути сповіщення». Where push cannot come it says
 * what to do instead (spec §25 З562): the install steps on iPhone outside the installed app, a browser for the app
 * shells, where the desktop one still has the «Твій хід» switch (З680). Hidden when the browser has no push at all, this browser has no guest yet, or the server has push off (no VAPID key). This is also where a minor and
 * anyone who said «Не зараз» turn push on (decisions 3, 7); a minor has no weekly switch, as that push never comes
 * to 13–17 (spec 121 decision 6).
 */
import { useCallback, useEffect, useState } from 'react';
import { analytics } from '../analytics/instance.ts';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { isNativeApp } from '../app/nativeApp.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { AccountApi } from '../net/account.ts';
import { PushApi, pushKey, type PushPrefSwitch, type PushPrefs } from '../net/push.ts';
import { appNotices } from '../push/appNotice.ts';
import { isInAppBrowser } from '../onboarding/webview.ts';
import { isStandalone, needsInstall } from '../push/ask.ts';
import {
  currentSubscription,
  disablePush,
  enablePush,
  madeWith,
  pushSupported,
} from '../push/worker.ts';
import { Button } from '../ui/index.ts';
import type { IconName } from '../ui/icon/index.ts';
import { SettingSwitch } from './SettingRow.tsx';

type View =
  | { readonly kind: 'hidden' }
  /** The app shells (ADR 0010): push comes only to a browser. `turn` = the switch of a shell that shows «Твій хід». */
  | { readonly kind: 'app'; readonly turn: boolean | null }
  /** iPhone outside the installed app (D168): the 2 steps. */
  | { readonly kind: 'install'; readonly guest: boolean }
  | { readonly kind: 'off'; readonly note: 'blocked' | 'failed' | null }
  | { readonly kind: 'on'; readonly prefs: PushPrefs };

/** Where this browser can get no push but the player can do something about it; null = nothing to say. */
function elsewhere(): 'app' | 'install' | null {
  if (isNativeApp(navigator.userAgent)) return 'app';
  // A messenger's browser has no «Add to Home Screen» of its own.
  if (isInAppBrowser(navigator.userAgent)) return null;
  return needsInstall(navigator, isStandalone()) ? 'install' : null;
}

const SWITCHES: readonly PushPrefSwitch[] = ['yourTurn', 'friends', 'weekly'];
const SWITCH_ICONS: Readonly<Record<PushPrefSwitch, IconName>> = {
  yourTurn: 'dice',
  friends: 'people',
  weekly: 'cup',
};

export function NotificationsSetting() {
  const { t } = useI18n();
  const [api, setApi] = useState<{ readonly api: PushApi; readonly key: string } | null>(null);
  const [view, setView] = useState<View>({ kind: 'hidden' });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (a: PushApi, key: string): Promise<View> => {
    if (Notification.permission === 'denied') return { kind: 'off', note: 'blocked' };
    const sub = Notification.permission === 'granted' ? await currentSubscription() : null;
    if (sub === null || !madeWith(sub, key)) return { kind: 'off', note: null };
    const prefs = await a.prefs();
    return prefs === null || !prefs.subscribed
      ? { kind: 'off', note: null }
      : { kind: 'on', prefs };
  }, []);

  useEffect(() => {
    const instead = pushSupported() ? null : elsewhere();
    if (!pushSupported() && instead === null) return;
    let live = true;
    void (async () => {
      const token = await TOKENS.get();
      const key = token === null ? null : await pushKey(ENDPOINT);
      if (token === null || key === null) return;
      const a = new PushApi(ENDPOINT, token);
      const next: View =
        instead === null
          ? await refresh(a, key)
          : instead === 'app'
            ? { kind: 'app', turn: appNotices() ? ((await a.prefs())?.yourTurn ?? null) : null }
            : {
                kind: 'install',
                guest: (await new AccountApi(ENDPOINT, TOKENS).isGuest()) === true,
              };
      if (!live) return;
      setApi({ api: a, key });
      setView(next);
    })();
    return () => {
      live = false;
    };
  }, [refresh]);

  if (api === null || view.kind === 'hidden') return null;

  const turnOn = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const result = await enablePush(api.api, api.key);
    if (result !== 'failed') analytics().track('push_permission', { result });
    const next = result === 'granted' ? await refresh(api.api, api.key) : null;
    setView(
      next ?? {
        kind: 'off',
        note: result === 'denied' ? 'blocked' : result === 'failed' ? 'failed' : null,
      },
    );
    setBusy(false);
  };

  const turnOff = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const ok = await disablePush(api.api);
    if (ok) setView({ kind: 'off', note: null });
    setBusy(false);
  };

  const flip = async (name: PushPrefSwitch, on: boolean): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const prefs = await api.api.setPref(name, on);
    if (prefs !== null)
      setView(view.kind === 'app' ? { kind: 'app', turn: prefs.yourTurn } : { kind: 'on', prefs });
    setBusy(false);
  };

  return (
    <fieldset className="rl-set-sec" data-testid="push-settings">
      <legend className="rl-set-sec-title">{t('ui.settings.push')}</legend>
      <div className="rl-set-card">
        {view.kind === 'on' ? (
          <>
            {SWITCHES.filter((name) => name !== 'weekly' || !view.prefs.minor).map((name) => (
              <SettingSwitch
                key={name}
                icon={SWITCH_ICONS[name]}
                label={t(`ui.settings.push.${name}`)}
                inputTestId={`push-${name}`}
                checked={view.prefs[name]}
                disabled={busy}
                onChange={(on) => void flip(name, on)}
              />
            ))}
            <div className="rl-set-row rl-set-row--action">
              <Button variant="text" disabled={busy} onClick={() => void turnOff()}>
                {t('ui.settings.push.off')}
              </Button>
            </div>
          </>
        ) : view.kind === 'app' ? (
          <>
            {view.turn !== null && (
              <SettingSwitch
                icon={SWITCH_ICONS.yourTurn}
                label={t('ui.settings.push.yourTurn')}
                inputTestId="push-yourTurn"
                checked={view.turn}
                disabled={busy}
                onChange={(on) => void flip('yourTurn', on)}
              />
            )}
            <p className="rl-set-row rl-set-note" data-testid="push-app">
              {t(appNotices() ? 'ui.settings.push.appTurn' : 'ui.settings.push.app')}
            </p>
          </>
        ) : view.kind === 'install' ? (
          <div className="rl-set-note" data-testid="push-install">
            <p className="rl-set-row">
              {t(view.guest ? 'ui.push.ask.installGuest' : 'ui.push.ask.install')}
            </p>
            <div className="rl-set-row">
              <ol className="push-steps">
                <li>{t('ui.push.ask.step1')}</li>
                <li>{t('ui.push.ask.step2')}</li>
              </ol>
            </div>
          </div>
        ) : view.note === 'blocked' ? (
          <p className="rl-set-row rl-set-note" data-testid="push-blocked">
            {t('ui.settings.push.blocked')}
          </p>
        ) : (
          <div className="rl-set-row rl-set-row--action">
            <Button disabled={busy} onClick={() => void turnOn()} data-testid="push-enable">
              {t('ui.settings.push.enable')}
            </Button>
            {view.note === 'failed' && <p role="status">{t('ui.settings.push.failed')}</p>}
          </div>
        )}
      </div>
    </fieldset>
  );
}
