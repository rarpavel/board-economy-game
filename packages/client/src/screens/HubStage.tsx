/**
 * The hub's scene (round 2 re-audit H9, plan «хаб = сцена»): a still of the island of the field the player picked
 * for their rooms (`rl.roomSkin`), built up mid-match, on the same water. The stills are renders of the real board
 * (BoardView with the pack, overview camera, names off), so the hub needs neither Pixi nor a pack to load. Their edge
 * is open water: the hub paints the page in that colour, so the picture has no frame. Decorative: the hub's heading
 * and buttons say everything. Two boats and two clouds in the island's clay drift over the water around it (#82);
 * a field in the sky has small ships and rocks instead, one on the sea bed submarines and jellyfish.
 */
import { DEFAULT_ROOM_SKIN, useRoomSkinPref } from '../skin/roomSkin.ts';
import boat from './hub/boat.webp';
import cloud from './hub/cloud.webp';
import fantasyStill from './hub/still-fantasy.webp';
import islandStill from './hub/still-island.webp';
import jelly from './hub/jelly.webp';
import reefStill from './hub/still-reef.webp';
import rock from './hub/rock.webp';
import ship from './hub/ship.webp';
import spaceStill from './hub/still-space.webp';
import steamStill from './hub/still-steam.webp';
import submarine from './hub/submarine.webp';
import uaStill from './hub/still-ua.webp';

interface Still {
  readonly src: string;
  /** The open water at the still's edge, as the board draws it (shaded pack water), for the page around it: a token. */
  readonly water: string;
  /** No open water around the island (a starry sky, the deep): what drifts there instead, with no shadow on water. */
  readonly drift?: { readonly near: string; readonly high: string };
}

const STILLS: Readonly<Record<string, Still>> = {
  [DEFAULT_ROOM_SKIN]: { src: uaStill, water: 'var(--hub-water-ua)' },
  'skin.island': { src: islandStill, water: 'var(--hub-water-island)' },
  'skin.fantasy': { src: fantasyStill, water: 'var(--hub-water-fantasy)' },
  'skin.space': {
    src: spaceStill,
    water: 'var(--hub-water-space)',
    drift: { near: ship, high: rock },
  },
  'skin.steam': { src: steamStill, water: 'var(--hub-water-steam)' },
  'skin.reef': {
    src: reefStill,
    water: 'var(--hub-water-reef)',
    drift: { near: submarine, high: jelly },
  },
};

/** The still of a field that has one (round-3 audit u1 M8: «Скіни» shows it on the field's tile); null otherwise. */
export function fieldStill(skin: string): Still | null {
  return (Object.hasOwn(STILLS, skin) ? STILLS[skin] : undefined) ?? null;
}

/** The still of a room skin; a field without one shows the default field's. */
export function hubStill(skin: string): Still {
  return (
    (Object.hasOwn(STILLS, skin) ? STILLS[skin] : undefined) ?? (STILLS[DEFAULT_ROOM_SKIN] as Still)
  );
}

/** The still for this device's field choice, followed: «Скіни → Поле» and the «Грати» sheet change it (З740). */
export function useHubStill(): Still {
  return hubStill(useRoomSkinPref());
}

export function HubStage({ still }: { still: Still }) {
  const { near, high } = still.drift ?? { near: boat, high: cloud };
  return (
    <div className={still.drift ? 'hub-stage sky' : 'hub-stage'} aria-hidden="true">
      <img className="hub-island" src={still.src} alt="" decoding="async" draggable={false} />
      {(['cloud far', 'cloud', 'boat far', 'boat'] as const).map((k) => (
        <span key={k} className={`hub-drift ${k}`}>
          <img src={k.startsWith('boat') ? near : high} alt="" decoding="async" draggable={false} />
        </span>
      ))}
    </div>
  );
}
