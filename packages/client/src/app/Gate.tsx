/**
 * Before the app (#94): «Гра для 13+» while the age mark holds, the first-launch steps on a new device, then the app
 * (hub, or the room of an invite link: App reads `/r/CODE` or `?room=` only once it mounts, so the invitee onboards first, D129).
 */
import { useState } from 'react';
import { AgeBlocked, Onboarding } from '../onboarding/Onboarding.tsx';
import { blockedUntil } from '../onboarding/age.ts';
import { markOnboarded, needsOnboarding } from '../onboarding/state.ts';
import { markReminded, shouldRemind } from '../onboarding/remind.ts';
import { markForkPending } from '../onboarding/Fork.tsx';
import { Remind } from '../onboarding/Remind.tsx';
import { App } from './App.tsx';
import { callFromUrl, inviteFromUrl } from '../net/invite.ts';
import { deviceStorage } from './storage.ts';

type Phase =
  | { readonly kind: 'blocked'; readonly until: number }
  | { readonly kind: 'onboarding' }
  | { readonly kind: 'remind' }
  | { readonly kind: 'app' };

/** A room invite (`/r/`, `?room=`) or a «Покликати друга» link (`/c/`): both lead past the hub (D129). */
function anyInvite(): boolean {
  return (
    inviteFromUrl(location.pathname, location.search) !== null ||
    callFromUrl(location.pathname) !== null
  );
}

function firstPhase(): Phase {
  const until = blockedUntil(deviceStorage(), Date.now());
  if (until !== null) return { kind: 'blocked', until };
  if (needsOnboarding(deviceStorage())) return { kind: 'onboarding' };
  // An invite link goes straight to its room (D129): the reminder waits for a plain launch.
  if (!anyInvite() && shouldRemind(deviceStorage(), Date.now())) {
    return { kind: 'remind' };
  }
  return { kind: 'app' };
}

export function Gate() {
  const [phase, setPhase] = useState<Phase>(firstPhase);
  if (phase.kind === 'blocked') return <AgeBlocked until={phase.until} />;
  if (phase.kind === 'onboarding') {
    return (
      <Onboarding
        onDone={() => {
          markOnboarded(deviceStorage());
          // D129: an invite link goes to its room; the solo fork waits on the hub for the others (#95).
          if (!anyInvite()) {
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
  return <App />;
}
