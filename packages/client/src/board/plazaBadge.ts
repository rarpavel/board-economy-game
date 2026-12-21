/**
 * The badge of a lasting global event on the plaza (island plan I-M7, texts-v1 hint L13 «Глянь бейдж у центрі»): the
 * card's `badge` line from the pack («Відпустки», «Бум», «Базар») on a teal plate on the near half of the plaza, in front of the fair, while
 * `state.globalEvent` lasts. It keeps one size on screen at any zoom, like the dice. The text is the pack's; the
 * board draws it only.
 */
import { Container, Graphics, Text } from 'pixi.js';
import { colorNumber, fontFamilies } from '../design/tokens.ts';
import type { Point } from './path.ts';
import { SUM_FONT_PX } from './sizes.ts';

/** The badge's font: a step under the dice sum, in canvas px. */
export const BADGE_FONT_PX = Math.round(SUM_FONT_PX * 0.8);
const PAD_X = 12;
const PAD_Y = 4;
/** Share of the way from the plaza's centre to its near rim (down the screen) where the badge stands. */
const DOWN = 0.5;

/**
 * Where the badge stands, in world px: down from the plaza's centre towards its near rim, in front of the fair and
 * clear of the far tiles' price chips.
 */
export function badgeAnchor(centre: Point, plaza: readonly Point[]): Point {
  let reach = 0;
  for (const p of plaza) reach = Math.max(reach, p.y - centre.y);
  return { x: centre.x, y: centre.y + reach * DOWN };
}

export class PlazaBadge {
  /** In the world layer at the anchor; scaled against the camera, so its children are in canvas px. */
  readonly layer = new Container();
  private readonly back = new Graphics();
  private readonly text: Text;

  constructor() {
    this.layer.label = 'global event badge';
    this.text = new Text({
      text: '',
      style: {
        fontSize: BADGE_FONT_PX,
        fontWeight: '700',
        fill: colorNumber('ink-inverse'),
        fontFamily: fontFamilies['display'] ?? 'system-ui',
      },
    });
    this.text.anchor.set(0.5);
    this.layer.addChild(this.back, this.text);
    this.layer.visible = false;
  }

  /** Shows `label` at `at` (world px); null hides the badge. */
  show(label: string | null, at: Point): void {
    if (label === null || label === '') {
      this.layer.visible = false;
      return;
    }
    this.layer.position.set(at.x, at.y);
    if (this.text.text !== label || !this.layer.visible) {
      this.text.text = label;
      const w = this.text.width + PAD_X * 2;
      const h = BADGE_FONT_PX + PAD_Y * 2;
      this.back
        .clear()
        .roundRect(-w / 2, -h / 2, w, h, h / 2)
        .fill({ color: colorNumber('teal') })
        .stroke({ width: 2, color: colorNumber('teal-lip') });
    }
    this.layer.visible = true;
  }

  get visible(): boolean {
    return this.layer.visible;
  }

  get label(): string {
    return this.layer.visible ? this.text.text : '';
  }

  /** Per frame: one size on screen at any zoom. */
  frame(worldScale: number): void {
    this.layer.scale.set(worldScale > 0 ? 1 / worldScale : 1);
  }
}
