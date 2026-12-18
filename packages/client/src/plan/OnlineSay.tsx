/**
 * Issue 106 (UX v2 §7.2): «Зв'язок відновлено» once the connection comes back. The drop itself is the visible
 * «Перепідключення…» status banner; this hidden polite line speaks only the way back.
 */
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';

export function OnlineSay({ dropped }: { dropped: boolean }) {
  const { t } = useI18n();
  const was = useRef(dropped);
  const [line, setLine] = useState('');
  useEffect(() => {
    if (was.current && !dropped) setLine(t('ui.a11y.say.online'));
    if (dropped) setLine('');
    was.current = dropped;
  }, [dropped, t]);
  return (
    <p className="visually-hidden" aria-live="polite" data-testid="say-online">
      {line}
    </p>
  );
}
