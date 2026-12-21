/**
 * Pack images in the DOM (spec #79 decision 1: «the event card art and the character portrait show in the existing
 * card and role panels»). The match screen provides the loaded pack's `imageUrl`; a card or role panel renders
 * `<SkinArt>` with the asset id from the manifest. Nothing shows before the pack loads, without a provider, for the
 * pack's placeholder, or when the file does not verify, so the panels look as before in those cases.
 * The images are decorative: the title, the text and the character name next to them say everything.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type SkinImageUrl = (id: string) => Promise<string | null>;

const SkinArtContext = createContext<SkinImageUrl | null>(null);

export function SkinArtProvider({
  imageUrl,
  children,
}: {
  imageUrl: SkinImageUrl | null;
  children: ReactNode;
}) {
  return <SkinArtContext.Provider value={imageUrl}>{children}</SkinArtContext.Provider>;
}

/** The pack's stand-in for art that is not drawn yet (packages/skins packs, `placeholder/`). */
export function isPlaceholder(id: string): boolean {
  return id.startsWith('placeholder/');
}

/** URL of a pack image once it loads and verifies; undefined before, without a provider or for a placeholder. */
export function useSkinArtUrl(id: string | undefined): string | undefined {
  const imageUrl = useContext(SkinArtContext);
  // Keyed by the pack's loader too: a URL of an unloaded pack is revoked and must not stay on screen.
  const [loaded, setLoaded] = useState<{
    from: SkinImageUrl;
    id: string;
    url: string;
  } | null>(null);
  useEffect(() => {
    if (imageUrl === null || id === undefined || isPlaceholder(id)) return;
    let live = true;
    void imageUrl(id).then((url) => {
      if (live && url !== null) setLoaded({ from: imageUrl, id, url });
    });
    return () => {
      live = false;
    };
  }, [imageUrl, id]);
  if (loaded === null || loaded.from !== imageUrl || loaded.id !== id) return undefined;
  return loaded.url;
}

export function SkinArt({ id, className }: { id: string | undefined; className: string }) {
  const url = useSkinArtUrl(id);
  if (url === undefined) return null;
  return <img className={className} src={url} alt="" aria-hidden="true" draggable={false} />;
}
