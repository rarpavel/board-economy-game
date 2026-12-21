/**
 * Every variant of the design-system components on one page (#92 decision 1, Storybook-free): `ui-kit.html`, opened by
 * the visual test in e2e/ui-kit.e2e.ts at 360 px wide. Copy comes from the catalogue like any screen.
 *
 * Kit v2 (UI redesign stage 0): the token swatches, then one section per component group of the redesign, picked up
 * from `./<group>/kit.tsx` without editing this file. Such a file exports `KitSection` (no props) whose root is
 * `<section className="kit-block" data-testid="kit-<group>">`; sections follow in the order of their folder names.
 */
import { useState, type ComponentType } from 'react';
import { KitTokens } from './KitTokens.tsx';
import { formatAmount } from '../i18n/i18n.ts';
import { BuyCard } from '../match/BuyCard.tsx';
import { useI18n } from '../i18n/I18nProvider.tsx';
import {
  Avatar,
  Badge,
  Banner,
  Button,
  Chip,
  ContextButton,
  DecisionCard,
  Delta,
  ListRow,
  PlayerChip,
  Sheet,
  Stepper,
  Toast,
} from './index.ts';

interface KitModule {
  readonly KitSection: ComponentType;
}
const SECTIONS: readonly (readonly [string, ComponentType])[] = Object.entries(
  import.meta.glob<KitModule>('./*/kit.tsx', { eager: true }),
)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, mod]) => [path, mod.KitSection] as const);

export function Kit() {
  const { t, locale } = useI18n();
  const n = (v: number): string => formatAmount(locale, v);
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState('a');
  const [bid, setBid] = useState(150);
  return (
    <main className="rl kit" data-testid="ui-kit">
      <section data-testid="kit-buttons" className="kit-block">
        <ContextButton sub="Enter">{t('ui.turn.roll')}</ContextButton>
        <ContextButton>{t('ui.turn.buy', { amount: n(110) })}</ContextButton>
        <Button>{t('ui.turn.toAuction')}</Button>
        <Button variant="primary">{t('ui.build.add')}</Button>
        <Button variant="primary" aria-disabled>
          {t('ui.debt.pay')}
        </Button>
        <ContextButton busy>{t('ui.turn.end')}</ContextButton>
        <ContextButton critical sub="0:04">
          {t('ui.turn.end')}
        </ContextButton>
        <ContextButton disabled>{t('ui.turn.roll')}</ContextButton>
        <Button disabled>{t('ui.auction.pass')}</Button>
        <Button variant="text">{t('ui.debt.bankrupt')}</Button>
      </section>
      <section data-testid="kit-players" className="kit-block">
        <Chip>23:10 / 40:00</Chip>
        <Badge>3</Badge>
        <div role="list" className="kit-row">
          {[1, 2, 3, 4, 5].map((p) => (
            <PlayerChip
              key={p}
              player={p}
              initials={`P${p}`}
              nick={`P${p}`}
              value={p === 4 ? '0:04' : n(1500 + p * 110)}
              label={`P${p}`}
              active={p === 1 || p === 4}
              timer={p === 1 ? 0.62 : p === 4 ? 0.15 : null}
              critical={p === 4}
              bot={p === 3}
              botLabel="BOT"
            />
          ))}
        </div>
        <Avatar player={2} initials="P2" />
      </section>
      <section data-testid="kit-cards" className="kit-block">
        <DecisionCard
          title="A-1"
          meta={t('ui.turn.buy', { amount: n(110) })}
          group="a"
          groupLabel="A"
        >
          <Stepper
            value={n(bid)}
            downLabel="−"
            upLabel="+"
            onDown={() => setBid((b) => b - 10)}
            onUp={() => setBid((b) => b + 10)}
          />
        </DecisionCard>
        <DecisionCard title={t('ui.debt.collect', { amount: n(280) })} meta={t('ui.debt.hint')} />
      </section>
      <section data-testid="kit-buy" className="kit-block action-bar">
        <BuyCard
          model={{
            cell: 19,
            name: 'D-19',
            group: 'D',
            groupName: 'D',
            price: 190,
            levelPrice: 120,
            rents: [16, 80, 192, 384],
            stageNames: ['1', '2', '3'],
          }}
        >
          <ContextButton>{t('ui.turn.buy', { amount: n(190) })}</ContextButton>
          <Button>{t('ui.turn.toAuction')}</Button>
        </BuyCard>
      </section>
      <section data-testid="kit-banners" className="kit-block">
        <Banner>{t('ui.turn.other', { nick: 'P2' })}</Banner>
        <Banner tone="hint">{t('ui.debt.hint')}</Banner>
        <Banner tone="warn">{t('ui.debt.progress', { cash: n(120), amount: n(280) })}</Banner>
        <Toast>
          <Delta amount={64} text={`+${n(64)}`} /> <Delta amount={-64} text={`−${n(64)}`} />
        </Toast>
      </section>
      <section data-testid="kit-sheet" className="kit-block">
        <div role="list">
          <ListRow end={<span className="num">{n(110)}</span>}>A-1</ListRow>
          <ListRow end={<span className="num">{n(220)}</span>}>B-2</ListRow>
        </div>
        <Sheet
          open={open}
          onToggle={() => setOpen((o) => !o)}
          summary={t('ui.property.open')}
          handleLabel={t('ui.property.open')}
          tabs={[
            { id: 'a', label: t('ui.property.open') },
            { id: 'b', label: t('ui.build.open') },
            { id: 'c', label: t('ui.trade.accept') },
          ]}
          tab={tab}
          onTab={setTab}
        />
      </section>
      <KitTokens />
      {SECTIONS.map(([path, Section]) => (
        <Section key={path} />
      ))}
    </main>
  );
}
