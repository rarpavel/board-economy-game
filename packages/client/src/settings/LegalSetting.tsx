/**
 * Settings → «Документи» (legal audit 22.12, privacy R2, consumer A6): the terms, the privacy policy and the refund
 * policy on the studio site, the licences of the open source code in the build, and who runs the game with the address to write to. Shown to every player, also before
 * the server answers, unlike «Приватність».
 */
import { bundledSite } from '../app/siteOrigin.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import type { MessageKey } from '../i18n/i18n.ts';
import { Icon, type IconName } from '../ui/icon/index.ts';
import { legalUrl, OPERATOR_EMAIL, type LegalDoc } from '../legal/links.ts';
import { Section } from './Section.tsx';
import { SettingName } from './SettingRow.tsx';

/** Round-5 audit ui-1 L7, ui-5 L5: each document its own icon; «external» says the row opens outside the game. */
const DOCS: readonly {
  readonly doc: LegalDoc;
  readonly icon: IconName;
  readonly label: MessageKey;
}[] = [
  { doc: 'terms', icon: 'log', label: 'ui.legal.terms' },
  { doc: 'privacy', icon: 'lock', label: 'ui.legal.privacy' },
  { doc: 'refund', icon: 'undo', label: 'ui.legal.refund' },
];

export function LegalSetting() {
  const { t, locale } = useI18n();
  return (
    <Section title={t('ui.settings.legal')}>
      {DOCS.map(({ doc, icon, label }) => (
        <a
          key={doc}
          className="rl-set-row rl-set-link"
          href={legalUrl(doc, locale)}
          target="_blank"
          rel="noopener noreferrer"
          data-testid={`legal-${doc}`}
        >
          <SettingName icon={icon} label={t(label)} />
          <span className="visually-hidden">{t('ui.legal.newTab')}</span>
          <Icon name="external" size={18} className="rl-set-link-arrow" />
        </a>
      ))}
      {/* The licences of the bundled packages and fonts; the build writes the file (scripts/notices.ts). */}
      <a
        className="rl-set-row rl-set-link"
        href={`${bundledSite() ?? ''}${import.meta.env.BASE_URL}third-party-notices.txt`}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="legal-licenses"
      >
        <SettingName icon="code" label={t('ui.legal.licenses')} />
        <span className="visually-hidden">{t('ui.legal.newTab')}</span>
        <Icon name="external" size={18} className="rl-set-link-arrow" />
      </a>
      {/* Round-5 audit ui-1 L7, ui-5 L5: the address, the only way to write from the game, is a whole row to tap. */}
      <div className="rl-set-operator" data-testid="legal-operator">
        <p className="rl-set-row rl-set-operator-text">{t('ui.legal.operator')}</p>
        <a className="rl-set-row rl-set-link" href={`mailto:${OPERATOR_EMAIL}`}>
          <SettingName icon="mail" label={OPERATOR_EMAIL} />
        </a>
      </div>
    </Section>
  );
}
