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
import { Button } from '../ui/index.ts';
// The hub's «Поки тебе не було» card shows it too, without the results screen (retention audit r3 L3, З447).
import './results.css';

/** Puts the item on; true when the server took it. */
export type Wear = (slot: AppearanceTab, itemId: string) => Promise<boolean>;

export const wearItem: Wear = async (slot, itemId) => {
  const token = await TOKENS.get();
  if (token === null) return false;
  return (await equipItem(ENDPOINT, token, slot, itemId)).ok;
};

const tabOf = (i: CosmeticItem): AppearanceTab | null =>
  (APPEARANCE_TABS as readonly string[]).includes(i.class) ? (i.class as AppearanceTab) : null;

/**
 * The rewards of the levels this match climbed: from `from` (exclusive) to `level`. Without a known start only the
 * level reached (a reload into finished results); level 30 gives two items.
 */
export function rewardsOfLevel(level: number, from: number = level - 1): CosmeticItem[] {
  return levelRewardsBetween(Math.min(from, level - 1), level).filter((i) => i.name !== undefined);
}

export function LevelReward({
  level,
  from,
  wear = wearItem,
}: {
  level: number;
  from?: number;
  wear?: Wear;
}) {
  const { t, locale } = useI18n();
  const [worn, setWorn] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const items = rewardsOfLevel(level, from);
  if (items.length === 0) return null;
  const put = (slot: AppearanceTab, id: string): void => {
    if (busy !== null) return;
    setBusy(id);
    setFailed(false);
    void wear(slot, id)
      .catch(() => false)
      .then((ok) => {
        setBusy(null);
        if (ok) setWorn((w) => [...w, id]);
        else setFailed(true);
      });
  };
  return (
    <>
      {items.map((item) => {
        const tab = tabOf(item);
        // Draft art has nothing to show on the face yet: the name only.
        const slot = item.artDraft === true ? null : tab;
        const name = item.name?.[locale] ?? item.id;
        const whatId = `results-reward-${item.id}`;
        return (
          <p
            key={item.id}
            className="results-xp-row results-level-reward"
            data-testid="results-level-reward"
          >
            <span className="what" id={whatId}>
              {tab === null
                ? t('ui.results.unlockedName', { name })
                : t('ui.results.unlocked', {
                    kind: t(`ui.appearance.tab.${tab}` as MessageKey),
                    name,
                  })}
            </span>
            {slot !== null && (
              <span role="status">
                {worn.includes(item.id) ? (
                  <b className="num">{t('ui.appearance.chosen')}</b>
                ) : (
                  <Button
                    variant="primary"
                    aria-describedby={whatId}
                    aria-busy={busy === item.id || undefined}
                    disabled={busy !== null && busy !== item.id}
                    onClick={() => put(slot, item.id)}
                  >
                    {t('ui.results.wear')}
                  </Button>
                )}
              </span>
            )}
          </p>
        );
      })}
      {failed && (
        <p className="results-xp-row meta" role="alert" data-testid="results-wear-failed">
          {t('ui.hub.noConnection')}
        </p>
      )}
    </>
  );
}
