/**
 * Previews of the «Скіни» tiles (UI redesign S8, plan H10; mockup «Скіни»): a field shows a small island with its
 * water, shore, meadow and a tile per cell in its group's colour; a pawn set shows its five figures on seat-coloured
 * bases; dice show two dice of the material. Drawn as inline SVG from the same sources the board uses (the engine's
 * board, the pack's colours, the design tokens, `board/pawnShapes.ts`), so no pack has to load for the list.
 * Decorative: the tile's name and button say everything.
 */
import { createRulesetConfig, MIN_SEATS } from '@rollisle/engine';
import { defaultLimitMin } from '@rollisle/protocol';
import type { CosmeticItem } from '@rollisle/skins';
import { environment, groups } from '@rollisle/skins/packs/island/1.1.0/manifest.json';
import type { Graphics } from 'pixi.js';
import { diceLook } from '../board/looks.ts';
import { drawSetFigure } from '../board/pawnShapes.ts';
import { colorNumber } from '../design/tokens.ts';
import { SvgPen, type SvgShape } from './svgPen.ts';
import { fieldStill } from '../screens/HubStage.tsx';

type GroupId = keyof typeof groups;

/** Colours of a field preview, as CSS colours (hex or `var(--token)`). */
export interface FieldColors {
  readonly water: string;
  readonly shore: string;
  readonly ground: string;
  readonly group: (g: GroupId) => string;
}

/** A field without its own board (the ua pack, a skin this client cannot draw) has the design-token island. */
const TOKEN_FIELD: FieldColors = {
  water: 'var(--island-water)',
  shore: 'var(--island-sand)',
  ground: 'var(--island-meadow)',
  group: (g) => `var(--group-${g.toLowerCase()})`,
};

/**
 * Packs with their own board (`environment`, issue 117): their water, shore, ground and group colours, as the board
 * draws them (skin/palette.ts). The version is the one `skin/roomSkin.ts` loads (skinPreview.test.tsx).
 */
const OWN_BOARDS: Readonly<Record<string, FieldColors>> = {
  'skin.island': {
    water: environment.water,
    shore: environment.shore,
    ground: environment.ground,
    group: (g) => groups[g].color,
  },
};

export function fieldColors(skin: string): FieldColors {
  return Object.hasOwn(OWN_BOARDS, skin) ? (OWN_BOARDS[skin] ?? TOKEN_FIELD) : TOKEN_FIELD;
}

/** The engine's board (cell kinds and groups do not depend on the room's settings). */
const BOARD = createRulesetConfig(defaultLimitMin(MIN_SEATS), MIN_SEATS).board;

const W = 160;
const H = 100;
const ISLE = 88;
const SLOT = ISLE / 9;
const X0 = (W - ISLE) / 2;
const Y0 = (H - ISLE) / 2;

/** Slot (column, row) of cell `i` on a 9×9 ring: start bottom right, then along the bottom, left, top and right. */
function slotOf(i: number): readonly [number, number] {
  const side = Math.floor(i / 8);
  const k = i % 8;
  if (side === 0) return [8 - k, 8];
  if (side === 1) return [0, 8 - k];
  if (side === 2) return [k, 0];
  return [8, k];
}

function FieldPreview({ skin }: { skin: string }) {
  const c = fieldColors(skin);
  // Round-3 audit u1 M8: a field with a hub still shows its own island, the render the hub uses, not a scheme.
  const still = fieldStill(skin);
  if (still !== null)
    return (
      <svg className="skin-preview" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
        <rect width={W} height={H} fill={still.water} />
        <image href={still.src} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
      </svg>
    );
  return (
    <svg className="skin-preview" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <rect width={W} height={H} fill={c.water} />
      <rect x={X0 - 3} y={Y0 - 3} width={ISLE + 6} height={ISLE + 6} rx={14} fill={c.shore} />
      <rect
        x={X0 + SLOT + 2}
        y={Y0 + SLOT + 2}
        width={ISLE - 2 * SLOT - 4}
        height={ISLE - 2 * SLOT - 4}
        rx={8}
        fill={c.ground}
      />
      {BOARD.map((cell, i) => {
        const [col, row] = slotOf(i);
        const fill =
          cell.kind === 'property'
            ? c.group(cell.group as GroupId)
            : cell.kind === 'infra'
              ? 'var(--infra)'
              : 'var(--road)';
        return (
          <rect
            key={i}
            x={X0 + col * SLOT + 0.8}
            y={Y0 + row * SLOT + 0.8}
            width={SLOT - 1.6}
            height={SLOT - 1.6}
            rx={2}
            fill={fill}
            stroke="var(--road-edge)"
            strokeWidth={0.6}
          />
        );
      })}
    </svg>
  );
}

const FIGURES = 5;
const PAWN_SCALE = 2.7;
const PAWN_GAP = 30;

/** One figure of a set (or the base pawn) for player `n`, as on the board (boardView `drawToken`). */
function pawnShapes(set: string, n: number): SvgShape[] {
  const s = PAWN_SCALE;
  const pen = new SvgPen();
  const seat = colorNumber(`player-${n}`);
  const ink = { width: Math.max(1, 0.45 * s), color: colorNumber('ink') };
  pen
    .ellipse(0, 0, 5 * s, 2.6 * s)
    .fill({ color: seat })
    .stroke(ink);
  // The board's figures take a PixiJS Graphics; SvgPen records the part of its path API they use (skinPreview.test.tsx).
  if (!drawSetFigure(pen as unknown as Graphics, set, n, s, { fill: seat, ink }))
    pen
      .moveTo(-3.2 * s, -1 * s)
      .quadraticCurveTo(-3.6 * s, -10 * s, 0, -11 * s)
      .quadraticCurveTo(3.6 * s, -10 * s, 3.2 * s, -1 * s)
      .closePath()
      .fill({ color: seat })
      .stroke(ink)
      .circle(0, -13.5 * s, 3.2 * s)
      .fill({ color: seat })
      .stroke(ink)
      .ellipse(-1.1 * s, -14.6 * s, 1 * s, 0.7 * s)
      .fill({ color: colorNumber('focus-inner'), alpha: 0.6 });
  return pen.shapes;
}

function PawnSetPreview({ set }: { set: string }) {
  return (
    <svg className="skin-preview" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <rect width={W} height={H} fill="var(--island-sand)" />
      {Array.from({ length: FIGURES }, (_, i) => (
        <g key={i} transform={`translate(${W / 2 + (i - 2) * PAWN_GAP} ${H * 0.78})`}>
          {pawnShapes(set, i + 1).map((p, j) => (
            <path
              key={j}
              d={p.d}
              fill={p.fill}
              fillOpacity={p.fillOpacity}
              stroke={p.stroke}
              strokeWidth={p.strokeWidth}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
        </g>
      ))}
    </svg>
  );
}

/** Pips of a die face on a 3×3 grid (0–8), for 1–6. */
const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Die({
  x,
  y,
  face,
  pip,
  n,
}: {
  x: number;
  y: number;
  face: string;
  pip: string;
  n: number;
}) {
  const size = 44;
  const step = size / 4;
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width={size} height={size} rx={10} fill={face} stroke="var(--ink)" strokeWidth={1.5} />
      {(PIPS[n] ?? []).map((p) => (
        <circle
          key={p}
          cx={step * (1 + (p % 3))}
          cy={step * (1 + Math.floor(p / 3))}
          r={4}
          fill={pip}
        />
      ))}
    </g>
  );
}

function DicePreview({ material }: { material: string }) {
  const look = diceLook(material);
  const face = `var(--${look.face})`;
  const pip = `var(--${look.pip})`;
  return (
    <svg className="skin-preview" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <rect width={W} height={H} fill="var(--island-water)" />
      <Die x={W / 2 - 50} y={H / 2 - 26} face={face} pip={pip} n={5} />
      <Die x={W / 2 + 6} y={H / 2 - 18} face={face} pip={pip} n={3} />
    </svg>
  );
}

export function SkinPreview({ item }: { item: CosmeticItem }) {
  if (item.class === 'pawnSet') return <PawnSetPreview set={item.id} />;
  if (item.class === 'diceMaterial') return <DicePreview material={item.id} />;
  return <FieldPreview skin={item.id} />;
}
