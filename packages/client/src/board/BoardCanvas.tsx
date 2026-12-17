/**
 * Slot of the PixiJS board. The canvas is hidden from assistive technology: the «План» DOM layer next to it carries
 * the board for screen readers and the keyboard (ADR 0007). The grey board itself is drawn in #49.
 */
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { createBoardApp } from './pixiApp.ts';

const SIZE = 540;
/** Grey placeholder until the design tokens (#48) give the board background. */
const GREY = 0xe0e0e0;

export function BoardCanvas({ onReady }: { onReady?: (app: Application) => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let app: Application | null = null;
    let cancelled = false;
    void createBoardApp({ width: SIZE, height: SIZE, background: GREY }).then(
      (created) => {
        if (cancelled) {
          created.destroy(true);
          return;
        }
        app = created;
        host.current?.append(created.canvas);
        onReady?.(created);
      },
      (e: unknown) => console.error('board canvas failed', e),
    );
    return () => {
      cancelled = true;
      app?.destroy(true);
      app = null;
    };
  }, [onReady]);

  return <div ref={host} className="board-slot" aria-hidden="true" data-testid="board-slot" />;
}
