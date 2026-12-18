import { describe, expect, it, vi } from 'vitest';
import { equipItem, loadWardrobe } from '../net/appearance.ts';
import { wardrobeRows, wornName } from './wardrobe.ts';

describe('«Вигляд» rows (issue 116 decision 4, UX v2 §4.2)', () => {
  it('standard first, owned to choose, the worn one chosen, locked by level or achievement', () => {
    const rows = wardrobeRows(
      'frame',
      { owned: ['frame.first-shore', 'frame.rope'], appearance: { frame: 'frame.rope' } },
      'uk',
    );
    expect(rows[0]).toEqual({ id: null, name: null, state: { kind: 'choose' } });
    expect(rows[1]).toEqual({
      id: 'frame.first-shore',
      name: 'Перший берег',
      state: { kind: 'choose' },
    });
    expect(rows[2]).toEqual({ id: 'frame.rope', name: 'Мотузка', state: { kind: 'chosen' } });
    expect(rows[3]).toEqual({
      id: 'frame.surf',
      name: 'Прибій',
      state: { kind: 'level', level: 12 },
    });
    expect(rows.at(-1)?.state).toEqual({ kind: 'achievement' });
    // 5 level frames + 7 achievement frames + the standard row.
    expect(rows).toHaveLength(13);
  });

  it('nothing worn: the standard row is chosen; dice skip the nameless base item', () => {
    const rows = wardrobeRows('diceMaterial', { owned: [], appearance: {} }, 'en');
    expect(rows[0]?.state).toEqual({ kind: 'chosen' });
    expect(rows.map((r) => r.name)).toEqual([null, 'Painted Ceramic', 'Oak', 'River Glass']);
    expect(wornName('title.good-deal', 'en')).toBe('Good Deal');
    expect(wornName(undefined, 'en')).toBeNull();
  });
});

describe('appearance API', () => {
  it('loads owned items and the worn ones; null when the server cannot answer', async () => {
    const ok = vi.fn<typeof fetch>(async (url) =>
      String(url).endsWith('/api/items')
        ? Response.json({ owned: ['frame.rope', 5], wanted: [] })
        : Response.json({ appearance: { frame: 'frame.rope', title: '<x>' } }),
    );
    expect(await loadWardrobe('http://s', 'tok', ok)).toEqual({
      owned: ['frame.rope'],
      appearance: { frame: 'frame.rope' },
    });
    const down = vi.fn<typeof fetch>(async () => new Response(null, { status: 503 }));
    expect(await loadWardrobe('http://s', 'tok', down)).toBeNull();
  });

  it('equips through PUT; 403 is notOwned', async () => {
    const ok = vi.fn<typeof fetch>(async () =>
      Response.json({ appearance: { title: 'title.good-deal' } }),
    );
    expect(await equipItem('http://s', 'tok', 'title', 'title.good-deal', ok)).toEqual({
      ok: true,
      appearance: { title: 'title.good-deal' },
    });
    expect(ok).toHaveBeenCalledWith('http://s/api/profile/appearance', {
      method: 'PUT',
      headers: { Authorization: 'Bearer tok', 'Content-Type': 'application/json' },
      body: JSON.stringify({ slot: 'title', itemId: 'title.good-deal' }),
    });
    const no = vi.fn<typeof fetch>(async () =>
      Response.json({ error: 'notOwned' }, { status: 403 }),
    );
    expect(await equipItem('http://s', 'tok', 'title', 'title.good-deal', no)).toEqual({
      ok: false,
      error: 'notOwned',
    });
  });
});
