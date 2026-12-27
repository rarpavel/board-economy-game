/**
 * Buy card (#92 part c; UI redesign S3, plan screen «Купівля»): a property card v2 in the group colour with the cell's
 * group and number in the kicker, its name, the building preview breaking the ribbon, the price under a coin, what stays
 * in cash after buying, the rents as tiles and the turn's buttons below. Numbers come from the rules config, names and
 * art from the skin pack. The ribbon is a rounded gradient header with a chip, not a deed's flat band (trade dress).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { PropertyCard } from '../ui/hud/index.ts';
import { useSkinArtUrl } from '../skin/SkinArt.tsx';
import type { BuyCardModel } from './buyCard.ts';
import { cellName } from './CardPanel.tsx';
import { focusFreeWhenShown } from '../plan/matchKeys.ts';
import './cards-v2.css';

/** Mirrors the cards-v2.css rules that hide the building preview. */
function previewShown(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.hasAttribute('data-text-large')) return false;
  if (window.matchMedia?.('(max-height: 600px)').matches ?? false) return false;
  // Round 2 C5: the phone frame held upright up to 700 px high keeps the buy card compact.
  const frame = document.querySelector('.screen.match.frame:not(.phoneLandscape)') !== null;
  return !(frame && (window.matchMedia?.('(max-height: 700px)').matches ?? false));
}

export function BuyCard({
  model,
  after = null,
  note,
  takeFocus = false,
  children,
}: {
  model: BuyCardModel;
  /** Cash left after buying, when the viewer can pay; null hides the line. */
  after?: number | null;
  /** A line above the buttons: the on-card hint L01 (#96). */
  note?: ReactNode;
  /**
   * Scenario audit r3 group 7 M-4 (UX spec v2 §7.3): the match's own buy card takes free focus to its name once, as the
   * auction and the choice card do, so a screen reader does not lose its place after the roll. The name, not «Купити»
   * (Enter there acts as from the page, F3); never from a player who is typing or reading elsewhere; a card in the
   * phone's queue once it comes to the front.
   */
  takeFocus?: boolean;
  children?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const heading = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = heading.current;
    if (!takeFocus || el === null) return;
    return focusFreeWhenShown(document, el);
  }, [takeFocus]);
  // The preview is hidden on the shortest phones and with large text (cards-v2.css): no cut from the atlas there.
  const art = useSkinArtUrl(previewShown() ? model.art : undefined);
  const n = (v: number): string => formatAmount(locale, v);
  const title = model.name ?? cellName(t, model.cell);
  const labels =
    model.group === null
      ? model.rents.map((_, i) =>
          t('ui.buy.infraCount', { n: String(i + 1), total: String(model.rents.length) }),
        )
      : [
          t('ui.buy.base'),
          ...(model.stageNames ?? model.rents.slice(1).map((_, i) => String(i + 1))),
        ];
  const number = t('ui.buy.number', { n: String(model.cell) });
  return (
    <PropertyCard
      className="rl-card buy-card"
      testId="buy-card"
      label={title}
      title={
        takeFocus ? (
          <span ref={heading} tabIndex={-1}>
            {title}
          </span>
        ) : (
          title
        )
      }
      kicker={model.groupName === null ? number : `${model.groupName} · ${number}`}
      group={model.group === null ? 'infra' : model.group.toLowerCase()}
      art={art}
      price={model.price}
      priceNote={
        model.levelPrice === null
          ? t('ui.buy.statusInfra')
          : t('ui.buy.status', { level: n(model.levelPrice) })
      }
      priceAside={after === null ? undefined : t('ui.buy.after', { amount: n(after) })}
      rents={model.rents.map((amount, i) => ({ label: labels[i] ?? '', amount }))}
      rentsLabel={t('ui.buy.rents')}
    >
      {note}
      <div className="card-actions">{children}</div>
    </PropertyCard>
  );
}
