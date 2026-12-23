/**
 * Retention audit H4: «Новий рівень» names what the level opened and lets the player wear it at once (D182 slots
 * of «Профіль → Вигляд»), instead of a line that sends them to look for it. Pawn sets are chosen in «Скіни», and an
 * item whose art is a draft has nothing to show yet, so those get their name only.
 */
import { levelRewardsBetween, type CosmeticItem } from '@rollisle/skins';
import { useState } from 'react';
import { ENDPOINT, TOKENS } from '../app/endpoint.ts';
import type { MessageKey } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { equipItem } from '../net/appearance.ts';
import { APPEARANCE_TABS, type AppearanceTab } from '../profile/wardrobe.ts';
import { ContextButton } from '../ui/index.ts';

/** Puts the item on; true when the server took it. */
export type Wear = (slot: AppearanceTab, itemId: string) => Promise<boolean>;

export const wearItem: Wear = async (slot, itemId) => {
  const token = await TOKENS.get();
  if (token === null) return false;
  return (await equipItem(ENDPOINT, token, slot, itemId)).ok;
};

const tabOf = (i: CosmeticItem): AppearanceTab | null =>
  (APPEARANCE_TABS as readonly string[]).includes(i.class) ? (i.class as AppearanceTab) : null;

/** The rewards of the level this match reached (one level per match in practice; level 30 gives two). */
export function rewardsOfLevel(level: number): CosmeticItem[] {
  return levelRewardsBetween(level - 1, level).filter((i) => i.name !== undefined);
}

export function LevelReward({ level, wear = wearItem }: { level: number; wear?: Wear }) {
  const { t, locale } = useI18n();
  const [worn, setWorn] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const items = rewardsOfLevel(level);
  if (items.length === 0) return null;
  return (
    <>
      {items.map((item) => {
        const tab = tabOf(item);
        // Draft art has nothing to show on the face yet: the name only.
        const slot = item.artDraft === true ? null : tab;
        const name = item.name?.[locale] ?? item.id;
        return (
          <p key={item.id} className="results-xp-row" data-testid="results-level-reward">
            <span className="what">
              {tab === null
                ? t('ui.results.unlockedName', { name })
                : t('ui.results.unlocked', {
                    kind: t(`ui.appearance.tab.${tab}` as MessageKey),
                    name,
                  })}
            </span>
            {slot !== null &&
              (worn.includes(item.id) ? (
                <b className="num">{t('ui.appearance.chosen')}</b>
              ) : (
                <ContextButton
                  busy={busy}
                  onClick={() => {
                    if (busy) return;
                    setBusy(true);
                    void wear(slot, item.id).then((ok) => {
                      setBusy(false);
                      if (ok) setWorn((w) => [...w, item.id]);
                    });
                  }}
                >
                  {t('ui.results.wear')}
                </ContextButton>
              ))}
          </p>
        );
      })}
    </>
  );
}
