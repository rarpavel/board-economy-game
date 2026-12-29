/**
 * The pack of a match's field on a board outside a live match (З790): the same checked loading, retries and names as
 * the match screen's.
 */
import { useEffect, useState } from 'react';
import type { SkinManifest } from '@rollisle/skins';
import type { BoardView } from '../board/boardView.ts';
import type { Config } from '../board/model.ts';
import type { Locale } from '../i18n/i18n.ts';
import { skinCellShortName, skinGroupName } from '../match/buyCard.ts';
import { loadSkin } from '../skin/loadSkin.ts';
import { retrySkinLoad } from '../skin/retryLoad.ts';
import { packUrl } from '../skin/roomSkin.ts';
import type { SkinImageUrl } from '../skin/SkinArt.tsx';
import { skinSource } from '../skin/source.ts';

export interface BoardSkin {
  readonly manifest: SkinManifest;
  readonly imageUrl: SkinImageUrl;
}

export function useBoardSkin(
  view: BoardView | null,
  config: Config,
  roomSkin: string,
  locale: Locale,
): BoardSkin | null {
  const [skin, setSkin] = useState<BoardSkin | null>(null);
  const [attempt, setAttempt] = useState(0);
  const url = packUrl(roomSkin);
  useEffect(() => {
    const source = skinSource(url, __SKIN_DEV_KEY__, import.meta.env.VITE_SKINS_URL);
    if (view === null || source === null) return;
    let cancelled = false;
    let unload: (() => void) | null = null;
    let stopRetry: (() => void) | null = null;
    let attached = false;
    void loadSkin({
      ...source,
      allowDraft: import.meta.env.DEV,
      // З630: the names and colours of the match's own field at once, not the default field's until the pictures come.
      onManifest: (early) => {
        if (cancelled) return;
        setSkin({ manifest: early.manifest, imageUrl: early.imageUrl });
        view.showColours(early.manifest);
      },
    })
      .then(async (pack) => {
        if (pack === null) return;
        unload = pack.unload;
        if (cancelled) {
          pack.unload();
          return;
        }
        view.attachSkin(pack.manifest, pack.texture);
        attached = true;
        await pack.rest;
        if (!cancelled) view.refreshSkinTextures();
      })
      .catch((e: unknown) => {
        console.error('skin failed to load', e);
        if (!cancelled && !attached)
          stopRetry = retrySkinLoad(attempt, () => setAttempt((n) => n + 1));
      });
    return () => {
      cancelled = true;
      stopRetry?.();
      unload?.();
      setSkin(null);
    };
  }, [view, url, attempt]);
  const manifest = skin?.manifest ?? null;
  useEffect(() => {
    view?.setNames(
      config.board.map((_, i) => skinCellShortName(manifest, i, locale) ?? ''),
      config.board.map((def) =>
        def.kind === 'property' ? (skinGroupName(manifest, def.group, locale) ?? '') : '',
      ),
    );
  }, [view, config, manifest, locale]);
  return skin;
}
