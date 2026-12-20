/** Redesign line E: game HUD components («Глина і мед 2.0»). Screens import from here; the v1 kit stays in ../index.ts. */
import './hud.css';
import './cards.css';

export { Coin, Money, type MoneyProps, type MoneySize } from './Money.tsx';
export { PlayerChip, Portrait, type PlayerChipProps, type PortraitProps } from './PlayerChip.tsx';
export { HudBar, HudPill, type HudBarProps, type HudMenu, type PillTone } from './HudBar.tsx';
export {
  Dock,
  DockSlot,
  DockStatus,
  TimerBar,
  type DockProps,
  type DockSlotProps,
} from './Dock.tsx';
export {
  CardArt,
  DecisionCard,
  groupRibbon,
  type CardClose,
  type CardTone,
  type DecisionCardProps,
} from './DecisionCard.tsx';
export {
  PropertyCard,
  RentTiles,
  type PropertyCardProps,
  type RentTile,
  type RentTilesProps,
} from './PropertyCard.tsx';
