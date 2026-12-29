/**
 * Hub navigation (UI redesign S1, plan decisions 7 and 9): five destinations, «Грати» in the middle. A phone or a
 * tablet gets the bottom TabBar, a desktop the left SideNav with «Налаштування» at its foot. The destinations are the
 * mount points of the hub's tab screens: each one renders its screen component with an `onBack` that returns to
 * «Грати» (see Home). The ids are stable; e2e hooks keep the `open-*` test ids of the old hub links.
 */
import { useLayoutEffect, useRef } from 'react';
import { Icon, SideNav, TabBar, type NavItem } from '../ui/index.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';

export type HubTab = 'friends' | 'league' | 'play' | 'skins' | 'profile';

/** Order of the bar and the rail (mockups «Хаб», «Desktop хаб»). */
export const HUB_TABS: readonly HubTab[] = ['play', 'friends', 'league', 'skins', 'profile'];

/** The phone bar puts «Грати» in the middle, under the thumb. */
const BAR_ORDER: readonly HubTab[] = ['friends', 'league', 'play', 'skins', 'profile'];

function useItems(order: readonly HubTab[], requests = 0, achievements = 0): NavItem<HubTab>[] {
  const { t } = useI18n();
  const item: Record<HubTab, NavItem<HubTab>> = {
    play: { id: 'play', label: t('ui.hub.play'), icon: <Icon name="dice" /> },
    friends: {
      id: 'friends',
      label: t('ui.friends.title'),
      icon: <Icon name="people" />,
      testId: 'open-friends',
      // Scenario audit g6 G2-H2: waiting friend requests show on the bar, not only inside «Друзі».
      ...(requests > 0
        ? { badge: requests, badgeLabel: `${t('ui.friends.incoming')}: ${String(requests)}` }
        : {}),
    },
    league: {
      id: 'league',
      label: t('ui.league.tab.league'),
      icon: <Icon name="cup" />,
      testId: 'open-league',
    },
    skins: {
      id: 'skins',
      label: t('ui.skins.title'),
      icon: <Icon name="palette" />,
      testId: 'open-skins',
    },
    profile: {
      id: 'profile',
      label: t('ui.profile.title'),
      icon: <Icon name="user" />,
      testId: 'open-profile',
      // Spec 116 decision 6 (З1042): achievements opened since the last visit.
      ...(achievements > 0
        ? { badge: achievements, badgeLabel: t('ui.ach.newCount', { n: achievements }) }
        : {}),
    },
  };
  return order.map((id) => item[id]);
}

interface HubNavProps {
  readonly current: HubTab;
  readonly onSelect: (tab: HubTab) => void;
  /** Friend requests waiting (the badge on «Друзі»). */
  readonly requests?: number;
  /** Achievements opened since the last visit to «Профіль» (the badge there). */
  readonly achievements?: number;
}

/** The bar's height as `--hub-bar-h` on the root, so a hub panel on a tablet ends above the bar (re-audit H8). */
const BAR_HEIGHT_VAR = '--hub-bar-h';

export function HubTabBar({ current, onSelect, requests = 0, achievements = 0 }: HubNavProps) {
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (el === null) return;
    const root = document.documentElement.style;
    const set = (): void => root.setProperty(BAR_HEIGHT_VAR, `${el.offsetHeight}px`);
    set();
    // The bar grows with «Розмір тексту» and the safe area.
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(set);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.removeProperty(BAR_HEIGHT_VAR);
    };
  }, []);
  return (
    <div className="hub-tabbar" ref={box}>
      <TabBar
        label={t('ui.nav.label')}
        items={useItems(BAR_ORDER, requests, achievements)}
        current={current}
        onSelect={onSelect}
      />
    </div>
  );
}

export function HubRail({
  current,
  onSelect,
  onSettings,
  settingsOpen = false,
  requests = 0,
  achievements = 0,
}: HubNavProps & { onSettings: () => void; settingsOpen?: boolean }) {
  const { t } = useI18n();
  return (
    <div className="hub-rail">
      {/* Round-4 audit ui-2 L13: with «Налаштування» open only it is marked, not «Грати» as well. */}
      <SideNav
        label={t('ui.nav.label')}
        items={useItems(HUB_TABS, requests, achievements)}
        current={settingsOpen ? null : current}
        onSelect={onSelect}
        footer={<SettingsButton onClick={onSettings} withLabel current={settingsOpen} />}
      />
    </div>
  );
}

/** Gear of the hub: top right on a phone and a tablet, at the foot of the rail on a desktop. */
export function SettingsButton({
  onClick,
  withLabel = false,
  current = false,
}: {
  onClick: () => void;
  withLabel?: boolean;
  /** The rail's button while «Налаштування» is open. */
  current?: boolean;
}) {
  const { t } = useI18n();
  const label = t('ui.settings.title');
  return withLabel ? (
    <button
      type="button"
      className="rl-sidenav-item"
      data-testid="open-settings"
      aria-current={current ? 'page' : undefined}
      onClick={onClick}
    >
      <span className="rl-nav-icon" aria-hidden="true">
        <Icon name="gear" />
      </span>
      <span className="rl-nav-label">{label}</span>
    </button>
  ) : (
    <button
      type="button"
      className="hub-gear"
      aria-label={label}
      data-testid="open-settings"
      onClick={onClick}
    >
      <Icon name="gear" />
    </button>
  );
}
