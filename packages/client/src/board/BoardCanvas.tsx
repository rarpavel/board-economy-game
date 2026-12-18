/**
 * Slot of the PixiJS board. The canvas is hidden from assistive technology: the «План» DOM layer next to it carries
 * the board for screen readers and the keyboard (ADR 0007). `BoardView` draws the island on it.
 */
import { useEffect, useRef } from 'react';
import type { Application } from 'pixi.js';
import { colorNumber } from '../design/tokens.ts';
import { createBoardApp } from './pixiApp.ts';

/** Canvas px; CSS scales the canvas to the slot, so the dice and marks keep their share of it (`sizes.ts`). */
const WIDTH = 600;
/** The island is about 1.6 times wider than tall: a wide screen takes it as is. */
const HEIGHT = 390;
/** A phone in portrait has the height to spare: more water around the island, which a zoomed camera uses. */
const HEIGHT_PORTRAIT = 500;
const PORTRAIT_MAX_WIDTH = 520;

/** Canvas height for a viewport `width` CSS px wide. */
export function boardHeight(width: number): number {
  return width <= PORTRAIT_MAX_WIDTH ? HEIGHT_PORTRAIT : HEIGHT;
}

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
      height: boardHeight(window.innerWidth),
      background: colorNumber('island-water'),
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
      onClick={onTap}
    />
  );
}
