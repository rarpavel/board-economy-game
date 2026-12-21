// @vitest-environment jsdom
/** Round-3 audit u1 M8: a field tile in «Скіни» shows that field's own island (the hub still), not the same scheme. */
import { renderToStaticMarkup } from 'react-dom/server';
import { COSMETICS } from '@rollisle/skins';
import { describe, expect, it } from 'vitest';
import { fieldStill } from '../screens/HubStage.tsx';
import { SkinPreview } from './SkinPreview.tsx';

const field = (id: string) => {
  const item = COSMETICS.find((i) => i.id === id);
  if (item === undefined) throw new Error(id);
  return item;
};

describe('field tile preview', () => {
  it('each field with a still shows its own picture', () => {
    const ua = renderToStaticMarkup(<SkinPreview item={field('skin.ua')} />);
    const island = renderToStaticMarkup(<SkinPreview item={field('skin.island')} />);
    expect(ua).toContain(`href="${fieldStill('skin.ua')?.src}"`);
    expect(island).toContain(`href="${fieldStill('skin.island')?.src}"`);
    expect(ua).not.toBe(island);
  });

  it('a field without a still keeps the drawn scheme', () => {
    expect(fieldStill('skin.test')).toBeNull();
  });
});
