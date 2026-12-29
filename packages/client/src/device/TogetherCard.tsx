/** «За одним пристроєм» among the ways to play on the hub (spec §25 З1000): what it is, and its own sheet. */
import { lazy, Suspense } from 'react';
import { importOrReloadOnce, reloadPage } from '../app/retryImport.ts';
import { keepInTabOverReload, tabStorage } from '../app/storage.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import { SheetOverlay } from '../ui/overlay/index.ts';
import type { DeviceSetup } from './deviceLink.ts';

const importForm = () => import('./TogetherForm.tsx');
const TogetherForm = lazy(async () => ({
  default: (await importOrReloadOnce(importForm, tabStorage(), keepInTabOverReload, reloadPage))
    .TogetherForm,
}));

export function TogetherCard({ onOpen }: { readonly onOpen: () => void }) {
  const { t } = useI18n();
  return (
    <section
      aria-labelledby="together-h"
      className="rl-card play-option"
      data-testid="play-together"
    >
      <h2 id="together-h">{t('ui.together.title')}</h2>
      <p className="meta">{t('ui.together.desc')}</p>
      <Button variant="secondary" data-testid="together-open" onClick={onOpen}>
        {t('ui.together.open')}
      </Button>
    </section>
  );
}

export function TogetherSheet({
  open,
  busy,
  onClose,
  onStart,
}: {
  readonly open: boolean;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onStart: (setup: DeviceSetup) => void;
}) {
  const { t } = useI18n();
  return (
    <SheetOverlay
      open={open}
      onClose={onClose}
      title={t('ui.together.title')}
      closeLabel={t('ui.common.close')}
      size="tall"
      testId="together-sheet"
    >
      <Suspense fallback={null}>
        <TogetherForm busy={busy} onStart={onStart} />
      </Suspense>
    </SheetOverlay>
  );
}
