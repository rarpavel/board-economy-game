/**
 * UI kit section of line E (picked up by Kit.tsx through `./*\/kit.tsx`): capsules, money, HUD bar, dock and cards in
 * their states. Icons from line A, copy from the catalogue.
 */
import { formatAmount } from '../../i18n/i18n.ts';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { Button, ContextButton } from '../Button.tsx';
import { Icon } from '../icon/index.ts';
import {
  DecisionCard,
  Dock,
  DockSlot,
  DockStatus,
  HudBar,
  Money,
  PlayerChip,
  Portrait,
  PropertyCard,
  TimerBar,
} from './index.ts';

const NICKS = ['Prychal 3418', 'Hlib', 'Olia', 'Bot 4'];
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
      <HudBar
        label={t('ui.plan.round', { round: 7 })}
        place={t('ui.sheet.place', { place: 2, amount: formatAmount(locale, 180) })}
        event="×2"
        eventIcon={<Icon name="bolt" />}
        round={t('ui.plan.round', { round: 7 })}
        progress={0.58}
        clock="23:10"
        menu={{ label: 'menu', icon: <Icon name="menu" />, onClick: noop, badge: 1 }}
      />
      <div role="list" className="kit-row" style={{ gap: 6, paddingTop: 10 }}>
        {NICKS.map((nick, i) => (
          <PlayerChip
            key={nick}
            player={i + 1}
            nick={nick}
            initials={`P${i + 1}`}
            cash={1800 + i * 60}
            sub={`role ${i + 1}`}
            me={i === 0}
            meLabel="Me"
            turn={i === 0}
            bot={i === 3}
            botLabel="BOT"
            label={nick}
          />
        ))}
      </div>
      <div role="list" style={{ display: 'grid', gap: 8 }}>
        <PlayerChip
          layout="row"
          player={2}
          nick={NICKS[1] ?? ''}
          initials="P2"
          cash={1860}
          sub="role 2"
          turn
          label="row"
          onSelect={noop}
        />
        <PlayerChip
          layout="row"
          player={3}
          nick={NICKS[2] ?? ''}
          initials="P3"
          cash={0}
          sub="out"
          out
          label="row out"
        />
      </div>
      <div style={{ paddingTop: 34 }}>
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
      <Dock
        hero={<ContextButton>{t('ui.turn.roll')}</ContextButton>}
        timer={<TimerBar left={0.78} />}
        slots={slots(undefined, 'b')}
        slotsLabel="dock"
      />
      <Dock
        hero={<DockStatus>{t('ui.turn.other', { nick: NICKS[1] ?? '' })}</DockStatus>}
        slots={slots('p')}
        slotsLabel="dock"
      />
    </section>
  );
}
