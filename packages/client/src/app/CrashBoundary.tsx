/**
 * Top-level error boundary (issue 74, issue 128 decision 1 «client crashes»): a render error shows a short screen with a
 * reload button instead of a blank page and is reported (tag boundary:react). The match lives on the server, so a
 * reload brings the player back into it.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import { reportCrash } from './sentry.ts';
import { reloadPage } from './retryImport.ts';
import { matchSurvivesReload } from './storage.ts';

function CrashScreen() {
  const { t } = useI18n();
  return (
    <main className="rl-crash" role="alert" data-testid="crash">
      <h1>{t('ui.crash.title')}</h1>
      {/* Compat audit r2 M4: no promise of the match when the reload cannot bring it back. */}
      {matchSurvivesReload() && <p>{t('ui.crash.text')}</p>}
      <Button onClick={() => void reloadPage()}>{t('ui.crash.reload')}</Button>
    </main>
  );
}

export class CrashBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  override state = { crashed: false };

  static getDerivedStateFromError(): { crashed: boolean } {
    return { crashed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('client crash', error, info.componentStack);
    reportCrash(error);
  }

  override render(): ReactNode {
    return this.state.crashed ? <CrashScreen /> : this.props.children;
  }
}
