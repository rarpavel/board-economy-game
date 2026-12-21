/**
 * UI kit section of line E (picked up by Kit.tsx through `./*\/kit.tsx`): money, portraits, cards and the dock slots in
 * their states, inside the match dock's own markup (`.rl2-dock` > `.slots`, as MatchScreen draws it). Icons from line A,
 * copy from the catalogue.
 */
import { formatAmount } from '../../i18n/i18n.ts';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { Button } from '../Button.tsx';
import { Icon } from '../icon/index.ts';
import { DecisionCard, DockSlot, Money, Portrait, PropertyCard, TimerBar } from './index.ts';

const noop = (): void => undefined;

export function KitSection() {
  const { t, locale } = useI18n();
  const slots = (on?: string, off?: string) => (
    <>
      <DockSlot
        icon={<Icon name="home" />}
        label={t('ui.property.open')}
        badge={3}
        badgeLabel="3"
        pressed={on === 'p'}
        onClick={noop}
      />
      <DockSlot
        icon={<Icon name="build" />}
        label={t('ui.build.open')}
        unavailable={off === 'b'}
        onClick={noop}
      />
      <DockSlot icon={<Icon name="trade" />} label={t('ui.trade.open')} kbd="T" onClick={noop} />
      <DockSlot icon={<Icon name="log" />} label={t('ui.plan.journal')} onClick={noop} />
      <DockSlot icon={<Icon name="chat" />} label={t('ui.react.open')} onClick={noop} />
    </>
  );
  return (
    <section className="kit-block kit-hud" data-testid="kit-hud">
      <div className="kit-row">
        <Money amount={1800} size="sm" />
        <Money amount={1800} />
        <Money amount={180} size="lg" />
        <Money amount={104} size="xl" />
        <Money amount={120} signed />
        <Money amount={-80} signed />
      </div>
      <div className="kit-row">
        {[1, 2, 3, 4, 5].map((p) => (
          <Portrait
            key={p}
            player={p}
            initials={`P${p}`}
            size={p === 5 ? 'lg' : 'md'}
            bot={p === 4}
          />
        ))}
      </div>
      <div>
        <PropertyCard
          label="property"
          group="d"
          kicker={t('ui.buy.number', { n: 20 })}
          title="Kod-sloboda"
          art="/icon.svg"
          price={180}
          priceNote={t('ui.buy.free', { price: formatAmount(locale, 180), level: 100 })}
          rents={['r0', 'r1', 'r2', 'r3'].map((label, i) => ({
            label,
            amount: [14, 70, 170, 340][i] ?? 0,
          }))}
          currentRent={0}
          rentsLabel={t('ui.buy.rents')}
          foot={<Button>{t('ui.turn.toAuction')}</Button>}
          footNote={<Money amount={1620} size="sm" />}
        />
      </div>
      <DecisionCard
        label="auction"
        group="a"
        icon={<Icon name="gavel" />}
        kicker={t('ui.auction.title')}
        title="Tsukrova lavka"
        art="/icon.svg"
        artSize="sm"
        queue={t('ui.buy.infraCount', { n: 1, total: 3 })}
        timer={<TimerBar left={0.46} light />}
      >
        <Money amount={108} size="xl" />
      </DecisionCard>
      <DecisionCard
        label="trade"
        tone="teal"
        icon={<Icon name="trade" />}
        title={t('ui.trade.open')}
        close={{ label: 'close', icon: <Icon name="close" />, onClick: noop }}
      />
      {[slots(undefined, 'b'), slots('p')].map((row, i) => (
        <div key={i} className="rl2-dock">
          <div className="slots" role="group" aria-label="dock">
            {row}
          </div>
        </div>
      ))}
    </section>
  );
}
