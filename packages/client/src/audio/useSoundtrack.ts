/**
 * Which soundtrack the page plays (spec §25 З580): the room's skin in a room, the player's own field in the hub, none
 * while the page is hidden. The engine decides whether it can be heard at all (settings, the browser's first gesture).
 */
import { useEffect, useState } from 'react';
import { audio, type AudioEngine } from './engine.ts';

export function followSoundtrack(
  doc: Document,
  skin: string,
  engine: Pick<AudioEngine, 'setSoundtrack'> = audio(),
): () => void {
  const follow = (): void => engine.setSoundtrack(doc.visibilityState === 'visible' ? skin : null);
  follow();
  doc.addEventListener('visibilitychange', follow);
  return () => doc.removeEventListener('visibilitychange', follow);
}

/**
 * A new skin is taken up once it has held this long: a room opens on the default field and takes its host's a moment
 * later, and the music must not change there and back.
 */
export const SETTLE_MS = 1500;

export function useSoundtrack(skin: string): void {
  const [settled, setSettled] = useState(skin);
  useEffect(() => {
    if (skin === settled) return;
    const timer = setTimeout(() => setSettled(skin), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [skin, settled]);
  useEffect(() => followSoundtrack(document, settled), [settled]);
  useEffect(() => () => audio().setSoundtrack(null), []);
}
