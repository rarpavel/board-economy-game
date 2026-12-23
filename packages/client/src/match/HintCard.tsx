/**
 * Ledger hint (#96, UX v2 §6.4, §6.12): one line after the action, the lowest card of the queue, gone after the
 * 5 s hint budget (D154) or when a newer hint arrives. A button (L04, L06, L08, L11) opens the filled panel.
 */
import { useEffect, useState } from 'react';
import { HINT_BUDGET_MS } from '@rollisle/protocol';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { useSeatName } from './seatNames.ts';
import type { RoomSession } from '../net/session.ts';
import { Button } from '../ui/index.ts';
import { requestHintAction } from './hintAction.ts';
import { hintView } from './hintText.ts';

export function HintCard({
  session,
  cellName,
}: {
  readonly session: RoomSession;
  /** Clarity audit r1 M7: names the cell an L04 offer asks for (the room's pack). */
  readonly cellName?: (cell: number) => string;
}) {
  const { t, locale } = useI18n();
  const seatName = useSeatName();
  const hint = session.hint;
  const config = session.welcome?.config ?? null;
  const [gone, setGone] = useState<typeof hint>(null);

  useEffect(() => {
    if (hint === null) return;
    const id = window.setTimeout(() => setGone(hint), HINT_BUDGET_MS);
    return () => window.clearTimeout(id);
  }, [hint]);

  if (hint === null || hint === gone || config === null || session.state?.status !== 'playing')
    return null;
  const view = hintView(hint, config, locale, t, seatName, cellName);
  if (view === null) return null;
  return (
    <aside className="hint-card" role="status" data-testid="hint" data-concept={hint.concept}>
      <p>{t(view.key, view.values)}</p>
      {view.button !== null && (
        <Button
          onClick={() => {
            if (view.button === null) return;
            requestHintAction(view.button.action);
            setGone(hint);
          }}
        >
          {t(view.button.key, view.button.values)}
        </Button>
      )}
    </aside>
  );
}
