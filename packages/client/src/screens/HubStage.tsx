/**
 * The hub's scene (round 2 re-audit H9, plan «хаб = сцена»): a still of the island of the field the player picked
 * for their rooms (`rl.roomSkin`), built up mid-match, on the same water. The stills are renders of the real board
 * (BoardView with the pack, overview camera, names off) and lie in the field's pack (З963, skin/hubArt.ts), so the hub
 * needs neither Pixi nor a manifest to show one. Their edge is open water: the hub paints the page in that colour, so the picture has no frame. Decorative: the hub's heading
 * and buttons say everything. Two boats and two clouds in the island's clay drift over the water around it (#82);
 * a field in the sky has small ships and rocks instead, one on the sea bed submarines and jellyfish.
 */
import { useState } from 'react';
import { hubArt } from '../skin/hubArt.ts';
import { DEFAULT_ROOM_SKIN, useRoomSkinPref } from '../skin/roomSkin.ts';
import boat from './hub/boat.webp';
import cloud from './hub/cloud.webp';

interface Still {
  readonly src: string;
  /** The small picture of the same view: the device keeps it for every field (З942). */
  readonly small: string;
  /** The open water at the still's edge, as the board draws it (shaded pack water), for the page around it: a token. */
  readonly water: string;
  /** No open water around the island (a starry sky, the deep): what drifts there instead, with no shadow on water. */
  readonly drift?: { readonly near: string; readonly high: string };
}

/** Fields with pictures for the hub in their pack. `drift`: the pack has its own things to float around the island. */
const STILLS: Readonly<Record<string, { readonly water: string; readonly drift?: true }>> = {
  [DEFAULT_ROOM_SKIN]: { water: 'var(--hub-water-ua)' },
  'skin.island': { water: 'var(--hub-water-island)' },
  'skin.fantasy': { water: 'var(--hub-water-fantasy)' },
  'skin.space': { water: 'var(--hub-water-space)', drift: true },
  'skin.steam': { water: 'var(--hub-water-steam)' },
  'skin.reef': { water: 'var(--hub-water-reef)', drift: true },
};

/** The still of a field that has one (round-3 audit u1 M8: «Скіни» shows it on the field's tile); null otherwise. */
export function fieldStill(skin: string): Still | null {
  const own = Object.hasOwn(STILLS, skin) ? STILLS[skin] : undefined;
  if (own === undefined) return null;
  return {
    src: hubArt(skin, 'still'),
    small: hubArt(skin, 'thumb'),
    water: own.water,
    ...(own.drift && { drift: { near: hubArt(skin, 'near'), high: hubArt(skin, 'high') } }),
  };
}

/** The still of a room skin; a field without one shows the default field's. */
export function hubStill(skin: string): Still {
  return fieldStill(skin) ?? (fieldStill(DEFAULT_ROOM_SKIN) as Still);
}

/** The still for this device's field choice, followed: «Скіни → Поле» and the «Грати» sheet change it (З740). */
export function useHubStill(): Still {
  return hubStill(useRoomSkinPref());
}

export function HubStage({ still }: { still: Still }) {
  /** Pictures that did not come: without a network a field not kept on the device has only its small one. */
  const [lost, setLost] = useState<readonly string[]>([]);
  const lose = (src: string) => () => setLost((l) => (l.includes(src) ? l : [...l, src]));
  const island = lost.includes(still.src) ? still.small : still.src;
  const { near, high } = still.drift ?? { near: boat, high: cloud };
  return (
    <div className={still.drift ? 'hub-stage sky' : 'hub-stage'} aria-hidden="true">
      {!lost.includes(island) && (
        <img
          className="hub-island"
          src={island}
          alt=""
          decoding="async"
          draggable={false}
          onError={lose(island)}
        />
      )}
      {(['cloud far', 'cloud', 'boat far', 'boat'] as const).map((k) => {
        const src = k.startsWith('boat') ? near : high;
        return lost.includes(src) ? null : (
          <span key={k} className={`hub-drift ${k}`}>
            <img src={src} alt="" decoding="async" draggable={false} onError={lose(src)} />
          </span>
        );
      })}
    </div>
  );
}
