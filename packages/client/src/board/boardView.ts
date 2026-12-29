/**
 * PixiJS board: the island diorama of design artboard B01 (water, cliff, sand, a tile per cell in its group's colour,
 * cell icons, the fair plaza), with owner flags, level marks, mortgage hatching and pawn figurines over it, all colors
 * from design tokens or the skin pack. Buildings come from the pack (`diorama.ts`). Marks follow the server state at
 * once; pawns follow the event queue (#50), which never holds the server back (Z23). Pawn hops are motion timelines
 * (#88); the ticker that steps them belongs to the motion queue, which runs it only while something plays.
 */
import {
  Container,
  Graphics,
  Sprite,
  type Application,
  type ICanvas,
  WebGLRenderer,
  type Texture,
  TexturePool,
  type TextureSource,
} from 'pixi.js';
import type { SkinManifest } from '@rollisle/skins';
import { Camera, type SafeArea, type Size } from '../motion/camera.ts';
import { clearDice, hideDice, rollDice } from '../motion/dice.ts';
import {
  dropMotionOf,
  fadeIn,
  hopAlong,
  stopMotionOf,
  visibleHops,
  type Playing,
} from '../motion/hop.ts';
import { leapLift, leapTo } from '../motion/leap.ts';
import {
  ARRIVAL_OUTLINE_MS,
  CROWN_RING_MS,
  CROWN_RINGS,
  CROWN_STAGGER_MS,
  DROP_LIFT,
  DROP_MS,
  DROP_STAGGER_MS,
  ECONOMY_FPS,
  FADE_MS,
  FINALE_RING_MS,
  FINALE_RINGS,
  FINALE_STAGGER_MS,
  FLAG_LOWER_MS,
  FLAG_RAISE_MS,
  FLAG_WAIT_MS,
  GROUP_WAVE_STAGGER_MS,
  HOP_LIFT,
  HOP_LIFT_MAX_GAIN,
  HOP_LIFT_MIN_CSS,
  COIN_MIN_CSS,
  COIN_OVERLAP_MS,
  LAND_DUST,
  GROW_OVERSHOOT,
  BUILD_GROW_END,
  MIN_HOP_MS,
  MORTGAGE_FLASH_MS,
  PURCHASE_FLASH_MS,
  TILE_FLASH_MS,
  WAVE_RING_MS,
  WAVE_RINGS,
  WAVE_STAGGER_MS,
  ZOOM,
  type MotionMode,
} from '../motion/timing.ts';
import { colorNumber } from '../design/tokens.ts';
import { hexNumber, skinGroups } from '../skin/palette.ts';
import {
  clayEdge,
  cornerPlaque,
  CORNER_SIGN,
  cssHex,
  drawPlaque,
  drawCliff,
  drawDeep,
  drawSky,
  drawEdgeVignette,
  drawWater,
  LAND_SATURATION,
  mix,
  saturate,
  shade,
  waterTones,
} from './atmosphere.ts';
import { buildingAsset, DioramaLayer } from './diorama.ts';
import { backOut, BoardEffects, COIN_R, coinCount } from './effects.ts';
import { flagShape } from './flags.ts';
import { boardModel, type CellView, type Config, type State } from './model.ts';
import { cellIcon, iconSvg } from './icons.ts';
import {
  FOCUS_NAMES_BELOW_STEP,
  LabelLayer,
  type LabelChip,
  type LabelMode,
  type Placed,
} from './labels.ts';
import {
  buildingMipmapFilter,
  FrameWatch,
  onPowerStep,
  powerStep,
  reportPowerWindow,
  type PowerStep,
} from './autoPower.ts';
import { LifeClock, LifeLayer } from './life.ts';
import { hasSkinLife, loadSkinLife } from './skinLife/index.ts';
import { Rare, type SkinLife, type SkinLifeFactory } from './skinLife/kit.ts';
import { cellAt, islandGeometry, TILE_LIFT, tileCoreAt, type IslandGeometry } from './island.ts';
import { DEFAULT_GESTURES } from './gestures.ts';
import { forwardPath, type Point } from './path.ts';
import { drawOwnership, heldRuns } from './ownership.ts';
import {
  drawFlashes,
  drawHighlights,
  drawPlusPips,
  groupSiblings,
  type Highlights,
} from './highlights.ts';
import { buildingSpot, flagSpot, levelPips, pipEdge, tokenSize, tokenSpot } from './spots.ts';
import { bandColors, drawBandSigns, drawTiles, tileShapes, type TileShape } from './tiles.ts';
import { BASE_DICE, type BoardLook } from './looks.ts';
import { drawSetFigure } from './pawnShapes.ts';
import {
  CELL_PIECE,
  cellPiece,
  CORNER_ANCHOR,
  CORNER_PLAQUE_SHARE,
  cornerPiece,
  packSign,
  FAIR,
  pawnPiece,
  pieceGain,
} from './pieceArt.ts';
import { drawPawnPiece, type Pieces } from './pieces.ts';
import { diceAnchor, IslandDice } from './islandDice.ts';
import { DIE_PX, MAX_DIE_CSS_PX, MIN_DIE_CSS_PX, MIN_SUM_CSS_PX, SUM_FONT_PX } from './sizes.ts';
import { badgeAnchor, badgeGain, PlazaBadge } from './plazaBadge.ts';
import { groundCacheResolution } from './pixiApp.ts';

/**
 * Flag size in board px per flag unit. 2.2 (island audit H3) made a flag as big as the building it stood on; the
 * owner also reads from the cant and the outlines now, so the flag is a mark again (round-2 audit, island-1 H4).
 */
const FLAG_SCALE = 1.45;
/** Flag pole height in flag units (× FLAG_SCALE board px). */
const FLAG_POLE = 11;

/** A flag pole from its top (`x`, `y`) down, with a light halo. */
function drawPole(g: Graphics, x: number, y: number): void {
  const bottom = y + FLAG_POLE * FLAG_SCALE;
  g.clear()
    .moveTo(x, y)
    .lineTo(x, bottom)
    .stroke({ width: 4, color: colorNumber('focus-inner') })
    .moveTo(x, y)
    .lineTo(x, bottom)
    .stroke({ width: 1.6, color: colorNumber('ink') });
}

/** The flag cloth of colour number `colour` (its shape and colour), hanging from its origin at the pole top. */
function drawCloth(g: Graphics, colour: number): void {
  const s = FLAG_SCALE;
  const shape = flagShape(colour).flatMap((q) => [(q.x - 1) * s, q.y * s]);
  g.clear()
    .poly(shape, true)
    .fill({ color: colorNumber(`player-${colour}`) })
    .stroke({ width: 1.4, color: colorNumber('ink') });
}
/** How much the names and chips fade while the dice are out (0 none, 1 gone). */
const NAMES_UNDER_DICE = 0.75;
/** Pawn size in world units of the design generator (`board.py`: figurine × 1.5). */
const PAWN = 1.5;
/** Width of a clay corner sign's plaque, in board units. */
const CORNER_PIECE = 21;
/** Canvas px left around the island (cliff included): little on a phone, room for the names on a wide canvas. */
const MARGIN = 12;
const MARGIN_WIDE = 34;
/** A portrait canvas is at least this tall for its width (`BoardCanvas`). */
const PORTRAIT_ASPECT = 0.75;
/**
 * Cell names show once a cell step is at least this many CSS px on the page (round 2 plan H13: the camera's zoom and
 * the canvas's scale both count; the canvas scale alone called a sideways phone's 25 px cells big and flooded the
 * island with names). Between a sideways tablet's overview (38 px, numbers alone) and a 1280 desktop's (42 px, names).
 */
const NAMES_FROM_STEP = 40;
/**
 * Re-audit r2 u4 H4: a die is at most this many cell steps of the overview on the page (the step between cells 0 and
 * 1). Above 1.5 so that desktops and upright phones, at 1.55–1.65 steps per die, keep their dice.
 */
const DICE_PER_STEP = 1.6;
/** The finale's rings: radius in world px, and the radius on the page (CSS px) from which one of them is left out. */
const FINALE_RING_R = 14;
const FINALE_RING_MAX_CSS = 68;
/**
 * Island plan I-G3 (D169 changed): a picked cell smaller than this on screen brings the camera in until it is this big,
 * as far as MAX_MANUAL_ZOOM goes: 44 pt under a finger, less under a mouse, which a desktop's overview stays above.
 */
const TAP_TARGET = 44;
const CLICK_TARGET = 30;
/**
 * The closest the zoom buttons, the wheel and a pick go (issue 103 decision 4). Re-audit r2 i2 M3: ×2.4, not ×2, so a
 * cell on the island's sides (the shortest steps) comes near a finger's 44 px when picked on a phone.
 */
export const MAX_MANUAL_ZOOM = 2.4;

/** Re-audit r4 i4 M1: the coarsest mip level a building samples (1 = ×2 smaller than painted). */
export const BUILDING_MAX_LOD = 1;
/** Resolution of the cached island over the canvas's own (the camera zooms in about twice). */
const GROUND_SHARPNESS = 1.5;
/** Quiet time after the last resize before the texture pool is freed (re-audit r2 i4 M1). */
const POOL_CLEAR_MS = 2000;
/** A pawn's base is this wide, in units of its own scale (`drawToken`): the measure for pawns that share a cell. */
const PAWN_WIDTH = 10;
/**
 * Island plan I-G3: the zoom a picked cell that is `size` CSS px on screen at the zoom shown now (`shown`) needs to be
 * `target` px, never below where the camera already heads (`aim`) and at most MAX_MANUAL_ZOOM; null when it is big
 * enough already (or has no size).
 */
export function pickZoom(size: number, shown: number, aim: number, target: number): number | null {
  if (!(size > 0) || size >= target) return null;
  // Screen size scales with the zoom.
  return Math.min(MAX_MANUAL_ZOOM, Math.max(aim, (shown * target) / size));
}

/**
 * Re-audit r2 i2 M3: a cell's own step to its nearer neighbour along the road, in board px. The isometric view makes
 * the island's sides shorter than `cellLength` (the step from cell 0 to 1), so a pick sized by that left them small.
 */
export function cellStep(cells: readonly { x: number; y: number }[], cell: number): number {
  const n = cells.length;
  const c = cells[cell];
  const prev = cells[(cell + n - 1) % n];
  const next = cells[(cell + 1) % n];
  if (c === undefined || prev === undefined || next === undefined) return 0;
  return Math.min(Math.hypot(c.x - prev.x, c.y - prev.y), Math.hypot(c.x - next.x, c.y - next.y));
}

/** Tap feedback (island audit M6): the picked tile and its building hop this high, in screen px, and back. */
export const TAP_BOUNCE_PX = 3;
export const TAP_BOUNCE_MS = 180;

/** Lift of the tap bounce at `elapsedMs`, in screen px (negative = up): one half sine, 0 at both ends and after. */
export function tapBounceLift(elapsedMs: number): number {
  if (!(elapsedMs > 0) || elapsedMs >= TAP_BOUNCE_MS) return 0;
  return -TAP_BOUNCE_PX * Math.sin((Math.PI * elapsedMs) / TAP_BOUNCE_MS);
}

/** Colours of the island; a pack with its own board (`environment`) replaces water, sand and plaza. */
interface Palette {
  readonly deep: number;
  readonly sand: number;
  readonly cliff: number;
  readonly plaza: number;
  readonly meadow: number;
}

/** The island of a canvas, as `BoardView` lays it out. */
export function boardIsland(width: number, height: number): IslandGeometry {
  return islandGeometry(width, height, height / width >= PORTRAIT_ASPECT ? MARGIN : MARGIN_WIDE);
}

/** Room past the outermost name anchor for its chip (labels.ts draws chips about this far from the anchor). */
const LABEL_ROOM = 28;

/**
 * Size of the drawn island (shore, cliff and names), centred in the `width` × `height` canvas: what the camera's
 * overview fits into the safe area (redesign M1), so a tall phone canvas's extra water is not counted.
 */
export function islandContent(geo: IslandGeometry, width: number, height: number): Size {
  let dx = 0;
  let dy = 0;
  for (const p of [...geo.shore, ...geo.cliff]) {
    dx = Math.max(dx, Math.abs(p.x - width / 2));
    dy = Math.max(dy, Math.abs(p.y - height / 2));
  }
  for (const p of geo.labels) {
    dx = Math.max(dx, Math.abs(p.x - width / 2) + LABEL_ROOM);
    dy = Math.max(dy, Math.abs(p.y - height / 2) + LABEL_ROOM);
  }
  return { width: Math.min(width, 2 * dx), height: Math.min(height, 2 * dy) };
}

function flat(points: readonly Point[]): number[] {
  return points.flatMap((p) => [p.x, p.y]);
}

/** What may lie over the board: the page gone `inert` under a modal or the results, or the match sheet (H19). */
/** A coin grows at most this much to stay COIN_MIN_CSS wide on a small screen (re-audit r2 island 3 M2). */
const COIN_MAX_GAIN = 2.5;

export type BoardCover = 'page' | 'sheet';

export class BoardView {
  private readonly app: Application;
  /** Kept apart from the app: destroy() may run after the app is gone. */
  private readonly canvas: ICanvas;
  private readonly config: Config;
  private geo: IslandGeometry;
  /** Painted tiles (tiles.ts): selection, mortgage and owner marks follow them; the hit test keeps `geo`. */
  private shapes: readonly TileShape[] = [];
  /** Owner flags, over the buildings (island audit H3): a building never hides whose it is. */
  private readonly flags = new Graphics();
  /** Level pips and mortgage locks, over the tokens: a pawn standing on its cell never hides them. */
  private readonly badges = new Graphics();
  /** The viewer's player number (null for a spectator): their tiles get a honey outline. */
  private viewer: number | null = null;
  private readonly marks = new Graphics();
  /** The skin's water, ground, shore, centre and ornaments under everything (issue 117, Z19); empty without them. */
  private readonly env = new Container();
  /** Island and tiles; redrawn in the skin's colours when a pack with its own board attaches (issue 117). */
  private readonly base = new Graphics();
  /** The clay fair on the base board's plaza (`drawPlaza`); empty on a board with its own centre piece. */
  private readonly fair = new Container();
  /** Cell icons over the tiles; a cell with a building of the pack has none. */
  private readonly icons = new Container();
  /** `base` and `icons`, cached as one texture. */
  private readonly ground = new Container();
  private skin: SkinManifest | null = null;
  /** The clay pictures of pawns, dice, corners and the fair; null until they load (the vector shapes stand in). */
  private pieces: Pieces | null = null;
  /** The loaded pack's textures, kept to lay the pack out again after a resize. */
  private skinTexture: ((id: string) => Texture | undefined) | null = null;
  /** What the board last showed, kept to draw it again at a new size (`resize`). */
  private state: State | null = null;
  /** Cell each token stands on or hops to. */
  private readonly cellOf = new Map<number, number>();
  /** Open water at the canvas edge (CSS hex), and who shows it around the canvas. */
  private water = '';
  private waterListener: ((css: string) => void) | null = null;
  /** Cell names next to their tiles (I-L1); shown when the cells are big enough to tell apart. */
  private readonly nameLayer: LabelLayer;
  private cellNames: readonly string[] = [];
  private groupNames: readonly string[] = [];
  private chips: readonly (LabelChip | null)[] = [];
  /** The selected cell: its tile in a double outline (graphite and white, like focus). */
  private readonly selection = new Graphics();
  /** Island plan I-A1: the veil over tiles an action cannot take and the outlines of those it can. */
  private readonly highlightLayer = new Graphics();
  /** «+1»: the next pip of each cell picked for a level, over the tokens like the level pips. */
  private readonly plusPips = new Graphics();
  private highlights: Highlights | null = null;
  /**
   * Island plan I-A2: event marks until the next turn starts: where each token landed (D28: in others' turns the board
   * marks, the camera stays) and the cell a rent was just paid for. Still marks: no frames, never busy.
   */
  private readonly flashLayer = new Graphics();
  private readonly flashes = new Map<number, { color: number; player: number | null }>();
  /** Set by `destroy`: calls from React cleanups after that change nothing. */
  private gone = false;
  /** Frees the texture pool once the board's size settles (`resize`). */
  /** When the board last changed size; null once the texture pool was freed after it (re-audit r2 i4 M1). */
  private resizedAt: number | null = null;
  private selected: number | null = null;
  /** CSS px per canvas px: the page scales the canvas to its slot. */
  private display = 1;
  /** How much bigger pawns, signs and cell pictures are drawn for the board's size on the page (`pieceGain`). */
  private gain = 1;
  /** Where the camera went for the picked cell (I-G3); null once the player or a turn moved it elsewhere. */
  private focusLook: { cell: number; x: number; y: number; zoom: number } | null = null;
  /** A finger's pick waits out the double-tap window before the camera goes (I-G3): ms left, or null. */
  private focusWait: number | null = null;
  /** The look the camera left for the picked cell, which a double tap right after the pick goes back to. */
  private focusFrom: { x: number; y: number; zoom: number } | null = null;
  private readonly tokens = new Map<number, Graphics>();
  /** Page controls over the board, in canvas px (`setLabelBlockers`). */
  private labelBlockers: readonly Placed[] = [];
  /** Issue 112: what each player (1–5) wears on the board; absent = the base look. */
  private looks: ReadonlyMap<number, BoardLook> = new Map();
  /** Backlog C01 (З570): the colour and flag number of each player; absent = the player's own number. */
  private colours: ReadonlyMap<number, number> = new Map();
  private readonly tokenLayer = new Container({ sortableChildren: true });
  /**
   * Island plan I-M2: under every token its ground (a soft shadow that stays down while the token hops, and the ring in
   * its player's colour under the token whose turn it is), under all the tokens.
   */
  private readonly groundLayer = new Container({ label: 'token-grounds' });
  private readonly grounds = new Map<number, Graphics>();
  /** Board space: everything the camera moves and zooms (D4 «Для рушія»: world and screen apart). */
  private readonly world = new Container();
  /** Screen space: the shade, never zoomed. */
  private readonly screen = new Container();
  /** Shade under the cards that cover the board's bottom (island plan I-V2), under the dice. */
  private readonly vignette = new Graphics();
  /** Dice on the plaza (island plan I-M4), in the world but one size on screen. */
  private readonly dice = new IslandDice();
  /** Badge of a lasting global event on the plaza (island plan I-M7), under the tokens. */
  private readonly badge = new PlazaBadge();
  private badgeText: string | null = null;
  readonly camera: Camera;
  /** Where each token stands or lands. */
  private readonly spots = new Map<number, Point>();
  /** The cell each shown token stands on (or hops to): a tap on the figurine picks it (island audit H5). */
  private readonly tokenCells = new Map<number, number>();
  /** Tokens that share a cell: the `k`-th of `n` there (spots.ts); a token on its own or on the move is not here. */
  private readonly crowd = new Map<number, { readonly k: number; readonly n: number }>();
  /** The running tap bounce, if any. */
  private bouncing: { cell: number; elapsed: number } | null = null;
  /**
   * Flags running up their poles (island plan I-M1 with I-T2): cell → ms since the purchase played. A raise whose
   * flag the state has not drawn yet waits for it (up to FLAG_WAIT_MS) and starts then.
   */
  private readonly raising = new Map<number, { elapsed: number; waited: number }>();
  /**
   * Cells whose new owner came with the state before their purchase played: their flag stays down (hidden) until the
   * purchase raises it, or the queue settles (`releaseFlags`).
   */
  private readonly heldFlags = new Set<number>();
  /** Owner of each cell at the last render, to tell a new owner. */
  private owners: readonly (number | null)[] = [];
  /** Skin-driven buildings over the grey marks (#79); null while no verified pack is loaded. */
  private diorama: DioramaLayer | null = null;
  /** Spec D28: the player zoomed or panned by hand; the board's own overviews leave the camera alone. */
  private manualCamera = false;
  private levels: readonly (0 | 1 | 2 | 3)[] = [];
  /** Coins, flashes, dust and melting tokens (island plan I-M1), over the tokens. */
  private readonly fx = new BoardEffects();
  private mode: MotionMode = 'normal';
  /** Where coins paid to a player land instead of the token: its money in the HUD (redesign G1), in canvas px. */
  private coinTarget: ((player: number) => Point | null) | null = null;
  /** Players whose token melted (bankruptcy, surrender): their money moves from the plaza (re-audit r5 i3 L6). */
  private readonly left = new Set<number>();
  /** Payments started since the last frame (re-audit r2 L2: they go one after another). */
  private paysThisFrame = 0;
  /** Island plan I-M5: ripples, swaying flags, the breathing active token, smoke and a gull on a still board. */
  private readonly life = new LifeLayer();
  private readonly lifeClock = new LifeClock(
    (dt) => this.lifeFrame(dt),
    // Re-audit r3 i4 M2: frames count once the pack is on the board, not while the skin loads and the board is built.
    // Re-audit r5 i4 L4: and once the match plays, not while the role cards are dealt over the board.
    (gap, now) => {
      if (this.diorama !== null && this.state?.status === 'playing') this.watch?.frame(gap, now);
    },
  );
  /** The page asked for life (a match, not a bench); it runs only in «Звичайні» and «Швидкі» animations. */
  private lifeWanted = false;
  private lifeOn = false;
  /** Spec §25 З610: the skin's own life (skinLife/): its things, its loaded module and whether it runs now. */
  private readonly skinLifeLayer = new Container();
  private skinLife: SkinLife | null = null;
  private skinLifeModule: { readonly id: string; readonly create: SkinLifeFactory | null } | null =
    null;
  private skinLifeOn = false;
  /** The rare scenes of that module, kept when its things are built again. */
  private readonly skinRares = new Map<string, Rare>();
  /** Economy as the player's settings ask (D32). */
  private economy = false;
  /** #79 decision 3 / re-audit r2 H19: the board's own step down on a slow device (`setAutoPower`), 0 when off. */
  private power: PowerStep = 0;
  private watch: FrameWatch | null = null;
  private unwatch: (() => void) | null = null;
  /** Re-audit r2 H19: what lies over the whole board now (a modal or the results: 'page'; the match sheet: 'sheet'). */
  private readonly covers = new Set<BoardCover>();
  /** Owners' flag cloths, one per cell, on their poles in `marks` (they sway with the life layer). */
  private readonly flagLayer = new Container();
  private readonly flagCloths = new Map<number, Graphics>();
  private readonly flagPoles = new Map<number, Graphics>();
  /** Board y of each flag's pole top, where its cloth hangs at rest, and the pole's x. */
  private readonly flagTops = new Map<number, number>();
  /**
   * Owned cells that show no flag: a group held whole flies one flag, on its middle tile (round-2 audit, island-1 H4);
   * its outline says the rest.
   */
  private flagless = new Set<number>();
  private readonly flagXs = new Map<number, number>();
  /**
   * Island plan I-M1: cells that lost their owner with the state (bankruptcy, surrender, trade), with that owner: the
   * old flag goes down when the event that took it plays (`lowerFlags`).
   */
  private readonly lost = new Map<number, number>();
  /** ms left in which a state that drops owners lowers their flags at once (its event played first). */
  private lowerArmedMs = 0;
  /** Old flags going down their poles: a pole and a cloth of their own, gone at the end. */
  private readonly lowering = new Map<number, { readonly g: Container; elapsed: number }>();
  /** The player whose turn it is: their token breathes on a still board. */
  private activePlayer: number | null = null;

  constructor(app: Application, config: Config) {
    this.app = app;
    this.config = config;
    const { width, height } = app.screen;
    this.geo = boardIsland(width, height);
    this.camera = new Camera({ width, height });
    this.camera.setContent(islandContent(this.geo, width, height));
    this.nameLayer = new LabelLayer(this.geo);
    this.drawBase(this.base);
    this.drawIcons();
    // The island never changes between frames: one texture instead of some two hundred polygons per frame. Sharper
    // than the canvas, because the camera zooms into it. No MSAA (island audit H1): the texture is already denser than
    // the canvas, and Pixi keeps a 4-sample renderbuffer of 35–47 MB alive for as long as the cache lives.
    this.ground.addChild(this.base, this.fair, this.icons);
    this.cacheGround();
    this.world.addChild(
      this.ground,
      this.env,
      // Over the ground and the centre piece, under everything a player reads.
      this.skinLifeLayer,
      this.marks,
      // Over the owner marks: the dimmed tiles keep their owners readable through the veil.
      this.highlightLayer,
      this.flashLayer,
      // Over the owner marks, which follow the same tile edges.
      this.selection,
      // Under the buildings (added before the tokens, `attachSkin`) and the tokens: a name never covers them.
      this.nameLayer.container,
      // The poles (`flags`) and, over them, each flag's cloth apart, so the life layer can sway it.
      this.flagLayer,
      this.badge.layer,
      this.groundLayer,
      this.tokenLayer,
      this.badges,
      this.plusPips,
      this.dice.layer,
      this.fx.layer,
      this.life.sky,
    );
    // Over the cached island's water, under the skin's centre and everything standing on the island.
    this.world.addChildAt(this.life.water, this.world.getChildIndex(this.ground) + 1);
    this.life.water.visible = false;
    this.life.sky.visible = false;
    this.skinLifeLayer.label = 'skin-life';
    this.flagLayer.label = 'flags';
    this.flagLayer.addChild(this.flags);
    this.life.setRoofs(() => this.diorama?.roofs() ?? []);
    app.stage.addChild(this.world, this.screen);
    this.screen.addChild(this.vignette);
    clearDice(this.dice.roll);
    // Island audit H2: a restored context brings back empty render textures. Pixi's own listener, added in app.init(),
    // has already recreated its GPU objects by the time this one runs.
    this.canvas = app.canvas;
    this.canvas.addEventListener?.('webglcontextlost', this.onContextLost);
    this.canvas.addEventListener?.('webglcontextrestored', this.onContextRestored);
    this.skipUnpainted(app);
    // The app does not auto-start its ticker (pixiApp.ts): draw now, then on change or while motion plays.
    app.render();
  }

  /**
   * A frame of the stage for a canvas the page does not paint (`visibility: hidden`, under `display: none`) is not drawn: the browser kept every such WebGL frame and drew them all later at once, which with
   * software WebGL froze the page's next frames for seconds (tech-lead 27.12, the screenshot tests hide the canvas).
   * The next frame on a painted canvas draws the whole stage, as every frame does.
   */
  private skipUnpainted(app: Application): void {
    const renderer = app.renderer as { render: (...args: unknown[]) => void } | undefined;
    if (renderer === undefined || typeof renderer.render !== 'function') return;
    const draw = renderer.render.bind(renderer);
    renderer.render = (...args: unknown[]): void => {
      const options = args[0];
      const onScreen =
        typeof options === 'object' &&
        options !== null &&
        (options as { container?: unknown }).container === app.stage &&
        (options as { target?: unknown }).target === undefined;
      if (onScreen && !this.shown()) return;
      draw(...args);
    };
  }

  /** The island as one texture (it never changes between frames), sharper than the canvas: the camera zooms in. */
  private cacheGround(): void {
    const { width, height } = this.app.screen;
    // No MSAA (island audit H1): the texture is already denser than the canvas.
    this.ground.cacheAsTexture({
      resolution: groundCacheResolution(
        this.app.renderer.resolution,
        GROUND_SHARPNESS,
        width,
        height,
      ),
      antialias: false,
    });
  }

  /**
   * Island plan I-R1: the canvas is `width` × `height` board px at `resolution` backing px per board px. A new
   * resolution (the slot or the device pixel ratio changed) caches the island again at it; a new size (a phone turned
   * sideways) lays the whole board out again: island, names, marks, buildings, tokens and dice.
   */
  resize(width: number, height: number, resolution: number): void {
    const { width: w0, height: h0 } = this.app.screen;
    const sized = width !== w0 || height !== h0;
    const sharper = Math.abs(resolution - this.app.renderer.resolution) >= 0.01;
    if (!sized && !sharper) return;
    this.app.renderer.resize(width, height, resolution);
    if (sharper) {
      this.ground.cacheAsTexture(false);
      this.cacheGround();
      this.nameLayer.setPixelRatio(resolution / this.display);
    }
    if (sized) this.layout(width, height);
    this.redraw();
    this.resizedAt = performance.now();
  }

  /**
   * Re-audit r2 i4 M1: the island's old cache goes back to Pixi's texture pool, where it stayed for the whole match
   * (8–21 MB on the first fit, more after a turn of the phone). The caller asks when the board comes to rest; the pool
   * is freed once the size has settled for POOL_CLEAR_MS, because a card coming and going resizes the board several
   * times in a row and the pool lets those resizes reuse one texture.
   */
  freeTexturePool(now: number = performance.now()): void {
    if (this.gone || this.resizedAt === null || now - this.resizedAt < POOL_CLEAR_MS) return;
    this.resizedAt = null;
    TexturePool.clear();
  }

  private layout(width: number, height: number): void {
    // A tap hop in flight lifts a building that the new layout replaces.
    this.endBounce();
    // A picked cell's camera move is in the old size's board px: it goes with the cell to the new layout, or the card's
    // close (`releaseFocus`) would leave the camera zoomed in (a card that comes or goes can resize the slot).
    const f = this.focusLook;
    const kept =
      f !== null && this.selected !== null && this.aimsAtFocus(f)
        ? { cell: this.selected, zoom: f.zoom, wait: this.focusWait }
        : null;
    this.dropFocus();
    this.geo = boardIsland(width, height);
    // Buildings, tokens and the selection stand on the tile shapes: they must be the new size's before `attachSkin`
    // builds the buildings, or they keep the old canvas's spots (round 2 plan C3: houses in the sea after a turn).
    this.shapes = tileShapes(this.geo, this.config);
    this.gain = pieceGain(this.geo.cellLength * this.display);
    // The camera first: the selection is placed through its transform.
    this.camera.resize({ width, height });
    this.camera.setContent(islandContent(this.geo, width, height));
    if (kept !== null) this.keepFocus(kept.cell, kept.zoom, kept.wait);
    this.camera.snap();
    this.applyCamera();
    // The dice stand on the old plaza; the next roll places them on the new one.
    clearDice(this.dice.roll);
    this.badge.show(this.badgeText, badgeAnchor(this.geo.centre, this.geo.plaza));
    this.shadeEdges();
    if (this.skin !== null && this.skinTexture !== null)
      this.attachSkin(this.skin, this.skinTexture);
    else this.drawGroundArt();
    this.setNames(this.cellNames);
    if (this.state !== null) this.render(this.state);
    for (const [player, g] of this.tokens) this.drawToken(g, player);
    for (const [player, g] of this.grounds) this.drawGround(g, player);
    this.placeTokens(this.cellOf);
    this.select(this.selected);
  }

  /** Re-audit r2 i4 L2: a lost context leaves the canvas white; it is marked so the page shows water there instead. */
  private readonly onContextLost = (): void => this.markLost(true);

  private markLost(lost: boolean): void {
    const c = this.canvas;
    if (typeof HTMLCanvasElement === 'undefined' || !(c instanceof HTMLCanvasElement)) return;
    if (lost) c.dataset['contextLost'] = '';
    else delete c.dataset['contextLost'];
  }

  /** Draws the cached island again into the new context's texture. */
  private readonly onContextRestored = (): void => {
    this.markLost(false);
    // Pixi 8.23 keeps texture units 16 and up bound from the lost context, so whatever the batcher puts there draws
    // black on GPUs with more than 16 units (PixiJS issue 12336). The workaround from that issue; harmless once fixed.
    if (this.app.renderer instanceof WebGLRenderer) this.app.renderer.texture.resetState();
    // Re-audit r4 i4 M1: the new context's building textures take their sharper coarsest level again.
    this.applyMipmapFilter();
    this.ground.updateCacheTexture();
    this.redraw();
  };

  /**
   * `listener` gets the open water at the canvas edge (CSS `#rrggbb`) now and whenever a pack changes it, so the page
   * around the canvas paints the same water (island audit 1-art: bands of another colour beside the board on desktop).
   */
  onWater(listener: ((css: string) => void) | null): void {
    this.waterListener = listener;
    if (listener !== null && this.water !== '') listener(this.water);
  }

  private setWater(color: number): void {
    const css = cssHex(color);
    if (css === this.water) return;
    this.water = css;
    this.waterListener?.(css);
  }

  /** Drops the tokens' and dice motion; safe after the app was destroyed. */
  destroy(): void {
    this.gone = true;
    this.canvas.removeEventListener?.('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener?.('webglcontextrestored', this.onContextRestored);
    this.lifeClock.destroy();
    this.unwatch?.();
    // Also stops a pending font load from laying the names out on a destroyed app.
    this.nameLayer.destroy();
    this.dice.release();
    this.badge.release();
    for (const g of this.tokens.values()) dropMotionOf(g);
    for (const s of [...this.dice.roll.dice, this.dice.roll.sum]) dropMotionOf(s);
  }

  /** One frame of the camera; true while it still moves. */
  frame(dtMs: number): boolean {
    this.paysThisFrame = 0;
    this.diorama?.step(dtMs);
    if (this.lifeOn) this.life.step(dtMs, false);
    if (this.skinLifeOn) this.skinLife?.step(dtMs, false);
    const bouncing = this.stepBounce(dtMs);
    const raising = this.stepFlags(dtMs);
    const lowering = this.stepLowering(dtMs);
    this.fx.step(dtMs);
    this.syncGrounds();
    this.dimNamesUnderDice();
    const waiting = this.stepFocus(dtMs);
    const moving = this.camera.step(dtMs);
    this.applyCamera();
    // A growing or shrinking building, live effects and a tap hop keep the motion queue awake, like the camera.
    return (
      moving ||
      waiting ||
      bouncing ||
      raising ||
      lowering ||
      this.diorama?.busy === true ||
      this.fx.busy
    );
  }

  /** Flags being raised: the cloth climbs from the pole's foot to its top and unfolds (scale.y, which life leaves). */
  private stepFlags(dtMs: number): boolean {
    for (const [cell, r] of this.raising) {
      const cloth = this.flagCloths.get(cell);
      const top = this.flagTops.get(cell);
      if (this.flagless.has(cell)) {
        // A purchase that completed a group: the group flies its one flag, this tile raises none.
        this.raising.delete(cell);
        continue;
      }
      const drawn = cloth !== undefined && top !== undefined && this.owners[cell] != null;
      if (!drawn && r.waited + dtMs < FLAG_WAIT_MS && dtMs < FLAG_RAISE_MS) {
        // The purchase played before the state that draws its flag.
        r.waited += dtMs;
        continue;
      }
      const t = r.elapsed + dtMs;
      if (cloth !== undefined) cloth.visible = drawn;
      if (cloth === undefined || top === undefined || !drawn || t >= FLAG_RAISE_MS) {
        this.raising.delete(cell);
        if (cloth !== undefined && top !== undefined) {
          cloth.y = top;
          cloth.scale.y = 1;
        }
        continue;
      }
      r.elapsed = t;
      const k = t / FLAG_RAISE_MS;
      const climb = 1 - (1 - k) * (1 - k);
      cloth.y = top + (1 - climb) * FLAG_POLE * FLAG_SCALE;
      cloth.scale.y = Math.max(0.05, backOut(k, GROW_OVERSHOOT));
    }
    return this.raising.size > 0;
  }

  /**
   * Tap feedback (island audit M6): the picked cell's outline and building hop up a few px and back. Not in «Менше
   * руху» or «Без анімацій». Returns whether it started; the caller runs frames until `frame()` reports idle.
   */
  bounce(cell: number): boolean {
    this.endBounce();
    if (this.mode !== 'normal' && this.mode !== 'fast') return false;
    this.bouncing = { cell, elapsed: 0 };
    return true;
  }

  private stepBounce(dtMs: number): boolean {
    const b = this.bouncing;
    if (b === null) return false;
    b.elapsed += dtMs;
    // Screen px into board px: the hop looks the same at any zoom.
    const dy = tapBounceLift(b.elapsed) / Math.max(this.world.scale.y * this.display, 1e-6);
    this.diorama?.lift(b.cell, dy);
    this.selection.y = this.selected === b.cell ? dy : 0;
    if (b.elapsed < TAP_BOUNCE_MS) return true;
    this.endBounce();
    return false;
  }

  private endBounce(): void {
    if (this.bouncing !== null) this.diorama?.lift(this.bouncing.cell, 0);
    this.bouncing = null;
    this.selection.y = 0;
  }

  /** Camera on a token's cell, zoomed in, while the dice roll. */
  focusToken(player: number, zoom: number = ZOOM): void {
    // The turn's camera takes over from a picked cell's (I-G3), and from a manual one (D28: it moved the camera).
    this.dropFocus();
    this.manualCamera = false;
    const g = this.tokens.get(player);
    if (g !== undefined) this.camera.lookAt(g.x, g.y, zoom);
  }

  /**
   * Re-audit r4 i2 M1: camera on an own cell that just got a level (its top, where the building grows), zoomed in. A
   * camera the player moved by hand stays theirs (D28).
   */
  focusBuilt(cell: number, zoom: number = ZOOM): void {
    const c = this.geo.cells[cell];
    if (c === undefined || this.manualCamera) return;
    this.dropFocus();
    this.camera.lookAt(c.x, c.y - TILE_LIFT * this.geo.unit, zoom);
  }

  /** Camera follows a (hopping) token, zoomed in. */
  followToken(player: number, zoom: number = ZOOM): void {
    this.dropFocus();
    this.manualCamera = false;
    const g = this.tokens.get(player);
    if (g !== undefined) this.camera.track(() => ({ x: g.x, y: g.y }), zoom);
  }

  /** Animation mode (#89) and economy (D32: 30 fps). */
  setMotion(mode: MotionMode, economy: boolean): void {
    this.mode = mode;
    if (mode !== 'normal' && mode !== 'fast') this.endBounce();
    this.camera.setMode(mode);
    this.economy = economy;
    this.applyEconomy();
  }

  /**
   * #79 decision 3, re-audit r2 H19: a match's board watches its own frames while the island lives and steps down on a
   * slow device (autoPower.ts): economy first, then no life. Off by default, so a bench measures what it asks for.
   */
  setAutoPower(on: boolean): void {
    this.unwatch?.();
    this.unwatch = null;
    this.watch = null;
    this.power = 0;
    if (on) {
      this.watch = new FrameWatch({ capAware: true, again: true, onWindow: reportPowerWindow });
      this.power = powerStep();
      this.unwatch = onPowerStep((step) => {
        this.power = step;
        this.applyEconomy();
      });
    }
    this.applyEconomy();
  }

  /** What the board does now (dev server e2e and the bench read it): the auto step, whether the island and its skin live. */
  get powerState(): {
    readonly step: PowerStep;
    readonly life: boolean;
    readonly skinLife: boolean;
  } {
    return { step: this.power, life: this.lifeOn, skinLife: this.skinLifeOn };
  }

  /** Re-audit r2 H19: something lies over the board (`by`: a modal or the results, or the match sheet); life rests. */
  setCovered(by: BoardCover, covered: boolean): void {
    if (covered === this.covers.has(by)) return;
    if (covered) this.covers.add(by);
    else this.covers.delete(by);
    this.updateLife();
  }

  private applyEconomy(): void {
    const economy = this.economy || this.power >= 1;
    this.fx.setLowPower(economy);
    this.app.ticker.maxFPS = economy ? ECONOMY_FPS : 0;
    this.life.setLowPower(economy);
    this.applyMipmapFilter();
    this.updateLife();
  }

  /**
   * Re-audit r3 i4 M3: the nearest mip level made a phone's overview buildings soft (windows and roof lines gone);
   * a match's board at full power blends two levels (`buildingMipmapFilter`). The art stays as painted: filtering only.
   */
  private applyMipmapFilter(): void {
    const texture = this.skinTexture;
    if (texture === null || this.skin === null) return;
    const filter = buildingMipmapFilter(this.watch !== null, this.power, this.economy);
    const seen = new Set<unknown>();
    for (const [i, def] of this.config.board.entries()) {
      const cell = this.skin.cells[String(i)];
      for (const level of [0, 1, 2, 3] as const) {
        const id = buildingAsset(def.kind, cell, level);
        const source = id === null ? undefined : texture(id)?.source;
        if (source === undefined || seen.has(source)) continue;
        seen.add(source);
        if (!source.autoGenerateMipmaps) continue;
        // Re-audit r5 i4 L2: the cap lives on the GL texture, outside Pixi's style. Pixi's GC would delete an atlas
        // page unused for a minute and build it again without the cap; the pack's pages stay until the pack is unloaded.
        source.autoGarbageCollect = false;
        this.capBuildingLod(source);
        if (source.style.mipmapFilter === filter) continue;
        source.style.mipmapFilter = filter;
        source.style.update();
      }
    }
  }

  /**
   * Re-audit r4 i4 M1: on a phone's overview a building is drawn 4–6 times smaller than painted, and both the nearest
   * and the blended mip level there are the ×4-smaller one: roof lines and windows went soft (33–45 % less sharp than
   * with no mipmaps). The coarsest level a building samples is capped at ×2 smaller (WebGL 2 `TEXTURE_MAX_LOD`, which
   * Pixi 8.23's GL style does not set), a level sharper only where it was that small; a desktop's board, which samples
   * level 0–1, does not change. Pixi's own style calls leave this parameter alone; a restored context sets it again.
   */
  private capBuildingLod(source: TextureSource): void {
    const renderer = this.app.renderer;
    if (!(renderer instanceof WebGLRenderer)) return;
    const gl = renderer.gl;
    if (!(gl instanceof WebGL2RenderingContext)) return;
    renderer.texture.bindSource(source, 0);
    gl.texParameterf(
      renderer.texture.getGlSource(source).target,
      gl.TEXTURE_MAX_LOD,
      BUILDING_MAX_LOD,
    );
  }

  /**
   * Island plan I-M5: the island lives on a still board (ADR 0004, amendment of 20.12.2026). Off by default, so a
   * bench or a test sees a board that requests no frames when idle; never in «Менше руху» or «Без анімацій».
   */
  setLife(on: boolean): void {
    this.lifeWanted = on;
    this.updateLife();
  }

  /** Whose turn it is (null between turns): their token breathes while the board is still. */
  setActivePlayer(player: number | null): void {
    const was = this.activePlayer;
    if (was === player) return;
    this.activePlayer = player;
    for (const p of [was, player]) {
      const ground = p === null ? undefined : this.grounds.get(p);
      if (ground !== undefined && p !== null) this.drawGround(ground, p);
    }
    this.redraw();
    this.life.setToken(
      player === null ? null : (this.tokens.get(player) ?? null),
      player === null ? null : (this.grounds.get(player) ?? null),
    );
  }

  private updateLife(): void {
    const on =
      this.lifeWanted &&
      this.covers.size === 0 &&
      this.power < 2 &&
      (this.mode === 'normal' || this.mode === 'fast');
    this.lifeClock.set(on, this.economy || this.power >= 1);
    const was = this.lifeOn;
    this.lifeOn = on;
    this.updateSkinLife();
    if (on === was) return;
    // Without life the moving ripples and the sky leave the scene: the cached island has its own still ripples.
    this.life.water.visible = on;
    this.life.sky.visible = on;
    if (!on) {
      this.life.rest();
      this.redraw();
    }
  }

  /**
   * Spec §25 З610: the skin's own life runs with the island's, but not in «Економія» or on a device that stepped down.
   * Its module is asked for the first time it may run, so other skins and still boards never load it.
   */
  private updateSkinLife(): void {
    const id = this.skin?.id;
    const on =
      this.lifeOn && !this.economy && this.power === 0 && id !== undefined && hasSkinLife(id);
    if (on && this.skinLifeModule?.id !== id) {
      this.skinLifeModule = { id, create: null };
      this.skinRares.clear();
      void loadSkinLife(id).then((create) => {
        if (this.gone || create === null || this.skinLifeModule?.id !== id) return;
        this.skinLifeModule = { id, create };
        this.updateSkinLife();
      });
    }
    if (on && this.skinLife === null && this.skinLifeModule?.create != null) {
      const env = (label: string): Sprite[] =>
        this.env.children.filter((c): c is Sprite => c instanceof Sprite && c.label === label);
      this.skinLife = this.skinLifeModule.create({
        layer: this.skinLifeLayer,
        geo: this.geo,
        width: this.app.screen.width,
        height: this.app.screen.height,
        centre: env('env-centre')[0] ?? null,
        ornaments: env('env-ornament'),
        cssPerPx: () => this.cssPerWorldAtOverview(),
        rare: (name, gaps, lengthMs) => {
          const r = this.skinRares.get(name) ?? new Rare(gaps, lengthMs);
          this.skinRares.set(name, r);
          return r;
        },
      });
      // Everything in its place before the first frame that shows it.
      this.skinLife.step(0, false);
    }
    const runs = on && this.skinLife !== null;
    if (runs === this.skinLifeOn) return;
    this.skinLifeOn = runs;
    this.skinLifeLayer.visible = runs;
    this.life.setGull(!runs);
    if (!runs) {
      this.skinLife?.rest();
      this.redraw();
    }
  }

  /** The skin's life stands on the centre piece and the ornaments: it goes with them (a new size, a new pack). */
  private dropSkinLife(): void {
    this.skinLife?.rest();
    this.skinLife = null;
    this.skinLifeOn = false;
    this.life.setGull(true);
    for (const c of this.skinLifeLayer.removeChildren()) c.destroy({ children: true });
  }

  /** A frame of the slow life clock; the board's own ticker steps the layer itself while it runs. */
  private lifeFrame(dtMs: number): void {
    // The app may already be gone: BoardCanvas destroys it before the view (destroy() stops this clock).
    if (this.app.ticker?.started !== false) return;
    // The camera's fit settles with the safe area: life sizes follow it while the board is still.
    this.life.setScreen(this.cssPerWorldAtOverview());
    this.life.step(dtMs, true);
    if (this.skinLifeOn) this.skinLife?.step(dtMs, true);
    this.app.render();
  }

  /**
   * Whether the page paints the canvas at all (not `visibility: hidden` or under `display: none`). Opacity is not
   * asked: the match screen fades in from 0, and its first frame must be drawn.
   * A WebGL canvas the page does not paint still has every frame drawn into it later, all at once: with software
   * WebGL that froze the next frames of the page for seconds. The slow life clock skips such frames.
   */
  private shown(): boolean {
    const el = this.canvas as Partial<HTMLCanvasElement>;
    return (
      typeof el.checkVisibility !== 'function' || el.checkVisibility({ visibilityProperty: true })
    );
  }

  /** A decision card covers the bottom `px` of the board, in board px (Z1); the camera eases to keep its look above it. */
  setInset(px: number): void {
    // З415: the picked cell's raised top keeps clear of the chrome, and of the page's controls over the board's upper
    // half above it (the zoom buttons), when the card comes.
    const c = this.selected === null ? undefined : this.geo.cells[this.selected];
    let keep: { x: number; y: number; top: number } | undefined;
    if (c !== undefined) {
      const k = this.world.scale.x;
      const x = this.world.x + c.x * k;
      const half = (this.geo.cellLength * k) / 2;
      const over = this.labelBlockers.filter(
        (b) => b.y < this.app.screen.height / 2 && b.x < x + half && b.x + b.w > x - half,
      );
      const top = over.reduce((m, b) => Math.max(m, b.y + b.h), 0);
      keep = { x: c.x, y: c.y - TILE_LIFT * this.geo.unit - this.geo.cellLength / 2, top };
    }
    this.camera.setInset(px, keep);
    this.shadeEdges();
    this.redraw();
  }

  /** Island plan I-V2: the vignette under the page's chrome (safe area) and a decision card (inset). */
  private shadeEdges(): void {
    const { width, height } = this.app.screen;
    const safe = this.camera.safeArea;
    drawEdgeVignette(
      this.vignette,
      width,
      height,
      { ...safe, bottom: Math.max(safe.bottom, this.camera.inset) },
      colorNumber('ink'),
    );
  }

  /**
   * Island plan I-R3: the page's chrome covers `area` of the canvas for good, in board px; the camera eases so the
   * overview fits the board into the rest and every look is centred there (`Camera.setSafeArea`).
   */
  setSafeArea(area: SafeArea): void {
    this.camera.setSafeArea(area);
    this.shadeEdges();
    this.redraw();
  }

  /** A token's place on the board canvas, in board px after the camera (null without that token). */
  tokenOnBoard(player: number): { x: number; y: number } | null {
    const g = this.tokens.get(player);
    if (g === undefined) return null;
    const p = g.getGlobalPosition();
    return { x: p.x, y: p.y };
  }

  /** Centre of a cell's tile on the board canvas, in board px after the camera. */
  cellOnBoard(cell: number): { x: number; y: number } | null {
    const c = this.geo.cells[cell];
    if (c === undefined) return null;
    const k = this.world.scale.x;
    return { x: c.x * k + this.world.x, y: c.y * k + this.world.y };
  }

  /** Where a cell's building stands on the board canvas, in board px after the camera (null without one). */
  buildingOnBoard(cell: number): { x: number; y: number } | null {
    const p = this.diorama?.standOf(cell);
    if (p === undefined || p === null) return null;
    const k = this.world.scale.x;
    return { x: p.x * k + this.world.x, y: p.y * k + this.world.y };
  }

  /** CSS px per canvas px (the page scales the canvas to its slot). */
  get cssPerCanvasPx(): number {
    return this.display;
  }

  /** A cell step on the page now, in CSS px (the camera and the canvas's scale both count). */
  get cellStepCss(): number {
    return this.geo.cellLength * this.display * this.world.scale.x;
  }

  /** Whether the names show as names now (else numbers alone or nothing, by the labels' mode). */
  get namesBig(): boolean {
    return this.cellStepCss >= NAMES_FROM_STEP;
  }

  /** Camera back to the whole board (also ends a manual camera, D28: «Центрувати»). */
  overview(): void {
    this.manualCamera = false;
    this.focusWait = null;
    this.camera.overview();
  }

  /**
   * Spec D28 (round 2 plan H15): the board's own way back to the whole board (a turn settled, another player's turn).
   * A player who zoomed or panned in by hand keeps that view until «Центрувати», a double tap back or their own turn.
   * A picked cell's zoom stays too while the camera still looks where the pick sent it (re-audit r3 i2 M6: the next
   * bot event took it back in ~2 s under the open card); putting the card away goes back to the whole board. A pick
   * put away or changed while the board played (no camera move then) holds nothing.
   */
  autoOverview(): void {
    if (this.manualCamera && this.zoomedIn) return;
    if (this.selected !== null && this.focusLook?.cell === this.selected && this.aimsAtFocus())
      return;
    this.overview();
  }

  /** The viewer's own turn begins: the camera is the board's again (D28). */
  releaseManualCamera(): void {
    this.manualCamera = false;
  }

  /** Whether the player moved the camera by hand since the last «Центрувати» or own turn (D28). */
  get manual(): boolean {
    return this.manualCamera;
  }

  /**
   * Issue 103 decision 4: the player zooms by `factor` around the current look (1 = the whole board, at most
   * MAX_MANUAL_ZOOM, about what the cached island stays sharp for). Spec D28: it stays until «Центрувати» or the own turn.
   */
  zoomBy(factor: number): void {
    this.focusWait = null;
    // From where the camera is heading, so two quick presses make two full steps.
    const { x, y, zoom } = this.camera.aim;
    const next = Math.min(MAX_MANUAL_ZOOM, Math.max(1, zoom * factor));
    this.manualCamera = next !== 1;
    if (next === 1) this.camera.overview();
    else this.camera.lookAt(x, y, next);
  }

  /**
   * Island plan I-G1: the player drags the board by `dx`, `dy` canvas px; it follows at once. At the overview the
   * whole board is in view and a drag moves nothing (re-audit r2 island 2 M7: a vertical drag left it 20 px off).
   */
  panBy(dx: number, dy: number): void {
    this.focusWait = null;
    if (!this.zoomedIn) return;
    this.manualCamera = true;
    this.camera.panBy(dx, dy);
    this.applyCamera();
    this.redraw();
  }

  /**
   * Island plan I-G1, audit H4: zoom by `factor` about canvas point (`x`, `y`), which keeps its spot of the board,
   * within [1, MAX_MANUAL_ZOOM]. `immediate` for a pinch (the board follows the fingers); otherwise the camera eases
   * there on the caller's frames (the wheel, a double tap).
   */
  zoomAt(factor: number, x: number, y: number, immediate: boolean): void {
    this.focusWait = null;
    this.manualCamera = true;
    this.camera.zoomAt(factor, x, y, MAX_MANUAL_ZOOM, immediate);
    this.manualCamera = this.zoomedIn;
    if (!immediate) return;
    this.applyCamera();
    this.redraw();
  }

  /**
   * Island plan I-G1: a double tap zooms in on its point, or back to the whole board when already zoomed in. `picked`:
   * its first tap picked a cell. The fingers' own times decide that it is a double tap, not how many frames went by
   * since: on a busy phone the camera was already at the cell, and the double tap took the board back instead.
   */
  doubleTapAt(x: number, y: number, picked: boolean): void {
    // Island plan I-G3: the first tap of the two picked the cell and sent the camera to it (or is about to). That move
    // gives way: the double tap zooms in about its own point from where the board is shown now.
    const fromPick = picked && this.aimsAtFocus();
    const from = this.focusFrom;
    this.dropFocus();
    // Back at once to what the fingers saw, so the double tap's point stays under them.
    if (fromPick && from !== null) {
      this.camera.lookAt(from.x, from.y, from.zoom);
      this.camera.snap();
      this.applyCamera();
    }
    const { zoom } = this.camera.aim;
    if (zoom > 1.01 && !fromPick) this.overview();
    else this.zoomAt(Math.max(1, ZOOM / zoom), x, y, false);
  }

  /** Whether the camera has left for the picked cell: under a finger the board is no longer what it tapped. */
  get leftForPick(): boolean {
    return this.focusFrom !== null;
  }

  /** The zoom the camera is at or heading to (1 = the whole board). */
  get zoom(): number {
    return this.camera.aim.zoom;
  }

  /** Whether the camera is zoomed in (or heading there): a drag then pans the board instead of the page. */
  get zoomedIn(): boolean {
    return this.camera.aim.zoom > 1.01;
  }

  /** Camera at its target now (a full state, rejoin). */
  snapCamera(): void {
    this.camera.snap();
    this.applyCamera();
    this.redraw();
  }

  /**
   * Issue 112: the pawn colours and dice materials of the players. A changed figure is redrawn in place (its motion
   * and position stay); the dice take the new material on the next roll.
   */
  setLooks(looks: ReadonlyMap<number, BoardLook>): void {
    const before = this.looks;
    this.looks = looks;
    for (const [player, g] of this.tokens) {
      const [a, b] = [before.get(player), looks.get(player)];
      if (a?.pawn !== b?.pawn || a?.pawnSet !== b?.pawnSet) this.drawToken(g, player);
    }
    this.redraw();
  }

  /** The colour and flag number of `player` (design tokens `player-N`, `flags.ts`). */
  private readonly colourOf = (player: number): number => this.colours.get(player) ?? player;

  /**
   * Backlog C01 (spec §25 З570): the players' colours and flags, where they are not their seat's. Pawns and ownership
   * marks are redrawn in place; their motion and positions stay.
   */
  setColours(colours: ReadonlyMap<number, number>): void {
    const same = [...new Set([...this.colours.keys(), ...colours.keys()])].every(
      (p) => (this.colours.get(p) ?? p) === (colours.get(p) ?? p),
    );
    this.colours = colours;
    if (same) return;
    for (const [player, g] of this.tokens) this.drawToken(g, player);
    for (const [player, g] of this.grounds) this.drawGround(g, player);
    if (this.state !== null) this.render(this.state);
    this.redraw();
  }

  /**
   * Dice of a roll on the plaza, on the side of `player`'s token (island plan I-M4): they tumble in `durationMs` with
   * changing faces (a sequence from `seed`, the event's number), the thrown faces last, then the sum `label` on its
   * plate; a double flashes. `player` (1–5) rolls them in the material they wear (issue 112).
   */
  roll(
    faces: readonly [number, number],
    label: string,
    durationMs: number,
    calm = false,
    player: number | null = null,
    seed = 0,
  ): void {
    const look = (player === null ? undefined : this.looks.get(player)?.dice) ?? BASE_DICE;
    const token = player === null ? undefined : this.tokens.get(player);
    const at = diceAnchor(
      this.geo.centre,
      this.geo.plaza,
      token === undefined || !token.visible ? null : { x: token.x, y: token.y },
    );
    const double = faces[0] === faces[1];
    this.dice.start(at, faces, label, look, double);
    // «Менше руху» and no time: the thrown faces at once.
    const tumble = !calm && durationMs > 0;
    this.dice.showFaces(seed, tumble ? 0 : durationMs, tumble ? durationMs : 0);
    rollDice(
      this.dice.roll,
      durationMs,
      calm,
      tumble ? (ms) => this.dice.showFaces(seed, ms, durationMs) : undefined,
    );
    if (double && durationMs > 0 && this.mode !== 'none') {
      // Around both dice: they keep one size on screen, so the ring's world radius follows the zoom.
      const k = this.world.scale.x > 0 ? this.world.scale.x : 1;
      this.fx.ring(
        at,
        colorNumber('primary'),
        durationMs,
        false,
        PURCHASE_FLASH_MS,
        (IslandDice.SPAN * this.diceGain()) / k,
      );
    }
    this.dice.frame(this.world.scale.x, this.diceGain());
    this.redraw();
  }

  /**
   * The names and chips fade while the dice are out: they showed through and around the dice on the plaza, and the
   * «Дубль!» plate stood over them (round-2 audit, island-1 L1, island-3 L5).
   */
  private dimNamesUnderDice(): void {
    const out = Math.max(
      ...[...this.dice.roll.dice, this.dice.roll.sum].map((s) => (s.visible ? s.alpha : 0)),
    );
    this.nameLayer.container.alpha = 1 - NAMES_UNDER_DICE * Math.min(1, Math.max(0, out));
  }

  /** Dice and sum go away after the sum's minimum hold, and not before `afterMs` (the token landing). */
  hideDice(afterMs = 0): void {
    hideDice(this.dice.roll, afterMs);
    // Hidden at once (a resync, outside the queue): no frame follows to bring the names back.
    this.dimNamesUnderDice();
    this.redraw();
  }

  /** Told when the camera starts or stops being zoomed in (island plan I-G1: the slot's touch-action follows it). */
  onZoomedChange: ((zoomedIn: boolean) => void) | null = null;
  private wasZoomedIn = false;

  private applyCamera(): void {
    const zoomedIn = this.zoomedIn;
    if (zoomedIn !== this.wasZoomedIn) {
      this.wasZoomedIn = zoomedIn;
      this.onZoomedChange?.(zoomedIn);
    }
    const t = this.camera.transform();
    this.world.scale.set(t.scale);
    this.world.position.set(t.x, t.y);
    this.dice.frame(t.scale, this.diceGain());
    this.badge.frame(
      t.scale,
      badgeGain(this.display, this.geo.cellLength * this.cssPerWorldAtOverview()),
    );
    this.layoutNames(this.namesBig);
  }

  /** Names for the world as the camera shows it now. */
  private layoutNames(shown: boolean): void {
    const t = { scale: this.world.scale.x, x: this.world.x, y: this.world.y };
    // Re-audit r2 i1 M7: the tokens stand over the names; a name finds a spot beside them where there is one.
    const tokens: Placed[] = [];
    for (const g of this.tokens.values()) {
      if (!g.visible) continue;
      const b = g.getBounds();
      tokens.push({ x: b.x, y: b.y, w: b.width, h: b.height });
    }
    // Re-audit r3 i1 M3/L1: and the buildings and their stars, which stand over the names.
    const covers =
      this.diorama?.covers().map((c) => ({
        x: c.x * t.scale + t.x,
        y: c.y * t.scale + t.y,
        w: c.w * t.scale,
        h: c.h * t.scale,
      })) ?? [];
    // Re-audit r5 i1 L3: and the global event's badge on the plaza, which the overview's chips crowded on a small board.
    if (this.badge.visible) {
      const b = this.badge.layer.getBounds();
      covers.push({ x: b.x, y: b.y, w: b.width, h: b.height });
    }
    // Re-audit r5 i1 M1: on a board too small for all six group names, those of the viewer's cell and the picked one.
    const focus =
      this.cellStepCss < FOCUS_NAMES_BELOW_STEP
        ? [this.namesFocusCell(), this.selected].filter((c): c is number => c !== null)
        : null;
    // Names keep out of what the HUD, the rail and the side column cover for good (round 2 plan H13).
    this.nameLayer.layout(
      t,
      this.app.screen,
      this.display,
      shown,
      this.camera.safeArea,
      [...this.labelBlockers, ...tokens, ...covers],
      this.zoomedIn,
      this.labelBlockers,
      focus,
    );
  }

  /**
   * Re-audit r5 i1 M1: the cell whose group a small board names in «Назви» without a pick: the property the viewer's
   * token (a spectator: the active player's) stands on, else the next one ahead of it on the road.
   */
  private namesFocusCell(): number | null {
    // A viewer who left the match has no token: the active player's then, as for a spectator.
    const at =
      (this.viewer === null ? undefined : this.cellOf.get(this.viewer)) ??
      (this.activePlayer === null ? undefined : this.cellOf.get(this.activePlayer));
    if (at === undefined) return null;
    const n = this.config.board.length;
    for (let k = 0; k < n; k++) {
      const cell = (at + k) % n;
      if (this.config.board[cell]?.kind === 'property') return cell;
    }
    return null;
  }

  /**
   * Re-audit r2 i2 L6: page controls over the board (the phone's «+ / −»), in canvas px; the names find spots off them.
   */
  setLabelBlockers(rects: readonly Placed[]): void {
    const same =
      rects.length === this.labelBlockers.length &&
      rects.every((r, i) => {
        const o = this.labelBlockers[i];
        return (
          o !== undefined &&
          Math.abs(o.x - r.x) < 1 &&
          Math.abs(o.y - r.y) < 1 &&
          Math.abs(o.w - r.w) < 1 &&
          Math.abs(o.h - r.h) < 1
        );
      });
    if (same) return;
    this.labelBlockers = rects;
    this.layoutNames(this.namesBig);
    this.redraw();
  }

  /**
   * Short names of the 32 cells (skin pack, viewer's language), each next to its own tile; `groups` the names of
   * their groups ('' where none), for «Назви» on a small board (re-audit r3 i1 M1).
   */
  setNames(names: readonly string[], groups: readonly string[] = this.groupNames): void {
    this.cellNames = names;
    this.groupNames = groups;
    // The label's group dot takes the band's colour (tiles.ts).
    const colors = bandColors(this.config, this.groups());
    this.nameLayer.set(
      names.map((name, i) => ({
        name,
        kind: this.config.board[i]?.kind ?? '',
        color: colors[i] ?? null,
        chip: this.chips[i] ?? null,
        group: groups[i] ?? '',
      })),
      this.geo,
      this.app.renderer.resolution / this.display,
      () => {
        this.applyCamera();
        this.redraw();
      },
    );
    this.applyCamera();
    this.redraw();
  }

  /**
   * Plan I-L2: the number on each cell (a free cell's price, someone else's rent), already in the viewer's format;
   * null where there is none. Names are built again only when a number changed.
   */
  setChips(chips: readonly (LabelChip | null)[]): void {
    const same =
      chips.length === this.chips.length &&
      chips.every((c, i) => c?.text === this.chips[i]?.text && c?.rent === this.chips[i]?.rent);
    if (same) return;
    this.chips = chips;
    if (this.cellNames.length > 0) this.setNames(this.cellNames);
  }

  /** Plan I-L2: «Ціни / Назви / Чисто». */
  setLabelMode(mode: LabelMode): void {
    this.nameLayer.setMode(mode);
    this.applyCamera();
    this.redraw();
  }

  /** How many CSS px one canvas px takes on the page (the canvas is scaled to its slot). */
  setDisplayScale(cssPerCanvasPx: number): void {
    if (!(cssPerCanvasPx > 0) || cssPerCanvasPx === this.display) return;
    this.display = cssPerCanvasPx;
    this.nameLayer.setPixelRatio(this.app.renderer.resolution / cssPerCanvasPx);
    this.life.setScreen(this.cssPerWorldAtOverview());
    this.sizePieces();
    this.applyCamera();
    this.redraw();
  }

  /**
   * The pieces again at the size the board now has on the page, when that changes them. Tokens keep their spots until
   * the next placement, so a hop in flight goes on.
   */
  private sizePieces(): void {
    const gain = pieceGain(this.geo.cellLength * this.display);
    if (Math.abs(gain - this.gain) < 0.03) return;
    this.gain = gain;
    this.drawIcons();
    this.ground.updateCacheTexture();
    for (const [player, g] of this.tokens) this.drawToken(g, player);
    for (const [player, g] of this.grounds) this.drawGround(g, player);
  }

  /**
   * Island plan I-G3 (audit H3, D169 changed): the camera comes to a picked cell that is smaller on screen than a
   * finger (`coarsePointer`) or a mouse needs, zoomed until it is big enough (at most MAX_MANUAL_ZOOM), and centres it
   * in the part of the board that the chrome and the cards leave (safe area and inset). True when the camera moves:
   * the caller runs its frames. A cell big enough already stays where it is.
   */
  focusCell(cell: number, coarsePointer: boolean): boolean {
    const c = this.geo.cells[cell];
    if (c === undefined) return false;
    // A new pick: whatever an earlier one left is not this cell's.
    this.dropFocus();
    // Re-audit r2 i2 M3: a finger needs the cell's own step (the sides are the shortest); a mouse keeps the board's.
    const step = coarsePointer ? cellStep(this.geo.cells, cell) : this.geo.cellLength;
    const next = pickZoom(
      step * this.display * this.world.scale.x,
      this.camera.look.zoom,
      this.camera.aim.zoom,
      coarsePointer ? TAP_TARGET : CLICK_TARGET,
    );
    if (next === null) return false;
    // The raised top of the tile, where its building and name are.
    const y = c.y - TILE_LIFT * this.geo.unit;
    this.focusLook = { cell, x: c.x, y, zoom: next };
    // Under a finger this tap may be the first of a double tap (I-G1), which zooms about its own point instead.
    if (coarsePointer) this.focusWait = DEFAULT_GESTURES.doubleTapMs;
    else this.camera.lookAt(c.x, y, next);
    return true;
  }

  /** A picked cell's camera move again after a new layout: the same zoom, at the cell's new spot. */
  private keepFocus(cell: number, zoom: number, wait: number | null): void {
    const c = this.geo.cells[cell];
    if (c === undefined) return;
    const y = c.y - TILE_LIFT * this.geo.unit;
    this.focusLook = { cell, x: c.x, y, zoom };
    this.focusWait = wait;
    if (wait === null) this.camera.lookAt(c.x, y, zoom);
  }

  /** Forgets a pick's camera move: pending, done or just begun (a camera cue, a new pick). */
  private dropFocus(): void {
    this.focusLook = null;
    this.focusWait = null;
    this.focusFrom = null;
  }

  /** Counts down a finger's pick (`focusCell`) and sends the camera once the double-tap window is over. */
  private stepFocus(dtMs: number): boolean {
    if (this.focusWait === null) return false;
    this.focusWait -= dtMs;
    const f = this.focusLook;
    if (this.focusWait > 0 && f !== null) return true;
    this.focusWait = null;
    if (f === null) return false;
    this.focusFrom = this.camera.look;
    this.camera.lookAt(f.x, f.y, f.zoom);
    return true;
  }

  /**
   * Island plan I-G3: the picked cell's card was put away. The camera goes back to the whole board if it still looks
   * where `focusCell` sent it (a drag, a zoom or a turn since then keeps what they did). True when the camera moves.
   */
  releaseFocus(): boolean {
    const f = this.focusLook;
    this.focusLook = null;
    this.focusFrom = null;
    if (f === null) return false;
    if (this.focusWait !== null) {
      // The camera has not gone yet.
      this.focusWait = null;
      return false;
    }
    if (!this.aimsAtFocus(f)) return false;
    this.camera.overview();
    return true;
  }

  /** Whether the camera still heads where `focusCell` sent it (or waits to, under a finger). */
  private aimsAtFocus(f = this.focusLook): boolean {
    if (f === null) return false;
    if (this.focusWait !== null) return true;
    const { x, y, zoom } = this.camera.aim;
    return Math.abs(x - f.x) <= 0.5 && Math.abs(y - f.y) <= 0.5 && Math.abs(zoom - f.zoom) <= 0.001;
  }

  /**
   * Whether the card of a picked cell goes over the top edge of the board (else the bottom one), away from the cell;
   * a layout that keeps the card in a slot of its own (the phone frame, M1) does not ask.
   */
  cardAtTop(cell: number): boolean {
    const y = (this.geo.cells[cell]?.y ?? 0) * this.world.scale.y + this.world.y;
    // A decision card covers the bottom of the board (Z1): the cell card never goes under it.
    if (this.camera.inset > 0) return true;
    return y > this.app.screen.height / 2;
  }

  /**
   * The cell at a canvas point, with a finger's tolerance around the tiles. Null on water, the plaza or outside.
   */
  pick(x: number, y: number): number | null {
    const k = this.world.scale.x;
    const p: Point = { x: (x - this.world.x) / k, y: (y - this.world.y) / k };
    // The middle of a tile is that tile's whatever stands over it (round 2 plan H14: a neighbour's building or token
    // covered it at a small cell step). Elsewhere what is drawn on top wins: tokens, then buildings, both nearest
    // first, then the tiles (island audit H5).
    const exact =
      tileCoreAt(this.geo, p) ??
      this.tokenAt(p) ??
      this.diorama?.buildingAt(p) ??
      cellAt(this.geo, p);
    if (exact !== null) return exact;
    let best: number | null = null;
    let bestD = this.geo.cellLength * 0.8;
    this.geo.cells.forEach((c, i) => {
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** The cell of the token figurine drawn under board point `p`, nearest (lowest) first; null off every token. */
  private tokenAt(p: Point): number | null {
    let best: { cell: number; y: number } | null = null;
    for (const [player, g] of this.tokens) {
      const cell = this.tokenCells.get(player);
      if (!g.visible || cell === undefined || (best !== null && g.y <= best.y)) continue;
      const b = g.getLocalBounds();
      // The rest height: the active token's breathing (I-M5) must not move what a still pointer is over.
      const [sx, sy] = [g.scale.x, g.scale.x];
      const [x0, x1] = [g.x + b.minX * sx, g.x + b.maxX * sx];
      const [y0, y1] = [g.y + b.minY * sy, g.y + b.maxY * sy];
      if (
        p.x >= Math.min(x0, x1) &&
        p.x <= Math.max(x0, x1) &&
        p.y >= Math.min(y0, y1) &&
        p.y <= Math.max(y0, y1)
      ) {
        best = { cell, y: g.y };
      }
    }
    return best?.cell ?? null;
  }

  /** Selects a cell (null clears): its tile gets a double outline. */
  select(cell: number | null): void {
    this.selected = cell;
    const g = this.selection.clear();
    const quad = cell === null ? undefined : (this.shapes[cell]?.top ?? this.geo.tiles[cell]);
    if (quad !== undefined && cell !== null) {
      // Island plan I-A1: the rest of its group gets a thin outline, so the picked cell shows its set.
      for (const i of groupSiblings(this.config, cell)) {
        const top = i === cell ? undefined : this.shapes[i]?.top;
        // Ink under the white, like the picked cell's but thinner: a white line alone was lost on the cream tiles
        // (round-2 audit, island-1 M6).
        if (top !== undefined)
          g.poly(flat(top), true)
            .stroke({ width: 3.5, color: colorNumber('ink'), alpha: 0.75, join: 'round' })
            .poly(flat(top), true)
            .stroke({ width: 1.5, color: colorNumber('focus-inner'), join: 'round' });
      }
      // An outline only: the cell's icon, flag and building stay as they are under it.
      g.poly(flat(quad), true)
        .stroke({ width: 5, color: colorNumber('ink'), join: 'round' })
        .poly(flat(quad), true)
        .stroke({ width: 2, color: colorNumber('focus-inner'), join: 'round' });
    }
    // Re-audit r5 i1 M1: a small board's «Назви» follow the picked cell's group.
    this.layoutNames(this.namesBig);
    this.redraw();
  }

  /**
   * Island plan I-A1: the cells an action can take now (`cells`, outlined in the mode's colour) over a dimmed rest, and
   * the cells picked for one more level (`plus`). Null clears. The match layer decides which cells qualify.
   */
  setHighlights(h: Highlights | null): void {
    // A panel may clear its highlights as the match screen unmounts, after the app is gone.
    if (this.gone) return;
    this.highlights =
      h === null || (h.cells.length === 0 && (h.plus ?? []).length === 0) ? null : h;
    this.drawHighlightLayers();
    this.redraw();
  }

  /** What the board highlights now (e2e and tests). */
  get highlighted(): Highlights | null {
    return this.highlights;
  }

  private drawHighlightLayers(): void {
    drawHighlights(this.highlightLayer, this.shapes, this.highlights, this.geo.unit);
    drawPlusPips(this.plusPips, this.shapes, this.highlights, this.levels);
    drawFlashes(
      this.flashLayer,
      this.shapes,
      [...this.flashes].map(([cell, f]) => ({ cell, color: f.color })),
      this.geo.unit,
    );
  }

  /** Island plan I-A2: `player`'s token landed on `cell`; its earlier landing mark goes. */
  markLanding(cell: number, player: number): void {
    if (this.gone || this.shapes[cell] === undefined) return;
    for (const [c, f] of this.flashes) if (f.player === player) this.flashes.delete(c);
    this.flashes.set(cell, { color: colorNumber(`player-${this.colourOf(player)}`), player });
    this.drawHighlightLayers();
    this.redraw();
  }

  /** Island plan I-A2: a rent was just paid for `cell`; marked in honey. */
  markRent(cell: number): void {
    if (this.gone || this.shapes[cell] === undefined) return;
    this.flashes.set(cell, { color: colorNumber('honey'), player: null });
    this.drawHighlightLayers();
    this.redraw();
  }

  /** Clears the event marks (a new turn, a resync). */
  clearMarks(): void {
    if (this.gone || this.flashes.size === 0) return;
    this.flashes.clear();
    this.drawHighlightLayers();
    this.redraw();
  }

  /** Cells with an event mark now (e2e and tests). */
  get marked(): number[] {
    return [...this.flashes.keys()];
  }

  /** The selected cell, or null. */
  get selectedCell(): number | null {
    return this.selected;
  }

  private groups(): SkinManifest['groups'] | undefined {
    return this.skin === null ? undefined : (skinGroups(this.skin) ?? undefined);
  }

  /** Draws the current stage once, unless the running ticker draws the next frame anyway. */
  private redraw(): void {
    // Network audit r1 H1: BoardCanvas may destroy the app before this view (ticker null); nothing to draw then.
    const ticker = this.app.ticker as Application['ticker'] | null;
    if (this.gone || ticker === null) return;
    if (!ticker.started) this.app.render();
  }

  /** The viewer's player number (null for a spectator), read by the next `render`. */
  setViewer(player: number | null): void {
    const was = this.viewer;
    this.viewer = player;
    if (was === player) return;
    // Island plan I-M2: the viewer's token carries a small flag of their shape.
    for (const p of [was, player]) {
      const g = p === null ? undefined : this.tokens.get(p);
      if (g !== undefined && p !== null) this.drawToken(g, p);
    }
  }

  /** Owners, levels and mortgages of `state`, at once (public state comes from the server, not the queue). */
  render(state: State): void {
    this.state = state;
    this.marks.clear();
    this.flags.clear();
    this.badges.clear();
    for (const g of [...this.flagCloths.values(), ...this.flagPoles.values()]) g.visible = false;
    const cells = boardModel(state, this.config);
    // A cell that got an owner with this state: its flag waits for the purchase to raise it (not on the first state).
    if (this.owners.length > 0 && (this.mode === 'normal' || this.mode === 'fast')) {
      for (const c of cells) {
        const was = this.owners[c.index] ?? null;
        if (c.owner === was) continue;
        // The old flag waits to go down with the event that took the cell; a new one waits to go up after it.
        // A cell that flew no flag (a whole group's other tiles, before this state) has none to lower.
        if (was !== null && !this.lowering.has(c.index) && !this.flagless.has(c.index))
          this.lost.set(c.index, was);
        if (c.owner !== null && !this.raising.has(c.index)) this.heldFlags.add(c.index);
      }
    }
    for (const c of cells) {
      if (c.owner === null) this.heldFlags.delete(c.index);
      // Got back by the same owner before its flag went down: nothing to show.
      if (c.owner !== null && c.owner === this.lost.get(c.index)) {
        this.lost.delete(c.index);
        this.heldFlags.delete(c.index);
      }
    }
    this.owners = cells.map((c) => c.owner);
    if (this.lowerArmedMs > 0 && this.lost.size > 0) this.lowerFlags();
    // Mortgaged tiles fade first, under the owner marks: a mortgaged tile still shows whose it is.
    for (const c of cells) {
      const shape = this.shapes[c.index];
      if (c.mortgaged && shape !== undefined)
        this.marks
          .poly(flat(shape.top), true)
          .fill({ color: colorNumber('surface-2'), alpha: 0.72 });
    }
    drawOwnership(
      this.marks,
      this.shapes,
      cells,
      this.config,
      this.viewer,
      this.geo.unit,
      this.colourOf,
    );
    this.flagless = new Set(
      heldRuns(cells, this.config).flatMap((r) =>
        r.cells.filter((_, k) => k !== Math.floor((r.cells.length - 1) / 2)),
      ),
    );
    for (const c of cells) this.drawMarks(c);
    this.life.setFlags(new Map([...this.flagCloths].filter(([, cloth]) => cloth.visible)));
    this.levels = cells.map((c) => c.level);
    drawPlusPips(this.plusPips, this.shapes, this.highlights, this.levels);
    this.diorama?.setLevels(this.levels);
    this.redraw();
  }

  /**
   * Spec §25 З630: the colours of a pack whose pictures still load, so a room's own field does not start as the default
   * one. A pack without its own board keeps the default colours, and an attached pack has its own already.
   */
  showColours(skin: SkinManifest): void {
    if (this.skinTexture !== null || skin.environment === undefined) return;
    this.skin = skin;
    this.drawGroundArt();
    if (this.cellNames.length > 0) this.setNames(this.cellNames);
    this.redraw();
  }

  /** Shows the buildings of a verified skin pack (#79) in the world layer, over the same board model. */
  attachSkin(skin: SkinManifest, texture: (id: string) => Texture | undefined): void {
    // Textures belong to the loaded pack, not to the layer: destroy the sprites only.
    this.skinTexture = texture;
    this.diorama?.world.destroy({ children: true });
    this.diorama?.shadows.destroy({ children: true });
    this.diorama = new DioramaLayer(this.config, skin, (i) => this.buildingSpotOf(i), texture);
    this.world.addChildAt(this.diorama.world, this.world.getChildIndex(this.flagLayer));
    // On the tiles, under the flags, level marks and names.
    this.world.addChildAt(this.diorama.shadows, this.world.getChildIndex(this.marks));
    this.diorama.setLevels(this.levels);
    this.skin = skin;
    this.applyMipmapFilter();
    this.select(this.selected);
    this.drawGroundArt();
    this.drawEnvironment(skin.environment, texture);
    this.updateSkinLife();
    // The pack's group colours go into the names' dots too.
    if (this.cellNames.length > 0) this.setNames(this.cellNames);
    this.redraw();
  }

  /** The clay pictures arrived (`pieces.ts`): they take the place of the vector pawns, dice, corners and fair. */
  attachPieces(pieces: Pieces): void {
    if (this.gone) return;
    this.pieces = pieces;
    this.dice.setPieces(pieces);
    this.drawGroundArt();
    for (const [player, g] of this.tokens) this.drawToken(g, player);
    this.redraw();
  }

  /** The island, its tiles and icons again in the colours of the attached pack, into their cached texture. */
  private drawGroundArt(): void {
    this.base.clear();
    this.drawBase(
      this.base,
      this.skin === null ? undefined : (skinGroups(this.skin) ?? undefined),
      this.skin?.environment,
    );
    this.drawIcons();
    this.ground.updateCacheTexture();
  }

  /** The attached pack's other files arrived: its buildings take their textures (re-audit r2 i4 M6). */
  refreshSkinTextures(): void {
    if (this.diorama === null) return;
    this.diorama.refreshTextures();
    const { skin } = this;
    // A pack's own signs may come with these files; the ground they stand on is a cached texture.
    if (skin !== null && this.config.board.some((c, i) => packSign(skin, i, c.kind) !== null))
      this.drawGroundArt();
    this.applyMipmapFilter();
    this.select(this.selected);
    this.redraw();
  }

  /**
   * UPGRADE_BUILT / UPGRADE_SOLD from the event queue: the building changes `from` → `to` over `durationMs`. The
   * motion queue keeps ticking while `frame()` reports it busy.
   */
  changeLevel(cell: number, from: 0 | 1 | 2 | 3, to: 0 | 1 | 2 | 3, durationMs: number): void {
    // «Менше руху»: the stage changes at once and its tile lights up instead (island plan I-M3).
    const still = this.mode === 'reduced';
    this.diorama?.change(cell, from, to, still ? 0 : durationMs);
    if (durationMs > 0 && this.diorama !== null) {
      if (still) this.fx.flash(this.tile(cell), colorNumber('honey'), 0, TILE_FLASH_MS);
      else if (to > from) {
        this.fx.dust(this.buildingSpotOf(cell), 7, colorNumber('island-sand'), 0);
        // A third stage lights up: rings of honey around it as its star pops in (island plan I-M3).
        if (to === 3) {
          const at = this.buildingSpotOf(cell);
          const lit = { x: at.x, y: at.y - 10 * this.geo.unit };
          for (let k = 0; k < CROWN_RINGS; k++)
            this.fx.ring(
              lit,
              colorNumber('honey'),
              durationMs * BUILD_GROW_END + k * CROWN_STAGGER_MS,
              true,
              CROWN_RING_MS,
              12 * this.geo.unit,
            );
        }
      } else this.fx.dust(this.buildingSpotOf(cell), 5, colorNumber('line-strong'), durationMs / 2);
    }
    this.redraw();
  }

  /**
   * Money between players or with the bank (`null`), island plan I-M1: coins fly along an arc from the payer's token
   * (or the plaza) to the payee's (or the plaza, or `coinTarget`), the last one landing within `budgetMs`; `landed`
   * runs then. «Менше руху»: no flight, the payer's and the payee's places light up in turn. Nothing in «Без анімацій»
   * or with no time (a skip), and then `landed` runs at once.
   */
  payMoney(
    from: number | null,
    to: number | null,
    amount: number,
    budgetMs: number,
    landed?: () => void,
  ): void {
    if (this.mode === 'none' || budgetMs <= 0 || amount <= 0) {
      landed?.();
      return;
    }
    const a = this.moneyPoint(from, false);
    const b = this.moneyPoint(to, true);
    if (this.mode === 'reduced') {
      this.fx.ring(a, colorNumber('honey'), 0, false, TILE_FLASH_MS);
      this.fx.ring(b, colorNumber('honey'), TILE_FLASH_MS, false, TILE_FLASH_MS);
      landed?.();
    } else {
      // Re-audit r2 island 3 L2: a second payment in the same frame (pass-go salary and rent) waits a beat.
      const delay = this.paysThisFrame * COIN_OVERLAP_MS;
      this.paysThisFrame += 1;
      this.fx.coins(
        a,
        b,
        coinCount(amount, this.mode === 'fast'),
        budgetMs,
        landed,
        this.coinSize(),
        delay,
      );
    }
    this.wakeFrame();
  }

  /**
   * A cell got its owner (purchase, auction), island plan I-M1: the tile flashes in the owner's colour and dust rises;
   * with `group`, the cells of a completed group light up one after another.
   */
  propertyTaken(cell: number, player: number, group: readonly number[] = []): void {
    if (this.mode === 'none') return;
    const color = colorNumber(`player-${this.colourOf(player)}`);
    this.fx.flash(this.tile(cell), color, 0, PURCHASE_FLASH_MS);
    if (this.mode !== 'reduced') {
      this.fx.dust(this.buildingSpotOf(cell), 5, colorNumber('island-sand'));
      // The new owner's flag runs up its pole (I-T2's flag), from its foot.
      this.heldFlags.delete(cell);
      this.raising.set(cell, { elapsed: 0, waited: 0 });
      this.stepFlags(0);
    }
    // The wave goes over the rest of the group, after the bought cell's own flash.
    group
      .filter((c) => c !== cell)
      .forEach((c, k) =>
        this.fx.flash(
          this.tile(c),
          color,
          TILE_FLASH_MS + k * GROUP_WAVE_STAGGER_MS,
          PURCHASE_FLASH_MS,
        ),
      );
    this.wakeFrame();
  }

  /**
   * A token arrived on `cell` (island plan I-M6): the tile is outlined in its player's colour for ARRIVAL_OUTLINE_MS,
   * mine and others' turns alike. Not in «Без анімацій».
   */
  arrived(cell: number, player: number): void {
    this.markLanding(cell, player);
    if (this.mode === 'none') return;
    this.fx.outline(
      this.tile(cell),
      colorNumber(`player-${this.colourOf(player)}`),
      0,
      ARRIVAL_OUTLINE_MS,
    );
    // Island plan I-M2: a puff of dust where the token lands (motion: not in «Менше руху»).
    if (this.mode !== 'reduced') {
      this.fx.dust(
        this.spots.get(player) ?? this.cellCenter(cell),
        LAND_DUST,
        colorNumber('island-sand'),
      );
    }
    this.wakeFrame();
  }

  /**
   * A cell was mortgaged or redeemed (island plan I-M1 with I-T3's grey tile and lock): the tile flashes grey, or honey
   * on redemption, and a ring pops at the lock's spot. Not in «Без анімацій»; «Менше руху» keeps the flash only.
   */
  mortgageChanged(cell: number, mortgaged: boolean): void {
    if (this.mode === 'none') return;
    const color = colorNumber(mortgaged ? 'line-strong' : 'honey');
    this.fx.flash(this.tile(cell), color, 0, MORTGAGE_FLASH_MS);
    if (this.mode !== 'reduced') {
      const b = this.buildingSpotOf(cell);
      const u = this.geo.unit;
      // The lock's own centre and size (drawLock).
      const r = Math.max(6, 4.2 * u);
      this.fx.ring({ x: b.x - 5 * u, y: b.y - r }, color, 0, true, MORTGAGE_FLASH_MS, r * 1.2);
    }
    this.wakeFrame();
  }

  /** A player left (bankruptcy, surrender): the token squashes and melts over `durationMs`, then is gone. */
  playerLeft(player: number, durationMs: number): void {
    this.left.add(player);
    const g = this.tokens.get(player);
    if (g === undefined || !g.visible) return;
    stopMotionOf(g);
    // «Менше руху» fades without squashing (a fade is not motion).
    this.fx.melt(g, this.mode === 'none' ? 0 : durationMs, this.mode !== 'reduced');
    this.wakeFrame();
  }

  /**
   * A card move or the way to «Затримка» (island plan I-M7, island audit 3 H5): the token leaps from where it stands
   * onto `to` in one high arc and squashes, instead of walking the board or appearing there. «Менше руху» fades it in
   * on `to`; no time puts it there at once.
   */
  leap(player: number, to: number, durationMs: number): Playing {
    this.cellOf.set(player, to);
    this.leaveCrowd(player);
    const g = this.token(player);
    g.visible = true;
    stopMotionOf(g);
    g.alpha = 1;
    const land = this.landingSpot(player, to);
    const start = this.spots.get(player) ?? land;
    this.spots.set(player, land);
    this.tokenCells.set(player, to);
    this.makeRoom(player, to);
    const ms = this.mode === 'none' ? 0 : durationMs;
    // Island plan I-M2: the shadow waits on the landing spot, where the token is going to come down.
    const ground = this.groundOf(player);
    ground.position.set(land.x, land.y);
    ground.scale.set(1);
    let playing: Playing;
    if (this.mode === 'reduced') {
      g.position.set(land.x, land.y);
      playing = fadeIn(g, ms > 0 ? Math.max(ms, FADE_MS) : 0);
    } else playing = leapTo(g, start, land, ms, leapLift(start, land));
    this.markLanding(to, player);
    this.redraw();
    return playing;
  }

  /**
   * The match starts (island plan I-M7, island audit 3 M6): the shown tokens drop onto their spots one after another,
   * in seat order, within `durationMs`. «Менше руху» fades them in together.
   */
  dropTokens(durationMs: number): void {
    const shown = [...this.spots.keys()]
      .sort((a, b) => a - b)
      .flatMap((player) => {
        const g = this.tokens.get(player);
        const spot = this.spots.get(player);
        return g === undefined || spot === undefined || !g.visible ? [] : [{ g, spot }];
      });
    if (shown.length === 0 || this.mode === 'none' || durationMs <= 0) return;
    for (const { g, spot } of shown) {
      stopMotionOf(g);
      g.position.set(spot.x, spot.y);
    }
    if (this.mode === 'reduced') {
      for (const { g } of shown) fadeIn(g, Math.max(durationMs, FADE_MS));
    } else {
      // The slot (durations.ts) is one drop plus the stagger; ×0.7 and «Швидкі» scale both alike.
      const n = shown.length;
      const share = DROP_STAGGER_MS / (DROP_MS + (n - 1) * DROP_STAGGER_MS);
      const stagger = durationMs * share;
      const each = durationMs - (n - 1) * stagger;
      shown.forEach(({ g, spot }, k) =>
        leapTo(g, { x: spot.x, y: spot.y - DROP_LIFT }, spot, each, 0, true, k * stagger),
      );
    }
    this.redraw();
  }

  /**
   * A global event was drawn (island plan I-M7): rings run out from the plaza over the island. «Менше руху»: one ring
   * that does not grow.
   */
  globalWave(): void {
    if (this.mode === 'none') return;
    const c = this.geo.centre;
    let reach = 0;
    for (const q of this.geo.tiles)
      for (const p of q) reach = Math.max(reach, Math.hypot(p.x - c.x, p.y - c.y));
    const grow = this.mode !== 'reduced';
    const rings = grow ? WAVE_RINGS : 1;
    // A growing ring ends at 1.6 × its radius (effects.ts): the last one reaches the shore.
    const end = grow ? 1.6 : 1;
    for (let k = 0; k < rings; k++) {
      const radius = (reach * (k + 1)) / rings / end;
      this.fx.ring(c, colorNumber('honey'), k * WAVE_STAGGER_MS, grow, WAVE_RING_MS, radius);
    }
    this.wakeFrame();
  }

  /** The badge of the lasting global event on the plaza (the pack's `card.N.badge`); null takes it away. */
  setGlobalBadge(label: string | null): void {
    if (label === this.badgeText) return;
    this.badgeText = label;
    this.badge.show(label, badgeAnchor(this.geo.centre, this.geo.plaza));
    // Re-audit r5 i1 L3: the chips make way for the badge.
    this.layoutNames(this.namesBig);
    this.redraw();
  }

  /** The plaza badge's text, '' when none is shown (tests, e2e). */
  get globalBadge(): string {
    return this.badge.label;
  }

  /**
   * The match ended (island plan I-M7, island audit 3 M7): the camera goes to the winner's token and rings in their
   * colour pulse around it, behind the results' podium (redesign G5 owns the confetti). The whole island without a
   * winner on the board.
   */
  finale(player: number | null): void {
    const g = player === null ? undefined : this.tokens.get(player);
    if (player === null || g === undefined || !g.visible) {
      this.camera.overview();
      return;
    }
    this.focusToken(player);
    if (this.mode === 'none') return;
    const grow = this.mode !== 'reduced';
    const at = { x: g.x, y: g.y - 8 * PAWN * this.pawnSize(player) };
    const color = colorNumber(`player-${this.colourOf(player)}`);
    // Spec §25 З771, WCAG 2.3.1: three rings this large, one after another, flash over the limit; two do not.
    const large = FINALE_RING_R * this.cssPerWorldAtOverview() * ZOOM > FINALE_RING_MAX_CSS;
    const rings = grow ? FINALE_RINGS - (large ? 1 : 0) : 1;
    for (let k = 0; k < rings; k++)
      this.fx.ring(at, color, k * FINALE_STAGGER_MS, grow, FINALE_RING_MS, FINALE_RING_R);
    this.wakeFrame();
  }

  /** The queue has settled: flags still held down for a purchase that never played go up at once. */
  releaseFlags(): void {
    // Lost flags whose event never played go without motion; one going down keeps its cell's new flag held.
    this.lost.clear();
    const held = [...this.heldFlags].filter((cell) => !this.lowering.has(cell));
    if (held.length === 0) return;
    for (const cell of held) this.heldFlags.delete(cell);
    if (this.state !== null) this.render(this.state);
  }

  /**
   * Bankruptcy, surrender or a trade played (island plan I-M1): the flags of the cells their owners lost slide down
   * their poles and fade; a cell's new owner raises theirs after. Only in «Звичайні» and «Швидкі».
   */
  lowerFlags(): void {
    if (this.mode !== 'normal' && this.mode !== 'fast') return;
    if (this.lost.size === 0) {
      // The event played before the state that takes the cells: that state lowers them when it comes.
      this.lowerArmedMs = FLAG_WAIT_MS;
      return;
    }
    this.lowerArmedMs = 0;
    for (const [cell, owner] of this.lost) {
      const x = this.flagXs.get(cell);
      const top = this.flagTops.get(cell);
      if (x === undefined || top === undefined) continue;
      const ghost = new Container();
      ghost.label = `flag-down-${cell}`;
      const pole = new Graphics();
      drawPole(pole, x, top);
      const cloth = new Graphics();
      drawCloth(cloth, this.colourOf(owner));
      cloth.position.set(x, top);
      ghost.addChild(pole, cloth);
      this.flagLayer.addChild(ghost);
      this.lowering.set(cell, { g: ghost, elapsed: 0 });
    }
    this.lost.clear();
    this.wakeFrame();
  }

  /** Old flags going down: the cloth slides to the pole's foot (ease-in) and folds, the whole flag fades at the end. */
  private stepLowering(dtMs: number): boolean {
    this.lowerArmedMs = Math.max(0, this.lowerArmedMs - dtMs);
    for (const [cell, l] of this.lowering) {
      l.elapsed += dtMs;
      const k = Math.min(1, l.elapsed / FLAG_LOWER_MS);
      const [, cloth] = l.g.children;
      const top = this.flagTops.get(cell) ?? 0;
      if (cloth !== undefined) {
        cloth.y = top + k * k * FLAG_POLE * FLAG_SCALE;
        cloth.scale.y = 1 - 0.7 * k;
      }
      l.g.alpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      if (k < 1) continue;
      l.g.destroy({ children: true });
      this.lowering.delete(cell);
      // The cell's new owner (a creditor, a trade) raises theirs now.
      if (this.heldFlags.delete(cell)) {
        this.raising.set(cell, { elapsed: 0, waited: 0 });
        this.stepFlags(0);
      }
    }
    return this.lowering.size > 0 || this.lowerArmedMs > 0;
  }

  /** Skip, jump: running effects end now and their landings run. `land` false for a full state (welcome). */
  clearEffects(land = true): void {
    this.fx.clear(land);
    this.lost.clear();
    this.lowerArmedMs = 0;
    this.stepLowering(FLAG_LOWER_MS);
    this.stepFlags(FLAG_RAISE_MS);
    this.releaseFlags();
    this.redraw();
  }

  /**
   * Redesign G1: where coins paid to `player` land instead of its token (its money in the HUD), in canvas px; null
   * for the token. The point is read when a payment starts.
   */
  setCoinTarget(target: ((player: number) => Point | null) | null): void {
    this.coinTarget = target;
  }

  /** Live pooled effect objects (tests, bench). */
  get effectParticles(): number {
    return this.fx.particles;
  }

  /** The token of `player` (null = the bank's plaza) as a payer or a payee, in world px. */
  private moneyPoint(player: number | null, payee: boolean): Point {
    if (player === null) return this.geo.centre;
    const screen = payee ? this.coinTarget?.(player) : null;
    if (screen !== null && screen !== undefined) {
      const k = this.world.scale.x;
      return { x: (screen.x - this.world.x) / k, y: (screen.y - this.world.y) / k };
    }
    const g = this.tokens.get(player);
    // Re-audit r5 i3 L6: a player who left pays from the plaza, not from the token melting away.
    if (g === undefined || !g.visible || this.left.has(player)) return this.geo.centre;
    // From the pawn's chest, not its feet.
    return { x: g.x, y: g.y - 8 * PAWN * this.pawnSize(player) };
  }

  private tile(cell: number): readonly Point[] {
    return this.geo.tiles[cell] ?? [];
  }

  /** Effects started outside the motion queue's frames still get theirs: the first one is drawn now. */
  private wakeFrame(): void {
    this.redraw();
  }

  /** Puts every token on its cell (players not in the map leave the board); running hops are cut short. */
  placeTokens(positions: ReadonlyMap<number, number>): void {
    if (positions !== this.cellOf) {
      this.cellOf.clear();
      for (const [player, cell] of positions) {
        this.cellOf.set(player, cell);
        // Back on the board after their leaving had played (a replay going back, З790).
        this.left.delete(player);
      }
    }
    for (const g of this.tokens.values()) stopMotionOf(g);
    this.spots.clear();
    this.tokenCells.clear();
    const sizes = new Map([...this.tokens.keys()].map((p) => [p, this.pawnSize(p)]));
    this.crowd.clear();
    const byCell = new Map<number, number[]>();
    for (const [player, cell] of [...positions].sort((a, b) => a[0] - b[0])) {
      byCell.set(cell, [...(byCell.get(cell) ?? []), player]);
    }
    for (const [cell, players] of byCell) {
      this.frontFirst(players).forEach((player, k) => {
        if (players.length > 1) this.crowd.set(player, { k, n: players.length });
        this.spots.set(player, this.tokenSpot(cell, k, players.length));
        this.tokenCells.set(player, cell);
      });
    }
    for (const [player, was] of sizes) if (was !== this.pawnSize(player)) this.redrawPawn(player);
    for (const [player, spot] of this.spots) {
      const g = this.token(player);
      g.position.set(spot.x, spot.y);
      // The lower one on the screen stands in front.
      g.zIndex = spot.y;
      g.alpha = 1;
      g.visible = true;
      const ground = this.groundOf(player);
      ground.position.set(spot.x, spot.y);
      ground.scale.set(1);
    }
    for (const [player, g] of this.tokens) if (!this.spots.has(player)) g.visible = false;
    this.syncGrounds();
    // Names keep off the tokens where they stand now, and a small board's «Назви» follow the viewer (re-audit r5 i1 M1).
    this.layoutNames(this.namesBig);
    this.redraw();
  }

  /**
   * Hops a token forward from `from` to `to` in `durationMs` (#88), then lands it on `to` with a squash when `landing`
   * is set. «Швидкі» group long moves into fewer hops; «Менше руху» fades the token in on `to` instead (#90). The next
   * placeTokens or hop of the same token cuts it short. The caller's frame source must be running.
   */
  hop(
    player: number,
    from: number,
    to: number,
    durationMs: number,
    landing = true,
    mode: MotionMode = 'normal',
    onHop?: (index: number, pan: number) => void,
    onLand?: (pan: number) => void,
  ): Playing {
    this.cellOf.set(player, to);
    this.leaveCrowd(player);
    const g = this.token(player);
    g.visible = true;
    dropMotionOf(g);
    g.alpha = 1;
    const path = forwardPath(from, to);
    const land = this.landingSpot(player, to);
    const start = this.spots.get(player) ?? this.tokenSpot(from, 0, 1);
    // The moving token draws over the tokens it lands among (the layer sorts by depth, placeTokens).
    this.token(player).zIndex = Number.MAX_SAFE_INTEGER;
    this.spots.set(player, land);
    this.tokenCells.set(player, to);
    const points = [
      start,
      ...path.slice(1, -1).map((c) => this.tokenSpot(c, 0, 1)),
      ...(path.length > 1 ? [land] : []),
    ];
    const ground = this.groundOf(player);
    ground.visible = true;
    ground.alpha = 1;
    if (mode === 'reduced') {
      stopMotionOf(g);
      this.makeRoom(player, to);
      g.position.set(land.x, land.y);
      ground.position.set(land.x, land.y);
      ground.scale.set(1);
      // Like the hop path, which never reaches its landing with no time (a skip's flush).
      if (durationMs > 0) this.arrived(to, player);
      // Never shorter than FADE_MS (item 3), also on others' turns (×0.7) and while the queue catches up.
      const playing = fadeIn(g, durationMs > 0 ? Math.max(durationMs, FADE_MS) : 0);
      this.redraw();
      return playing;
    }
    const playing = hopAlong(
      g,
      points.length > 1 ? points : [land],
      durationMs,
      landing,
      // «Швидкі»: a visible hop never takes less than MIN_HOP_MS (item 2), so a shorter slot makes fewer hops.
      mode === 'fast'
        ? Math.min(
            visibleHops(path.length - 1, mode),
            Math.max(1, Math.floor(durationMs / MIN_HOP_MS)),
          )
        : path.length - 1,
      onHop === undefined
        ? undefined
        : (index) => {
            // Screen position (the token sits in the camera-transformed world), clamped to the stereo field.
            const half = this.app.screen.width / 2;
            const x = g.getGlobalPosition().x;
            onHop(index, Math.max(-1, Math.min(1, (x - half) / half)));
          },
      () => {
        this.makeRoom(player, to);
        this.arrived(to, player);
        if (onLand === undefined) return;
        const half = this.app.screen.width / 2;
        const x = g.getGlobalPosition().x;
        onLand(Math.max(-1, Math.min(1, (x - half) / half)));
      },
      { ground, liftGain: this.hopLiftGain() },
    );
    this.redraw();
    return playing;
  }

  /** Re-audit r2 island 3 M2: a coin's scale so it is at least COIN_MIN_CSS wide on screen at the camera's aim. */
  private coinSize(): number {
    const look = this.camera.look.zoom;
    const scale = this.camera.transform().scale * (this.camera.aim.zoom / (look > 0 ? look : 1));
    const cssPerWorld = scale * this.display;
    if (!(cssPerWorld > 0)) return 1;
    return Math.min(COIN_MAX_GAIN, Math.max(1, COIN_MIN_CSS / (2 * COIN_R * cssPerWorld)));
  }

  /**
   * Re-audit r2 u4 H4: the dice keep one size on screen, DIE_PX canvas px, but a phone held sideways shows the whole
   * island small, so two dice and the sum came out bigger than the island and lay over the players' rail. They are
   * at most DICE_PER_STEP cell steps of the overview on the page, and never under the readable floor
   * (MIN_DIE_CSS_PX, MIN_SUM_CSS_PX). 1 where the island is big enough.
   */
  private diceGain(): number {
    const dieCss = DIE_PX * this.display;
    if (!(dieCss > 0)) return 1;
    const stepCss = this.geo.cellLength * this.cssPerWorldAtOverview();
    if (!(stepCss > 0)) return 1;
    const floor = Math.max(MIN_DIE_CSS_PX / dieCss, MIN_SUM_CSS_PX / (SUM_FONT_PX * this.display));
    return Math.min(
      1,
      MAX_DIE_CSS_PX / dieCss,
      Math.max(floor, (DICE_PER_STEP * stepCss) / dieCss),
    );
  }

  /** A die's size on the page, in CSS px (dev hook for e2e). */
  get diceCss(): number {
    return DIE_PX * this.display * this.diceGain();
  }

  /** Re-audit r2 H18: CSS px on screen per world px at the overview (zoom 1), safe area and inset included. */
  private cssPerWorldAtOverview(): number {
    const zoom = Math.max(1, this.camera.look.zoom);
    return (this.camera.transform().scale / zoom) * this.display;
  }

  /**
   * Island plan I-M2: how much higher a hop goes so that it rises at least HOP_LIFT_MIN_CSS on screen, at the zoom
   * the camera is heading to (a phone's overview shows the board small).
   */
  private hopLiftGain(): number {
    const look = this.camera.look.zoom;
    const scale = this.camera.transform().scale * (this.camera.aim.zoom / (look > 0 ? look : 1));
    const cssPerWorld = scale * this.display;
    if (!(cssPerWorld > 0)) return 1;
    return Math.min(HOP_LIFT_MAX_GAIN, Math.max(1, HOP_LIFT_MIN_CSS / (HOP_LIFT * cssPerWorld)));
  }

  /** A token's ground follows whether the token shows (a melting token takes its shadow with it). */
  private syncGrounds(): void {
    for (const [player, ground] of this.grounds) {
      const g = this.tokens.get(player);
      ground.visible = g?.visible === true;
      ground.alpha = g?.alpha ?? 0;
    }
  }

  private groundOf(player: number): Graphics {
    let g = this.grounds.get(player);
    if (g === undefined) {
      g = new Graphics();
      // The ring passes Pixi's 400-vertex «auto» batching limit on a big board: keep it in the batch (one draw).
      g.context.batchMode = 'batch';
      g.label = `ground-${player}`;
      this.drawGround(g, player);
      this.grounds.set(player, g);
      this.groundLayer.addChild(g);
      if (player === this.activePlayer) this.life.setToken(this.tokens.get(player) ?? null, g);
    }
    return g;
  }

  /** A soft shadow away from the light (from the left); the ring in the player's colour while it is their turn. */
  private drawGround(g: Graphics, player: number): void {
    const s = this.geo.unit * PAWN * this.pawnSize(player);
    g.clear()
      .ellipse(0.8 * s, 0.5 * s, 5.6 * s, 2.6 * s)
      .fill({ color: colorNumber('ink'), alpha: 0.3 });
    if (player !== this.activePlayer) return;
    g.ellipse(0, 0, 7.4 * s, 3.6 * s)
      .stroke({ width: 1.6 * s, color: colorNumber('focus-inner'), alpha: 0.9 })
      .ellipse(0, 0, 7.4 * s, 3.6 * s)
      .stroke({ width: 0.9 * s, color: colorNumber(`player-${this.colourOf(player)}`) });
  }

  private cellCenter(i: number): Point {
    return this.geo.cells[i] ?? { x: 0, y: 0 };
  }

  /** A pawn's size over the figure's own: the board's gain, less where several share a cell (spots.ts). */
  private pawnSize(player: number): number {
    const c = this.crowd.get(player);
    return c === undefined ? this.gain : tokenSize(c.k, c.n, this.gain);
  }

  private redrawPawn(player: number): void {
    const [g, ground] = [this.tokens.get(player), this.grounds.get(player)];
    if (g !== undefined) this.drawToken(g, player);
    if (ground !== undefined) this.drawGround(ground, player);
  }

  /** The players on one cell, the viewer first: their own token stands in front of the others. */
  private frontFirst(players: readonly number[]): readonly number[] {
    return [...players].sort(
      (a, b) => Number(b === this.viewer) - Number(a === this.viewer) || a - b,
    );
  }

  /** Who stands on `cell` once `player` is there too, the front one first. */
  private sharing(player: number, cell: number): readonly number[] {
    const others = [...this.cellOf]
      .filter(([p, c]) => c === cell && p !== player && !this.left.has(p))
      .map(([p]) => p)
      .filter((p) => this.tokens.get(p)?.visible === true);
    return this.frontFirst([player, ...others]);
  }

  /** Where `player` lands on `cell`: beside the tokens already there, not on top of them. */
  private landingSpot(player: number, cell: number): Point {
    const players = this.sharing(player, cell);
    return this.tokenSpot(cell, players.indexOf(player), players.length);
  }

  /**
   * `player` lands on `cell`: the tokens there step aside now, not when the queue settles after the rent and the
   * cards. The landing token is on its spot already (`landingSpot`) or on the way to it.
   */
  private makeRoom(player: number, cell: number): void {
    const players = this.sharing(player, cell);
    if (players.length < 2) return;
    players.forEach((p, k) => {
      const spot = this.tokenSpot(cell, k, players.length);
      this.crowd.set(p, { k, n: players.length });
      this.redrawPawn(p);
      const g = this.token(p);
      g.zIndex = spot.y;
      if (p === player) return;
      this.spots.set(p, spot);
      g.position.set(spot.x, spot.y);
      this.groundOf(p).position.set(spot.x, spot.y);
    });
  }

  /** A token sets off: it has its full size again. */
  private leaveCrowd(player: number): void {
    const was = this.pawnSize(player);
    if (this.crowd.delete(player) && was !== this.pawnSize(player)) this.redrawPawn(player);
  }

  /** Tokens stand towards the tile's inner edge (the road), several of them side by side (spots.ts). */
  private tokenSpot(cell: number, k: number, n: number): Point {
    const top = this.shapes[cell]?.top ?? this.geo.tiles[cell];
    if (top === undefined) return this.cellCenter(cell);
    return tokenSpot(top, k, n, PAWN_WIDTH * PAWN * this.geo.unit * tokenSize(n - 1, n, this.gain));
  }

  /** Ground point of a cell's building, towards the tile's outer edge (spots.ts). */
  private buildingSpotOf(i: number): Point {
    const top = this.shapes[i]?.top;
    return top === undefined ? this.cellCenter(i) : buildingSpot(top);
  }

  /** The pack's own centre piece and corner ornaments; its water and ground colours go into the island itself. */
  private drawEnvironment(
    env: SkinManifest['environment'],
    texture: (id: string) => Texture | undefined,
  ): void {
    this.dropSkinLife();
    for (const c of this.env.removeChildren()) c.destroy();
    if (env === undefined) return;
    const { width, height } = this.app.screen;
    const xs = this.geo.road.map((p) => p.x);
    const ys = this.geo.road.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const centre = texture(env.centre);
    if (centre !== undefined) {
      const s = new Sprite(centre);
      s.label = 'env-centre';
      s.anchor.set(0.5, 0.75);
      s.width = (x1 - x0) * 0.32;
      s.scale.y = s.scale.x;
      s.position.set((x0 + x1) / 2, (y0 + y1) / 2 + (y1 - y0) * 0.08);
      this.env.addChild(s);
    }
    const ornament = texture(env.ornament);
    if (ornament !== undefined) {
      const spots: readonly (readonly [number, number])[] = [
        [0.07, 0.08],
        [0.9, 0.1],
        [0.06, 0.9],
        [0.92, 0.9],
      ];
      for (const [fx, fy] of spots) {
        const o = new Sprite(ornament);
        o.label = 'env-ornament';
        o.anchor.set(0.5);
        o.width = width * 0.07;
        o.scale.y = o.scale.x;
        o.position.set(width * fx, height * fy);
        this.env.addChild(o);
      }
    }
  }

  /** Water, the island with its cliff, the plaza and a tile per cell, far tiles first. */
  private drawBase(
    g: Graphics,
    groups?: SkinManifest['groups'],
    env?: SkinManifest['environment'],
  ): void {
    const geo = this.geo;
    const u = geo.unit;
    const { width, height } = this.app.screen;
    const water = env === undefined ? colorNumber('island-water') : hexNumber(env.water);
    // Island plan I-V2: the land a little more saturated than its token or pack colour.
    const land = (c: number): number => saturate(c, LAND_SATURATION);
    const sand = land(env === undefined ? colorNumber('island-sand') : hexNumber(env.shore));
    const cliff = land(
      // A pack with its own board has a darker, stony shore face (Z19: the shore differs between skins).
      env === undefined
        ? colorNumber('island-cliff')
        : mix(hexNumber(env.shore), colorNumber('ink'), 0.5),
    );
    const tones = waterTones(water, sand, colorNumber('card'), colorNumber('ink'));
    const pal: Palette = {
      deep:
        env === undefined ? colorNumber('island-water-deep') : mix(water, colorNumber('ink'), 0.82),
      sand,
      cliff,
      plaza: land(env === undefined ? colorNumber('road') : hexNumber(env.ground)),
      meadow: land(colorNumber('island-meadow')),
    };
    // The camera never shows past the canvas edges, so the water is the canvas itself; the page around the canvas
    // takes its open water too (no band of another colour beside it on desktop).
    this.app.renderer.background.color = tones.deep;
    this.setWater(tones.deep);
    const sky = env?.surround === 'sky';
    const deep = env?.surround === 'deep';
    if (sky) drawSky(g, geo, width, height, tones, colorNumber('card'));
    else if (deep) drawDeep(g, geo, width, height, tones, colorNumber('card'));
    else drawWater(g, geo, width, height, tones);
    this.life.setWater(
      geo.shoal[0] ?? geo.shadow,
      width,
      height,
      u,
      {
        ripple: sky || deep ? colorNumber('card') : tones.ripple,
        foam: colorNumber('card'),
        smoke: colorNumber('card'),
        gull: colorNumber(sky || deep ? 'card' : 'ink'),
      },
      [geo.shore, geo.cliff],
      geo.shoal[geo.shoal.length - 1] ?? [],
      sky,
      deep,
    );
    this.life.setScreen(this.cssPerWorldAtOverview());
    const face = mix(cliff, colorNumber('ink'), 0.8);
    g.poly(flat(geo.cliff), true).fill({ color: face });
    drawCliff(g, geo, shade(face, 1.12), mix(face, colorNumber('ink'), 0.62));
    g.poly(flat(geo.shore), true)
      .fill({ color: pal.sand })
      .stroke({ width: Math.max(1, 0.6 * u), color: pal.cliff, join: 'round' });
    g.poly(flat(geo.band), true).fill({ color: mix(pal.sand, pal.cliff, 0.8) });
    g.poly(flat(geo.plaza), true)
      .fill({ color: pal.plaza })
      .stroke({ width: Math.max(1, 0.4 * u), color: mix(pal.sand, pal.cliff, 0.5) });
    for (const c of this.fair.removeChildren()) c.destroy();
    if (env === undefined) {
      // Meadow tufts along the plaza's edge; the middle stays sand (not a green board).
      for (let k = 0; k < geo.plaza.length; k += 9) {
        const p = geo.plaza[k] as Point;
        g.ellipse(p.x, p.y, 7 * u, 3.5 * u).fill({ color: pal.meadow, alpha: 0.75 });
      }
      this.drawPlaza(g, pal);
    }
    this.shapes = tileShapes(geo, this.config);
    this.drawHighlightLayers();
    drawTiles(g, geo, this.config, groups);
  }

  /** The fair plaza of the base board: a well and three tents (B01); no deck and no dice lie on the board. */
  private drawPlaza(g: Graphics, pal: Palette): void {
    const { x, y } = this.geo.centre;
    const u = this.geo.unit;
    if (this.pieces !== null) {
      const s = new Sprite(this.pieces.fair);
      s.label = 'fair';
      s.anchor.set(FAIR.anchorX, FAIR.anchorY);
      s.scale.set((FAIR.width * u) / this.pieces.fair.width);
      s.position.set(x, y + 6 * u);
      this.fair.addChild(s);
      return;
    }
    const wood = colorNumber('line-strong');
    // Island plan I-V3: the fair stands on a raised round table, its edge lit from the left like the cliff.
    const table = 2.4 * u;
    g.ellipse(x + 2 * u, y + 6 * u + table * 1.4, 47 * u, 24.5 * u).fill({
      color: pal.cliff,
      alpha: 0.35,
    });
    g.ellipse(x, y + 6 * u + table, 46 * u, 24 * u).fill({
      color: mix(pal.cliff, colorNumber('ink'), 0.85),
    });
    g.ellipse(x, y + 6 * u, 46 * u, 24 * u)
      .fill({ color: pal.sand })
      .stroke({ width: Math.max(1, 0.5 * u), color: pal.cliff });
    const tents: readonly (readonly [number, number, string])[] = [
      [-26, -2, 'honey'],
      [24, -4, 'primary'],
      [0, 14, 'honey'],
    ];
    const well = (): void => {
      g.ellipse(x, y + 4 * u, 7 * u, 3.6 * u).fill({ color: wood });
      g.ellipse(x, y + 2.4 * u, 5 * u, 2.4 * u).fill({ color: pal.deep });
      g.moveTo(x - 6 * u, y + 2 * u)
        .lineTo(x - 6 * u, y - 8 * u)
        .moveTo(x + 6 * u, y + 2 * u)
        .lineTo(x + 6 * u, y - 8 * u)
        .stroke({ width: Math.max(1, 1.2 * u), color: wood });
      g.poly([x - 8 * u, y - 8 * u, x, y - 13 * u, x + 8 * u, y - 8 * u], true).fill({
        color: colorNumber('primary'),
      });
    };
    const tent = (ox: number, oy: number, roof: string): void => {
      const x0 = x + ox * u;
      const y0 = y + oy * u;
      const w = 8 * u;
      g.rect(x0 - w, y0 - 5 * u, 2 * w, 5 * u)
        .fill({ color: colorNumber('card') })
        .stroke({ width: Math.max(0.8, 0.3 * u), color: wood });
      g.poly([x0 - w - 1.5 * u, y0 - 5 * u, x0, y0 - 11 * u, x0 + w + 1.5 * u, y0 - 5 * u], true)
        .fill({ color: colorNumber(roof) })
        .stroke({ width: Math.max(0.8, 0.3 * u), color: wood });
    };
    // Far to near, so a nearer tent overlaps the well.
    for (const [ox, oy, roof] of tents.slice(0, 2)) tent(ox, oy, roof);
    well();
    const near = tents[2];
    if (near !== undefined) tent(near[0], near[1], near[2]);
  }

  /** An icon on every cell that has no building of its own: corners, events, taxes; all cells before a pack loads. */
  private drawIcons(): void {
    for (const c of this.icons.removeChildren()) c.destroy();
    const size = 9 * this.geo.unit;
    let infra = 0;
    // The band's colours, so a cell's icon matches its band.
    const colors = bandColors(
      this.config,
      this.skin === null ? undefined : (skinGroups(this.skin) ?? undefined),
    );
    this.config.board.forEach((def, i) => {
      const nth = def.kind === 'infra' ? infra++ : 0;
      const built = this.diorama !== null && (def.kind === 'property' || def.kind === 'infra');
      if (built) return;
      const name = cellIcon(
        def.kind,
        def.kind === 'property' ? def.group : null,
        nth,
        this.skin?.id,
      );
      const color = colors[i] ?? null;
      const p = this.cellCenter(i);
      const plaque = cornerPlaque(def.kind);
      const sign = this.skin === null ? null : cornerPiece(this.skin.id, def.kind);
      const thing = this.skin === null ? null : cellPiece(this.skin.id, def.kind);
      const picture = sign ?? thing;
      const own = this.skin === null ? null : packSign(this.skin, i, def.kind);
      const texture =
        picture !== null
          ? this.pieces?.texture(picture)
          : own !== null
            ? this.skinTexture?.(own)
            : undefined;
      if (texture !== undefined) {
        const s = new Sprite(texture);
        const width = plaque === null ? CELL_PIECE : CORNER_PIECE / CORNER_PLAQUE_SHARE;
        s.anchor.set(CORNER_ANCHOR.x, CORNER_ANCHOR.y);
        s.scale.set((width * this.geo.unit * this.gain) / s.texture.width);
        s.position.set(p.x, p.y);
        this.icons.addChild(s);
        return;
      }
      if (plaque !== null) {
        // Island plan I-V3: a corner stands out, its sign bigger and cream on a raised plaque of its own colour.
        const big = size * CORNER_SIGN;
        this.icons.addChild(drawPlaque(p, big, this.geo.unit, colorNumber(plaque)));
        const icon = new Graphics().svg(iconSvg(name, colorNumber('card')));
        icon.scale.set((big * 0.72) / 24);
        icon.position.set(p.x - big * 0.36, p.y - big * 0.36 - 0.6 * this.geo.unit);
        this.icons.addChild(icon);
        return;
      }
      const icon = new Graphics().svg(iconSvg(name, color ?? colorNumber('infra')));
      icon.scale.set(size / 24);
      icon.position.set(p.x - size / 2, p.y - size / 2);
      this.icons.addChild(icon);
    });
    // Far to near: a sign standing on a nearer tile covers the one behind it.
    this.icons.children.sort((a, b) => a.y - b.y);
    drawBandSigns(this.icons, this.geo, this.config, this.skin?.id);
  }

  /** A lock badge (mortgage) centred on `p`, over the buildings. */
  private drawLock(p: Point, u: number): void {
    const f = this.badges;
    const r = Math.max(6, 4.2 * u);
    const ink = colorNumber('ink');
    f.circle(p.x, p.y - r, r)
      .fill({ color: colorNumber('card') })
      .stroke({ width: 1.4, color: ink });
    f.roundRect(p.x - r * 0.45, p.y - r * 1.05, r * 0.9, r * 0.7, r * 0.12).fill({ color: ink });
    f.moveTo(p.x - r * 0.28, p.y - r * 1.05)
      .arc(p.x, p.y - r * 1.05, r * 0.28, Math.PI, 0)
      .stroke({
        width: Math.max(1, r * 0.16),
        color: ink,
      });
  }

  private drawMarks(c: CellView): void {
    const u = this.geo.unit;
    const shape = this.shapes[c.index];
    if (c.mortgaged && shape !== undefined) {
      // Mortgage (island audit H8): the tile has faded to grey (render) and a lock badge stands on its building's
      // plot, left of the flag pole, instead of the hatching that was the loudest mark on the board. Not colour alone:
      // the lock carries it.
      const b = buildingSpot(shape.top);
      this.drawLock({ x: b.x - 5 * u, y: b.y }, u);
    }
    if (c.level > 0 && shape?.band) {
      // Level pips (island audit H4): three slots, the built ones filled, in the band or the inner strip, whichever is
      // nearer the viewer: the building stands over the far one.
      const { centres, radius } = levelPips(pipEdge(shape.top, shape.band));
      const pips = this.badges;
      centres.forEach((q, l) => {
        pips.circle(q.x, q.y, radius);
        if (l < c.level) pips.fill({ color: colorNumber('card') });
        pips.stroke({
          width: Math.max(0.8, radius * 0.4),
          color: colorNumber('ink'),
          alpha: l < c.level ? 0.9 : 0.45,
        });
      });
    }
    if (c.owner !== null && shape !== undefined && !this.flagless.has(c.index)) {
      const foot = flagSpot(shape.top);
      const ox = foot.x - FLAG_SCALE;
      const oy = foot.y - FLAG_POLE * FLAG_SCALE;
      const { pole, cloth } = this.flagParts(c.index);
      drawPole(pole, ox + FLAG_SCALE, oy);
      pole.visible = true;
      // The cloth hangs from the pole's top (its origin), so the life layer can sway it there.
      drawCloth(cloth, this.colourOf(c.owner));
      cloth.position.set(ox + FLAG_SCALE, oy);
      this.flagTops.set(c.index, oy);
      this.flagXs.set(c.index, ox + FLAG_SCALE);
      // Straight until the life layer sways it: a cloth hidden mid-sway may come back with life off.
      cloth.skew.x = 0;
      cloth.scale.x = 1;
      // Held down until its purchase plays (render), unless it is already going up.
      cloth.visible = !this.heldFlags.has(c.index) || this.raising.has(c.index);
    }
  }

  /**
   * A cell's flag: its pole and, over it, its cloth. Small separate pieces batch with the tokens; the cloth sways with
   * the life layer (I-M5).
   */
  private flagParts(cell: number): { readonly pole: Graphics; readonly cloth: Graphics } {
    let cloth = this.flagCloths.get(cell);
    let pole = this.flagPoles.get(cell);
    if (cloth === undefined || pole === undefined) {
      pole = new Graphics();
      cloth = new Graphics();
      pole.label = `flag-pole-${cell}`;
      cloth.label = `flag-${cell}`;
      this.flagPoles.set(cell, pole);
      this.flagCloths.set(cell, cloth);
      this.flagLayer.addChild(pole, cloth);
    }
    return { pole, cloth };
  }

  /** A pawn figurine on a base in the player's colour (B01, D182), its feet at the origin. */
  private token(player: number): Graphics {
    let g = this.tokens.get(player);
    if (g === undefined) {
      g = new Graphics();
      // My token's flag takes a phone-size token past the 400-vertex «auto» batching limit (island plan I-M2).
      g.context.batchMode = 'batch';
      this.drawToken(g, player);
      g.label = `token-${player}`;
      this.tokens.set(player, g);
      this.tokenLayer.addChild(g);
      if (player === this.activePlayer) this.life.setToken(g, this.grounds.get(player) ?? null);
    }
    return g;
  }

  /**
   * Island plan I-M2: «my token» carries a small flag of the viewer's own shape (the one on their tiles), stuck in the
   * back of its base, so it is mine by shape, not only by colour.
   */
  private drawMine(g: Graphics, player: number, s: number): void {
    const k = 0.7 * s;
    const [x0, y0] = [4.4 * s, -0.4 * s];
    const top = -19 * s;
    const seat = colorNumber(`player-${this.colourOf(player)}`);
    // A light edge first, so the pole and flag read against the figure and the ownership flags around.
    const shape = flagShape(this.colourOf(player)).flatMap((q) => [
      x0 + (q.x - 1) * k,
      top + q.y * k,
    ]);
    g.moveTo(x0, y0)
      .lineTo(x0, top)
      .stroke({ width: Math.max(2, 1.3 * s), color: colorNumber('focus-inner') })
      .poly(shape, true)
      .stroke({ width: Math.max(2, 1.2 * s), color: colorNumber('focus-inner') })
      .moveTo(x0, y0)
      .lineTo(x0, top)
      .stroke({ width: Math.max(1, 0.5 * s), color: colorNumber('ink') })
      .poly(shape, true)
      .fill({ color: seat })
      .stroke({ width: Math.max(1, 0.35 * s), color: clayEdge(seat) });
  }

  /**
   * The base always in the seat's colour (D170); the figure in the pawn colour the player wears, and the figure of
   * their pawn set if they wear one (issue 112).
   */
  private drawToken(g: Graphics, player: number): void {
    const s = this.geo.unit * PAWN * this.pawnSize(player);
    const look = this.looks.get(player);
    const seat = colorNumber(`player-${this.colourOf(player)}`);
    const fill = colorNumber(look?.pawn ?? `player-${this.colourOf(player)}`);
    // Island plan I-V1: clay figurines, outlined in a dark tone of their own colour (not black), lit from the left.
    const ink = { width: Math.max(1, 0.45 * s), color: clayEdge(fill) };
    if (this.pieces !== null) {
      g.clear();
      drawPawnPiece(g, this.pieces, 'pawns-base', seat, s);
      drawPawnPiece(
        g,
        this.pieces,
        pawnPiece(look?.pawnSet ?? null, this.colourOf(player)),
        fill,
        s,
      );
      if (player === this.viewer) this.drawMine(g, player, s);
      return;
    }
    g.clear()
      .ellipse(0, 0, 5 * s, 2.6 * s)
      .fill({ color: seat })
      .stroke({ ...ink, color: clayEdge(seat) })
      .ellipse(1.2 * s, 0.5 * s, 3.4 * s, 1.5 * s)
      .fill({ color: clayEdge(seat), alpha: 0.35 });
    if (
      look?.pawnSet != null &&
      drawSetFigure(g, look.pawnSet, this.colourOf(player), s, { fill, ink })
    ) {
      if (player === this.viewer) this.drawMine(g, player, s);
      return;
    }
    g.moveTo(-3.2 * s, -1 * s)
      .quadraticCurveTo(-3.6 * s, -10 * s, 0, -11 * s)
      .quadraticCurveTo(3.6 * s, -10 * s, 3.2 * s, -1 * s)
      .closePath()
      .fill({ color: fill })
      .stroke(ink)
      .moveTo(0.6 * s, -1.2 * s)
      .quadraticCurveTo(3.2 * s, -9 * s, 0.4 * s, -10.6 * s)
      .quadraticCurveTo(2.9 * s, -6 * s, 2.9 * s, -1.2 * s)
      .closePath()
      .fill({ color: clayEdge(fill), alpha: 0.4 })
      .circle(0, -13.5 * s, 3.2 * s)
      .fill({ color: fill })
      .stroke(ink)
      .circle(0.9 * s, -13.1 * s, 2.2 * s)
      .fill({ color: clayEdge(fill), alpha: 0.25 })
      .ellipse(-1.1 * s, -14.6 * s, 1 * s, 0.7 * s)
      .fill({ color: colorNumber('focus-inner'), alpha: 0.6 });
    if (player === this.viewer) this.drawMine(g, player, s);
  }
}
