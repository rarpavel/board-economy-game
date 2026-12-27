/**
 * Issue 100, texts-v1 §10 `rules_card_view` (spec §25 З491): put inside a rules card, it counts the card as read once
 * while the card stands (StrictMode runs effects twice). Draws nothing.
 */
import { useEffect, useRef } from 'react';
import type { EventProps } from '@rollisle/protocol';
import { analytics } from './instance.ts';

export type RulesCard = EventProps<'rules_card_view'>['card'];

export function CardSeen({ card }: { readonly card: RulesCard }) {
  const viewed = useRef(new Set<RulesCard>());
  useEffect(() => {
    if (viewed.current.has(card)) return;
    viewed.current.add(card);
    analytics().track('rules_card_view', { card, action: 'view' });
  }, [card]);
  return null;
}
