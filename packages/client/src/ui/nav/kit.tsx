/**
 * Kit section of line D (picked up by Kit.tsx through `./*\/kit.tsx`): TabBar and SideNav of the hub, TopBar with and
 * without back, Tabs on both tracks. The glyph stands in for line A icons in the icon slot.
 */
import { useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { SideNav, Tabs, TabBar, TopBar, type NavItem } from './index.ts';

type Hub = 'friends' | 'league' | 'play' | 'skins' | 'profile';

function Glyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <circle cx="12" cy="12" r="8" />
    </svg>
  );
}

export function KitSection() {
  const { t } = useI18n();
  const [hub, setHub] = useState<Hub>('play');
  const [skinTab, setSkinTab] = useState('skin');
  const [panel, setPanel] = useState('manage');
  const hubItems: NavItem<Hub>[] = [
    {
      id: 'friends',
      label: t('ui.friends.title'),
      icon: <Glyph />,
      badge: 2,
      badgeLabel: `${t('ui.friends.incoming')}: 2`,
    },
    { id: 'league', label: t('ui.league.tab.league'), icon: <Glyph /> },
    { id: 'play', label: t('onb.diff.play'), icon: <Glyph /> },
    { id: 'skins', label: t('ui.skins.title'), icon: <Glyph /> },
    { id: 'profile', label: t('ui.profile.title'), icon: <Glyph /> },
  ];
  return (
    <section className="kit-block" data-testid="kit-nav">
      <TopBar title={t('ui.profile.title')} />
      <TopBar
        title={t('ui.settings.title')}
        level={2}
        onBack={() => undefined}
        backLabel={t('ui.room.back')}
      />
      <Tabs
        label={t('ui.skins.title')}
        items={[
          { id: 'skin', label: t('ui.skins.tab.skin') },
          { id: 'pawnSet', label: t('ui.skins.tab.pawnSet') },
          { id: 'diceMaterial', label: t('ui.skins.tab.diceMaterial') },
        ]}
        value={skinTab}
        onChange={setSkinTab}
      />
      <Tabs
        label={t('ui.hub.lastChoice')}
        tone="hud"
        items={[
          { id: 'manage', label: t('ui.property.open') },
          { id: 'trade', label: t('ui.trade.open') },
          { id: 'journal', label: t('ui.plan.journal'), disabled: true },
        ]}
        value={panel}
        onChange={setPanel}
      />
      <div className="kit-nav-stage">
        <SideNav label={t('ui.hub.howPlay')} items={hubItems} current={hub} onSelect={setHub} />
      </div>
      <div className="kit-nav-phone">
        <TabBar label={t('onb.diff.play')} items={hubItems} current={hub} onSelect={setHub} />
      </div>
    </section>
  );
}
