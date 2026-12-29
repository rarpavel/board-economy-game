/**
 * Settings → «Допомога» (safety audit r1 H5, D321): a row to write to support, a row to report a problem (З670), and what
 * to put in the letter so the operator can find the player (docs/ops/support.md). Shown to every player, also before the server answers.
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { OPERATOR_EMAIL } from '../legal/links.ts';
import { Section } from './Section.tsx';
import { ReportProblem } from './ReportProblem.tsx';
import { SettingName } from './SettingRow.tsx';
import { WrongAge } from './WrongAge.tsx';

export function HelpSetting() {
  const { t } = useI18n();
  const href = `mailto:${OPERATOR_EMAIL}?subject=${encodeURIComponent(t('ui.help.subject'))}`;
  return (
    <Section title={t('ui.help.title')}>
      <a className="rl-set-row rl-set-link" href={href} data-testid="help-write">
        <SettingName icon="help" label={t('ui.help.write')} />
      </a>
      <ReportProblem />
      <p className="rl-set-row rl-set-note" data-testid="help-note">
        {t('ui.help.note')}
      </p>
      <WrongAge />
    </Section>
  );
}
