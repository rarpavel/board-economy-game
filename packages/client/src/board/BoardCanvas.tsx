/**
 * Slot of the PixiJS board. The canvas is hidden from assistive technology: the «План» DOM layer next to it carries
 * the board for screen readers and the keyboard (ADR 0007). The grey board itself is drawn in #49.
 */
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { colorNumber } from '../design/tokens.ts';
import { createBoardApp } from './pixiApp.ts';

/** The isometric path is about 1.6 times wider than tall. */
const WIDTH = 600;
const HEIGHT = 390;

export interface BoardCanvasProps {
  readonly onReady?: (app: Application) => void;
  /** A tap on the board itself (not on a control): skips the playing motion (#88). */
  readonly onTap?: () => void;
}

export function BoardCanvas({ onReady, onTap }: BoardCanvasProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let app: Application | null = null;
    let cancelled = false;
    void createBoardApp({
      width: WIDTH,
      height: HEIGHT,
      background: colorNumber('surface-2'),
    }).then(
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

  return (
    <div
      ref={host}
      className="board-slot"
      aria-hidden="true"
      data-testid="board-slot"
      onPointerDown={onTap}
    />
  );
}
