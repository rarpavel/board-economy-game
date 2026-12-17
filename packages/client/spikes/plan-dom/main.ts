/**
 * Spike #10: PixiJS board + «План» DOM layer side by side. Run: pnpm --filter @rollisle/client spike:plan
 * Findings: docs/adr/0006-plan-dom-layer.md. Not production code: no engine, scripted dice, fixed players.
 * Journal lines here are placeholders, not texts-v1 copy; do not reuse them.
 */
// Loads every browser extension now instead of lazily inside app.init(), so they can be removed below.
import 'pixi.js/browser';
import {
  AccessibilitySystem,
  Application,
  CanvasRenderer,
  Container,
  Graphics,
  Text,
  WebGLRenderer,
  WebGPURenderer,
  extensions,
} from 'pixi.js';
import { CELL_A11Y_UK, cellA11yLabel, type CellA11yInput } from '../../src/plan/cellLabel.ts';
import { mountPlanLayer, type PlanAction } from '../../src/plan/planLayer.ts';
import { CELLS, JAIL_TERM, OWNERS, SCRIPTED_ROLLS, STAGES, START_AMOUNT } from './data.ts';

// Finding F2 (ADR 0006): PixiJS's own AccessibilitySystem adds a focusable red <button> to <body>
// on phones and tablets, and its own overlay on Tab for containers marked accessible. The «План»
// layer replaces it, so drop it. app.init() registers it lazily (dynamic import of pixi.js/browser)
// and extensions.remove() only drops what a loaded renderer has registered, so both are loaded first.
// ?pixiA11y=1 keeps the system to reproduce the problem.
const keepPixiA11y = new URLSearchParams(location.search).has('pixiA11y');
if (!keepPixiA11y) {
  for (const renderer of [WebGLRenderer, WebGPURenderer, CanvasRenderer]) {
    if (typeof renderer !== 'function') throw new Error('PixiJS renderer module not loaded');
  }
  extensions.remove(AccessibilitySystem);
}

interface Player {
  readonly nick: string;
  /** How the name is read in "here" lists: the viewer is «ти». */
  readonly here: string;
  readonly color: number;
  position: number;
}

const players: Player[] = [
  { nick: 'Ти', here: 'ти', color: 0x2f6fde, position: 0 },
  { nick: 'Оля', here: 'Оля', color: 0xd9822b, position: 0 },
];
let current = 0;
let rolled = false;
let rollIndex = 0;
const journal: string[] = ['Партія почалась. Твій хід.'];

function cellInput(index: number): CellA11yInput {
  const cell = CELLS[index];
  if (cell === undefined) throw new Error(`no cell ${index}`);
  const owner = OWNERS.get(index);
  const ownable = cell.kind === 'property' || cell.kind === 'infra';
  return {
    index,
    name: cell.name,
    kind: cell.kind,
    ...(cell.group !== undefined ? { groupName: cell.group } : {}),
    ...(cell.kind === 'start' ? { startAmount: START_AMOUNT } : {}),
    ...(cell.kind === 'goToJail' ? { jailTerm: JAIL_TERM } : {}),
    ...(ownable
      ? {
          ownership:
            owner === undefined
              ? { status: 'unowned' as const }
              : { status: 'owned' as const, nick: owner.nick, mortgaged: owner.mortgaged },
        }
      : {}),
    ...(owner?.level !== undefined
      ? { level: { n: owner.level, stageName: STAGES[owner.level] ?? '' } }
      : {}),
    ...(owner !== undefined ? { rent: owner.rent } : {}),
    here: players.filter((pl) => pl.position === index).map((pl) => pl.here),
  };
}

const cellLabels = (): string[] => CELLS.map((_, i) => cellA11yLabel(cellInput(i), CELL_A11Y_UK));

function actions(): PlanAction[] {
  const mine = current === 0;
  return [
    { id: 'roll', label: 'Кинути', primary: mine && !rolled, disabled: !mine || rolled },
    { id: 'end', label: 'Завершити хід', primary: mine && rolled, disabled: !mine || !rolled },
  ];
}

// ---------- PixiJS diorama stand-in: 9×9 ring of 32 cells ----------

const GRID = 9;
function cellRect(index: number, size: number): { x: number; y: number } {
  // Move order starts bottom-right and runs counter-clockwise, 8 cells per side.
  const side = Math.floor(index / 8);
  const step = index % 8;
  const last = GRID - 1;
  const [col, row] =
    side === 0
      ? [last - step, last]
      : side === 1
        ? [0, last - step]
        : side === 2
          ? [step, 0]
          : [last, step];
  return { x: col * size, y: row * size };
}

const app = new Application();
const boardHost = document.getElementById('board') as HTMLElement;
await app.init({
  width: 540,
  height: 540,
  background: 0xf4ecd8,
  antialias: true,
  preference: 'webgl',
});
boardHost.append(app.canvas);
if (!keepPixiA11y && 'accessibility' in app.renderer)
  throw new Error('PixiJS AccessibilitySystem is still active');

const size = 540 / GRID;
const cellsLayer = new Container();
const focusRing = new Graphics();
const tokens = new Container();
app.stage.addChild(cellsLayer, focusRing, tokens);

CELLS.forEach((cell, i) => {
  const { x, y } = cellRect(i, size);
  const tile = new Graphics()
    .rect(x + 1, y + 1, size - 2, size - 2)
    .fill(cell.kind === 'property' ? 0xffffff : 0xe6dcc3)
    .stroke({ width: 1, color: 0x3a3a3a });
  const label = new Text({ text: String(i), style: { fontSize: 14, fill: 0x222222 } });
  label.position.set(x + 4, y + 2);
  cellsLayer.addChild(tile, label);
});

function drawTokens(): void {
  tokens.removeChildren().forEach((c) => c.destroy());
  players.forEach((pl, k) => {
    const { x, y } = cellRect(pl.position, size);
    tokens.addChild(
      new Graphics().circle(x + size / 2 + (k === 0 ? -9 : 9), y + size / 2 + 6, 8).fill(pl.color),
    );
  });
}

function drawFocus(index: number | null): void {
  focusRing.clear();
  if (index === null) return;
  const { x, y } = cellRect(index, size);
  focusRing.rect(x + 2, y + 2, size - 4, size - 4).stroke({ width: 4, color: 0x1b1b1b });
}

// ---------- «План» layer ----------

const planRoot = document.getElementById('plan') as HTMLElement;
const dialog = document.getElementById('cell-card') as HTMLDialogElement;
const dialogTitle = document.getElementById('cell-card-title') as HTMLElement;

const plan = mountPlanLayer(planRoot, {
  text: { actions: 'Дії', field: 'Поле', journal: 'Журнал' },
  onAction: (id) => (id === 'roll' ? roll() : endTurn()),
  onCellActivate: (index) => {
    dialogTitle.textContent = cellA11yLabel(cellInput(index), CELL_A11Y_UK);
    // showModal moves focus into the card; closing returns it to the cell (ux-spec-v2 §7.3).
    dialog.showModal();
  },
  onCellFocus: (index) => drawFocus(index),
});
planRoot.addEventListener('focusout', (e) => {
  if (!planRoot.contains(e.relatedTarget as Node | null)) drawFocus(null);
});

function render(): void {
  plan.render({ actions: actions(), cells: cellLabels(), journal: [...journal].reverse() });
  drawTokens();
}

function move(player: Player): string {
  const dice = SCRIPTED_ROLLS[rollIndex % SCRIPTED_ROLLS.length] ?? [1, 1];
  rollIndex += 1;
  player.position = (player.position + dice[0] + dice[1]) % CELLS.length;
  const name = CELLS[player.position]?.name ?? '';
  // Announcement uses the bare {name} (texts-v1 §7), nick then colon (ux-spec-v2 §7.2).
  return `${player.nick}: ${dice[0]} і ${dice[1]}, клітинка ${player.position}, ${name}`;
}

function roll(): void {
  if (current !== 0 || rolled) return;
  rolled = true;
  const text = move(players[0] as Player);
  journal.push(text);
  render();
  plan.announce(text, 'polite');
}

function endTurn(): void {
  if (current !== 0 || !rolled) return;
  current = 1;
  rolled = false;
  journal.push('Хід Олі.');
  render();
  // Bot turn: a timer in the spike stands in for the server's message.
  setTimeout(() => {
    const text = move(players[1] as Player);
    journal.push(text, 'Твій хід.');
    current = 0;
    render();
    plan.announce(text, 'polite');
    plan.announce('Твій хід', 'assertive');
  }, 1500);
}

render();
