/**
 * Plan I-L2: «Ціни / Назви / Чисто», the density of the island's labels, next to the camera buttons. Kept on the
 * device (`labelMode.ts`); the board follows it without the match screen in between.
 */
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Segmented } from '../ui/forms/Segmented.tsx';
import type { LabelMode } from './labels.ts';
import { setLabelMode, useLabelMode } from './labelMode.ts';

const MODES: readonly LabelMode[] = ['prices', 'names', 'clean'];

export function LabelDensity({ tone = 'light' }: { tone?: 'light' | 'hud' }) {
  const { t } = useI18n();
  const mode = useLabelMode();
  return (
    <Segmented
      value={mode}
      options={MODES.map((m) => ({ value: m, label: t(`ui.board.labels.${m}`) }))}
      onChange={setLabelMode}
      label={t('ui.board.labels')}
      hideLabel
      tone={tone}
      testId="label-density"
    />
  );
}
