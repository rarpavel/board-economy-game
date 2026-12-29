/**
 * The picture of a match's result (spec §25 З590, D850): drawn on the player's device for a messenger. The island of
 * the match's field, the player's own pawn as it stood on the board, the place, the capital, the game's address.
 * It names nobody: no nick, not even the player's own (D191 hides the nick of a 13–17 from others, and a picture goes
 * further than a friend list), no match id and no invite. `PictureFacts` is all that can get on it.
 */
import { PAWN_FRAME, type PieceName, pawnPiece, pieceFrame, SHEET } from '../board/pieceArt.ts';
import type { BoardLook } from '../board/looks.ts';
import { colors } from '../design/tokens.ts';
import { hubStill } from '../screens/HubStage.tsx';

/** 4:5: a messenger shows it whole in the chat, without a crop. */
export const PICTURE = { width: 1080, height: 1350 } as const;

export interface PictureFacts {
  readonly skin: string;
  /** The player's colour on the board (1–5, `useSeatColour`): the base and the pawn. */
  readonly player: number;
  readonly look: Pick<BoardLook, 'pawn' | 'pawnSet'> | undefined;
  /** First place: confetti over the island. */
  readonly won: boolean;
  /** Ready lines in the player's language. */
  readonly heading: string;
  readonly field: string;
  readonly tiles: readonly { readonly label: string; readonly value: string }[];
  /** The game's address as people type it, «play.rollisle.com». */
  readonly address: string;
}

const DISPLAY = "'Unbounded Variable', sans-serif";
const UI = "'Manrope Variable', sans-serif";

const color = (token: string): string => colors[token] ?? '';
/** The token inside a `var(--name)`. */
const tokenOf = (css: string): string => /^var\(--([\w-]+)\)$/.exec(css)?.[1] ?? '';

/** The largest size up to `size` at which `text` fits `width`. */
function fit(
  ctx: CanvasRenderingContext2D,
  text: string,
  font: (px: number) => string,
  size: number,
  width: number,
): void {
  ctx.font = font(size);
  const w = ctx.measureText(text).width;
  if (w > width) ctx.font = font(Math.floor((size * width) / w));
}

function box(
  ctx: CanvasRenderingContext2D,
  [x, y, w, h]: readonly [number, number, number, number],
  radius: number,
  fill: string | CanvasGradient,
): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

/** A frame of the pieces' sheet in the colour `tint`: the clay is near white, the board multiplies it the same way. */
function tinted(sheet: CanvasImageSource, name: PieceName, tint: string): HTMLCanvasElement {
  const f = pieceFrame(name);
  const out = document.createElement('canvas');
  out.width = f.width;
  out.height = f.height;
  const ctx = out.getContext('2d');
  if (ctx === null) return out;
  const draw = (): void =>
    ctx.drawImage(sheet, f.x, f.y, f.width, f.height, 0, 0, f.width, f.height);
  draw();
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, f.width, f.height);
  // The fill covered the empty part of the frame too: keep only the piece's own shape.
  ctx.globalCompositeOperation = 'destination-in';
  draw();
  return out;
}

/** x, y, turn (deg), colour: fixed places, like the results screen's own confetti. */
const CONFETTI: readonly (readonly [number, number, number, string])[] = [
  [90, 190, 20, 'honey'],
  [210, 120, -35, 'cream-hi'],
  [330, 215, 60, 'clay-hi'],
  [735, 205, -20, 'honey-hi'],
  [860, 125, 40, 'player-3'],
  [985, 215, -55, 'honey'],
  [60, 640, 35, 'clay-hi'],
  [1010, 640, -30, 'cream-hi'],
  [165, 740, -15, 'honey-hi'],
  [925, 745, 25, 'honey'],
];

export function drawPicture(
  ctx: CanvasRenderingContext2D,
  facts: PictureFacts,
  art: { readonly island: CanvasImageSource; readonly sheet: CanvasImageSource },
): void {
  const { width: W, height: H } = PICTURE;
  ctx.fillStyle = color(tokenOf(hubStill(facts.skin).water));
  ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = 'high';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // The island a little wider than the picture (the still is 1440×920 with open water around it).
  const islandW = 1130;
  ctx.drawImage(art.island, (W - islandW) / 2, 140, islandW, (islandW * 920) / 1440);

  ctx.fillStyle = color('ink-inverse');
  ctx.font = `800 64px ${DISPLAY}`;
  ctx.fillText('Rollisle', W / 2, 98);
  fit(ctx, facts.field, (px) => `700 ${px}px ${UI}`, 34, W - 160);
  ctx.fillText(facts.field, W / 2, 148);

  if (facts.won) {
    for (const [x, y, turn, token] of CONFETTI) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate((turn * Math.PI) / 180);
      box(ctx, [-11, -16, 22, 32], 5, color(token));
      ctx.restore();
    }
  }

  // The pawn stands in the middle of the island, its feet a little under the fair.
  const k = 17;
  const [px, py] = [W / 2 - PAWN_FRAME.footX * k, 610 - PAWN_FRAME.footY * k];
  const [pw, ph] = [PAWN_FRAME.width * k, PAWN_FRAME.height * k];
  const seat = color(`player-${facts.player}`);
  ctx.drawImage(tinted(art.sheet, 'pawns-base', seat), px, py, pw, ph);
  const figure = pawnPiece(facts.look?.pawnSet ?? null, facts.player);
  const pawn = facts.look?.pawn;
  ctx.drawImage(tinted(art.sheet, figure, pawn == null ? seat : color(pawn)), px, py, pw, ph);

  // The sheet: the place, the numbers, the address.
  const top = 850;
  box(ctx, [0, top, W, H], 64, color('surface-1'));
  ctx.fillStyle = color(facts.won ? 'clay' : 'ink');
  fit(ctx, facts.heading, (size) => `800 ${size}px ${DISPLAY}`, 96, W - 120);
  ctx.fillText(facts.heading, W / 2, top + 130);

  const gap = 24;
  const tileW = (W - 120 - gap * (facts.tiles.length - 1)) / Math.max(1, facts.tiles.length);
  facts.tiles.forEach(({ label, value }, i) => {
    const x = 60 + i * (tileW + gap);
    box(ctx, [x, top + 180, tileW, 150], 32, color('card'));
    ctx.fillStyle = color('ink-muted');
    fit(ctx, label, (size) => `700 ${size}px ${UI}`, 32, tileW - 32);
    ctx.fillText(label, x + tileW / 2, top + 232);
    ctx.fillStyle = color('ink');
    fit(ctx, value, (size) => `800 ${size}px ${UI}`, 56, tileW - 32);
    ctx.fillText(value, x + tileW / 2, top + 298);
  });

  const honey = ctx.createLinearGradient(0, top + 366, 0, top + 456);
  honey.addColorStop(0, color('honey-hi'));
  honey.addColorStop(1, color('honey'));
  box(ctx, [60, top + 374, W - 120, 90], 45, color('honey-lip'));
  box(ctx, [60, top + 366, W - 120, 90], 45, honey);
  ctx.fillStyle = color('ink');
  fit(ctx, facts.address, (size) => `800 ${size}px ${UI}`, 44, W - 200);
  ctx.fillText(facts.address, W / 2, top + 426);
}

async function image(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  // The island comes from the pack (З963): from another origin than the page's it would lock the canvas without this.
  img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
}

/** The picture as a PNG; throws when the art does not load or the browser cannot draw. */
export async function resultPicture(facts: PictureFacts): Promise<Blob> {
  const text = [
    'Rollisle',
    facts.heading,
    facts.field,
    facts.address,
    ...facts.tiles.flatMap((x) => [x.label, x.value]),
  ].join(' ');
  const [island, sheet] = await Promise.all([
    image(hubStill(facts.skin).src),
    image(SHEET.url),
    // A canvas does not wait for a font: without this the first picture could come out in the system one.
    ...[`800 64px ${DISPLAY}`, `800 44px ${UI}`, `700 32px ${UI}`].map((font) =>
      document.fonts.load(font, text).catch(() => []),
    ),
  ] as const);
  const canvas = document.createElement('canvas');
  canvas.width = PICTURE.width;
  canvas.height = PICTURE.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('no 2d canvas');
  drawPicture(ctx, facts, { island, sheet });
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  // WebKit keeps a canvas's memory until it is collected; an empty one holds none.
  canvas.width = 0;
  if (blob === null) throw new Error('no picture');
  return blob;
}
