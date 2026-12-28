/**
 * Before the app (#94): the age refusal screen (D320) while the age mark holds, the first-launch steps on a new device, then the app
 * (hub, or the room of an invite link: App reads `/r/CODE` or `?room=` only once it mounts, so the invitee onboards first, D129).
 */
import { useEffect, useState } from 'react';
import { analytics } from '../analytics/instance.ts';
import { flushTaps, setScreen, startTaps } from '../analytics/taps.ts';
import { AgeBlocked, Onboarding } from '../onboarding/Onboarding.tsx';
import { blockedUntil } from '../onboarding/age.ts';
import { markOnboarded, needsOnboarding } from '../onboarding/state.ts';
import { legalAccepted } from '../legal/seen.ts';
import { markReminded, shouldRemind } from '../onboarding/remind.ts';
import { forkSeen, markForkPending } from '../onboarding/Fork.tsx';
import { Remind } from '../onboarding/Remind.tsx';
import { App } from './App.tsx';
import { callFromLocation, callLinkGone, inviteFromUrl } from '../net/invite.ts';
import { ENDPOINT } from './endpoint.ts';
import { deviceStorage } from './storage.ts';
import { startWarmUp } from './warmUp.ts';
import { isInAppBrowser } from '../onboarding/webview.ts';

type Phase =
  | { readonly kind: 'blocked'; readonly until: number }
  | { readonly kind: 'onboarding' }
  | { readonly kind: 'remind' }
  | { readonly kind: 'app' };

/** A room invite (`/r/`, `?room=`) or a «Покликати друга» link (`/c/`): both lead past the hub (D129). */
function anyInvite(): boolean {
  return (
    inviteFromUrl(location.pathname, location.search) !== null ||
    callFromLocation(location.pathname, location.search) !== null
  );
}

/**
 * Scenario audit r1 group 4 M2: a used or closed `/c/` link says so during the onboarding, not after it. Asked once
 * the age step has passed (nothing reaches the server before it, issue 100); a gone link is dropped from the address,
 * so the hub opens after the onboarding as on a plain launch.
 */
async function checkCallLink(): Promise<boolean> {
  const id = callFromLocation(location.pathname, location.search);
  if (id === null || !(await callLinkGone(ENDPOINT, id))) return false;
  history.replaceState(null, '', '/');
  callGoneAtOnboarding = true;
  return true;
}
/** Scenario audit r2 group 4 L-1: the hub after the onboarding says again that the invite is gone. */
let callGoneAtOnboarding = false;

function phaseAtLaunch(): Phase {
  const until = blockedUntil(deviceStorage(), Date.now());
  if (until !== null) return { kind: 'blocked', until };
  if (needsOnboarding(deviceStorage())) {
    // issue 100: a new person may be starting here; events wait on the device until the age step and consent.
    analytics().beginOnboarding();
    return { kind: 'onboarding' };
  }
  // An invite link goes straight to its room (D129): the reminder waits for a plain launch.
  if (!anyInvite() && shouldRemind(deviceStorage(), Date.now())) {
    return { kind: 'remind' };
  }
  return { kind: 'app' };
}

/** issue 100, texts-v1 §10: `app_open` on launch and on a return after ≥30 min; never while the age mark holds. */
function appOpen(): void {
  if (blockedUntil(deviceStorage(), Date.now()) !== null) return;
  analytics().appOpen(anyInvite() ? 'invite' : 'direct');
}

/** The launch's `app_open` goes before the first screen's own events (children's effects run first). */
function firstPhase(): Phase {
  const phase = phaseAtLaunch();
  appOpen();
  inviteOpened(phase);
  return phase;
}

let inviteCounted = false;

/** issue 100, D186: the invitee's side of the invite funnel, once per page (StrictMode builds the state twice). */
function inviteOpened(phase: Phase): void {
  const id = inviteFromUrl(location.pathname, location.search)?.inviteId ?? null;
  if (id === null || phase.kind === 'blocked' || inviteCounted) return;
  inviteCounted = true;
  analytics().track('invite_opened', {
    invite_id: id,
    in_app_browser: isInAppBrowser(navigator.userAgent),
    new_user: phase.kind === 'onboarding',
  });
}

function useReturns(): void {
  useEffect(() => {
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') {
        flushTaps();
        analytics().hidden();
      } else appOpen();
    };
    startTaps();
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
}

export function Gate() {
  const [phase, setPhase] = useState<Phase>(firstPhase);
  useReturns();
  useEffect(() => {
    // The server's answer (another device, or the account signed in here) once the app opens.
    if (phase.kind === 'app') void analytics().sync();
    if (phase.kind === 'onboarding') setScreen('onboarding');
    // З600: a player who may play: the first match's files come while they are still on this screen.
    if (phase.kind !== 'blocked') startWarmUp();
  }, [phase.kind]);
  if (phase.kind === 'blocked') return <AgeBlocked />;
  if (phase.kind === 'onboarding') {
    return (
      <Onboarding
        {...(callFromLocation(location.pathname, location.search) === null
          ? {}
          : { checkInvite: checkCallLink })}
        onDone={(returning) => {
          markOnboarded(deviceStorage());
          legalAccepted(deviceStorage(), Date.now());
          // Scenario audit r3 group 3 L-6: a player who brought an account from another device answered the fork there.
          if (returning === true) forkSeen(deviceStorage());
          // D129: an invite link goes to its room; the solo fork waits on the hub for the others (#95).
          else if (!anyInvite()) {
            markForkPending(deviceStorage());
          }
          setPhase({ kind: 'app' });
        }}
      />
    );
  }
  if (phase.kind === 'remind') {
    return (
      <Remind
        onDone={() => {
          markReminded(deviceStorage(), Date.now());
          setPhase({ kind: 'app' });
        }}
      />
    );
  }
  return <App startNotice={callGoneAtOnboarding ? 'inviteGone' : null} />;
}
