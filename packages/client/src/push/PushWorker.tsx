/** Registers the service worker once and keeps its push texts in the app's current language (issue 120). */
import { useEffect } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { pushTextsOf, registerWorker, storePushTexts } from './worker.ts';

export function PushWorker() {
  const { t } = useI18n();
  useEffect(() => registerWorker(), []);
  useEffect(() => {
    void storePushTexts(pushTextsOf(t));
  }, [t]);
  return null;
}
