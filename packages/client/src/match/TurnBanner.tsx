/**
 * «Твій хід» (UI redesign G2, audit game feel H1): when the viewer's turn starts on the board, a banner rises just above
 * the dock for TURN_BANNER_MS, a short rising bell plays (`sfx.island.turn`, a state cue: «Без анімацій» keeps it) and the
 * phone buzzes once (TURN_HAPTIC_MS, when vibration is on). The screen reader already
 * hears «Твій хід» from the announcer, so the banner is hidden from it.
 */
import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/engine.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { TURN_BANNER_MS, TURN_HAPTIC_MS } from './turnCue.ts';
import './turn.css';

export interface TurnBannerProps {
  /** Counts the own turns played: a new value shows the banner. */
  readonly own: number;
  /**
   * Sound audit r2 M1 (D396): true when the bell already rang for this turn while the tab was hidden (and forgets it);
   * the banner then shows without a second bell.
   */
  readonly heard?: () => boolean;
}

export function TurnBanner({ own, heard }: TurnBannerProps) {
  const { t } = useI18n();
  const [shown, setShown] = useState(0);
  const heardRef = useRef(heard);
  heardRef.current = heard;
  useEffect(() => {
    if (own === 0) return;
    setShown(own);
    // Sound audit H1 (D316): the turn is heard too, not only seen and felt (iOS web has no vibration at all).
    if (heardRef.current?.() !== true) audio().play('sfx.island.turn');
    audio().haptic(TURN_HAPTIC_MS);
    const id = window.setTimeout(() => setShown(0), TURN_BANNER_MS);
    return () => window.clearTimeout(id);
  }, [own]);
  if (shown === 0) return null;
  return (
    <p key={shown} className="turn-banner" aria-hidden="true" data-testid="turn-banner">
      {t('ui.hud.yourTurn')}
    </p>
  );
}
