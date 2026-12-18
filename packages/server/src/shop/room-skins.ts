/**
 * #117 decision 5, #119 decision 6 (D76, D208): which board skin a host may give a room. A skin the host owns (a base
 * skin everyone has, or an entitlement) is always allowed; a skin they do not own only with a single-use trial token
 * of that skin, which the check spends. Guests own the base skins only.
 */
import type { Db } from '../db/client.ts';
import type { Catalogue } from './catalogue.ts';
import { owns, useTrial } from './entitlements.ts';

/** `owned` = the host may use it in any room; `trial` = one solo match with bots; `refused` = neither. */
export type RoomSkinCheck = 'owned' | 'trial' | 'refused';

export interface RoomSkins {
  check(
    userId: string | null,
    skin: string,
    trial: string | undefined,
    now: Date,
  ): Promise<RoomSkinCheck>;
}

/** Without a DB (local rooms, tests) only the base skins are allowed and no trial can be checked. */
export function roomSkins(db: Db | null, catalogue: Catalogue): RoomSkins {
  return {
    async check(userId, skin, trial, now) {
      const item = catalogue.get(skin);
      if (item?.class !== 'skin') return 'refused';
      if (item.free) return 'owned';
      if (db === null || userId === null) return 'refused';
      if (await owns(db, catalogue, userId, skin)) return 'owned';
      if (trial === undefined) return 'refused';
      return (await useTrial(db, userId, skin, trial, now)) ? 'trial' : 'refused';
    },
  };
}
