/**
 * What happened to the player's things while they were away, said on the hub itself: a refunded purchase (З1040) and the
 * number of new achievements for the badge on «Профіль» (spec 116 decision 6, З1042). Asked once per visit to the hub.
 */
import { useEffect, useRef, useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import { loadAchievements } from '../net/achievements.ts';
import { loadRefunded } from '../net/appearance.ts';
import { newAchievements } from '../profile/achievementNews.ts';
import { RefundNotice } from '../shop/RefundNotice.tsx';

export interface HubNewsProps {
  /** «Скіни» is open and shows the same line. */
  readonly hidden?: boolean;
  readonly onAchievements: (n: number) => void;
  readonly fetchFn?: typeof fetch;
}

export function HubNews({ hidden = false, onAchievements, fetchFn = fetch }: HubNewsProps) {
  const [refunded, setRefunded] = useState<readonly string[]>([]);
  const tell = useRef(onAchievements);
  tell.current = onAchievements;
  useEffect(() => {
    let live = true;
    // A device with no session yet has nothing to be told: the guest appears with the first room.
    void TOKENS.get().then(async (token) => {
      if (token === null) return;
      const [back, list] = await Promise.all([
        loadRefunded(ENDPOINT, token, fetchFn),
        loadAchievements(ENDPOINT, token, fetchFn),
      ]);
      if (!live) return;
      setRefunded(back);
      if (list !== null) tell.current(newAchievements(list).length);
    });
    return () => {
      live = false;
    };
  }, [fetchFn]);
  return hidden ? null : <RefundNotice refunded={refunded} testId="hub-refunded" />;
}
