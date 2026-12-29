/** Spec §25 З930: «Дивитися» in a friend's row: the live board loads on the tap and stays while the list changes. */
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { retryImport } from '../app/retryImport.ts';
import type { WatchScreenProps } from './WatchScreen.tsx';

export interface WatchFriend {
  readonly open: (matchId: string) => void;
  readonly busy: boolean;
  readonly screen: ReactNode;
}

export function useWatchFriend(onFailed: () => void): WatchFriend {
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<{
    readonly matchId: string;
    readonly Screen: ComponentType<WatchScreenProps>;
  } | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const open = async (matchId: string): Promise<void> => {
    if (busy) return;
    setBusy(true);
    const code = await retryImport(() => import('./WatchScreen.tsx')).catch(() => null);
    if (!live.current) return;
    setBusy(false);
    if (code === null) onFailed();
    else setShown({ matchId, Screen: code.WatchScreen });
  };
  return {
    open: (matchId) => void open(matchId),
    busy,
    screen:
      shown === null ? null : (
        <shown.Screen matchId={shown.matchId} onClose={() => setShown(null)} />
      ),
  };
}
