/**
 * How much of the board a decision card covers from below (Z1, #92): the cards stay over the bottom of the board
 * (sticky), and the camera keeps its look in the strip above them.
 */

/**
 * Decision cards and the turn's buttons that sit over the board. The bar's own box is not used: its small timer ring
 * wraps above the card, so the bar would claim the whole board.
 */
export const BOARD_COVER_SELECTOR =
  '.action-bar > :not(.timer), .auction-card, .event-card.choice, .trade-card.incoming, .debt-card, .hint-card, .situation-card';

export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/**
 * Covered height in board px: from the highest card top that overlaps the board to the board's bottom, scaled from
 * page px to the canvas's own px. 0 when nothing overlaps.
 */
export function coveredBottom(board: Span, cards: readonly Span[], boardPx: number): number {
  const height = board.bottom - board.top;
  if (height <= 0) return 0;
  let top = board.bottom;
  for (const c of cards) {
    if (c.bottom <= board.top || c.top >= board.bottom) continue;
    top = Math.min(top, c.top);
  }
  const covered = Math.min(board.bottom - Math.max(top, board.top), height);
  return Math.round((covered * boardPx) / height);
}
