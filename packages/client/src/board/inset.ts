/**
 * How much of the board a decision card covers from below (Z1, #92): the cards stay over the bottom of the board
 * (sticky), and the camera keeps its look in the strip above them.
 */

/**
 * Decision cards and the turn's buttons that sit over the board. The bar's own box is not used: its small timer ring
 * wraps above the card, so the bar would claim the whole board.
 */
export const BOARD_COVER_SELECTOR =
  '.action-bar > :not(.timer), .auction-card, .auction-sold, .event-card.choice, .trade-card.incoming, .debt-card, .hint-card, .situation-card, .card-slot .cell-card';

export interface Span {
  readonly top: number;
  readonly bottom: number;
  /** Horizontal edges; a span without them is taken to share the board's columns. */
  readonly left?: number;
  readonly right?: number;
}

/** True when both spans have horizontal edges and they do not share a column. */
function apartHorizontally(a: Span, b: Span): boolean {
  if (
    a.left === undefined ||
    a.right === undefined ||
    b.left === undefined ||
    b.right === undefined
  )
    return false;
  return b.right <= a.left || b.left >= a.right;
}

/**
 * Covered height in board px: from the highest card top that overlaps the board to the board's bottom, scaled from
 * page px to the canvas's own px. 0 when nothing overlaps. A card beside the board (side panel in landscape and on
 * desktop) overlaps it only vertically and covers nothing.
 */
export function coveredBottom(board: Span, cards: readonly Span[], boardPx: number): number {
  const height = board.bottom - board.top;
  if (height <= 0) return 0;
  let top = board.bottom;
  for (const c of cards) {
    if (c.bottom <= board.top || c.top >= board.bottom || apartHorizontally(board, c)) continue;
    top = Math.min(top, c.top);
  }
  const covered = Math.min(board.bottom - Math.max(top, board.top), height);
  return Math.round((covered * boardPx) / height);
}
