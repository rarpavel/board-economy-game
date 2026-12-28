/**
 * Top-level error boundary (issue 74, issue 128 decision 1 «client crashes»): a render error shows a short screen with a
 * reload button and a letter to support (З670) instead of a blank page, and is reported (tag boundary:react). The match lives on the server, so a
 * reload brings the player back into it.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { ReportProblem } from '../settings/ReportProblem.tsx';
import { Button } from '../ui/index.ts';
import { reportCrash } from './sentry.ts';
import { reloadPage } from './retryImport.ts';
import { matchSurvivesReload } from './storage.ts';

function CrashScreen({ error }: { readonly error: unknown }) {
  const { t } = useI18n();
  return (
    <main className="rl-crash" role="alert" data-testid="crash">
      <h1>{t('ui.crash.title')}</h1>
      {/* Compat audit r2 M4: no promise of the match when the reload cannot bring it back. */}
      {matchSurvivesReload() && <p>{t('ui.crash.text')}</p>}
      <Button onClick={() => void reloadPage()}>{t('ui.crash.reload')}</Button>
      <div className="rl-set-card">
        <ReportProblem error={error} />
      </div>
    </main>
  );
}

export class CrashBoundary extends Component<
  { children: ReactNode },
  { crashed: boolean; error?: unknown }
> {
  override state: { crashed: boolean; error?: unknown } = { crashed: false };

  static getDerivedStateFromError(error: unknown): { crashed: boolean; error: unknown } {
    return { crashed: true, error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('client crash', error, info.componentStack);
    reportCrash(error);
  }

  override render(): ReactNode {
    return this.state.crashed ? <CrashScreen error={this.state.error} /> : this.props.children;
  }
}
