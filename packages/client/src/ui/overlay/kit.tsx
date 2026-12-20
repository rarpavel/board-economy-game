/** Kit v2 section of the overlays (line C): a button per overlay; the overlays themselves open on top of the kit. */
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { formatAmount } from '../../i18n/i18n.ts';
import { ConfirmModal, Modal, Popover, SheetOverlay, ToastStack, useToastQueue } from './index.ts';

export function KitSection() {
  const { t, locale } = useI18n();
  const [sheet, setSheet] = useState(false);
  const toasts = useToastQueue();
  const n = (v: number): string => formatAmount(locale, v);
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [pop, setPop] = useState(false);
  const anchor = useRef<HTMLButtonElement | null>(null);
  return (
    <section className="kit-block" data-testid="kit-overlay">
      <div className="kit-row">
        <button
          type="button"
          className="rl-btn2"
          onClick={() => setModal(true)}
          data-testid="kit-open-modal"
        >
          {t('ui.match.leave')}
        </button>
        <button
          type="button"
          className="rl-btn2"
          onClick={() => setConfirm(true)}
          data-testid="kit-open-confirm"
        >
          {t('ui.match.surrender')}
        </button>
        <button
          ref={anchor}
          type="button"
          className="rl-btn2"
          aria-expanded={pop}
          aria-controls="kit-popover"
          onClick={() => setPop((p) => !p)}
          data-testid="kit-open-popover"
        >
          {t('ui.glossary.title')}
        </button>
        <button
          type="button"
          className="rl-btn2"
          onClick={() => setSheet(true)}
          data-testid="kit-open-sheet"
        >
          {t('ui.property.open')}
        </button>
        <button
          type="button"
          className="rl-btn2"
          onClick={() => toasts.push(t('ui.card.gain', { amount: n(120) }), { tone: 'gain' })}
          data-testid="kit-push-toast"
        >
          {t('ui.card.gain', { amount: n(120) })}
        </button>
      </div>
      <SheetOverlay
        open={sheet}
        onClose={() => setSheet(false)}
        title={t('ui.property.open')}
        group="d"
        eyebrow="D"
        closeLabel={t('ui.match.cancel')}
        testId="kit-sheet-overlay"
      >
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rl-btn2">
            D-{i} · {n(i * 60)}
          </div>
        ))}
      </SheetOverlay>
      <ToastStack
        toasts={toasts.toasts}
        onDismiss={toasts.dismiss}
        label={t('ui.glossary.title')}
        testId="kit-toasts"
      />
      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={t('ui.match.leave')}
        description={t('ui.match.leaveInfo')}
        closeLabel={t('ui.match.cancel')}
        testId="kit-modal"
        actions={
          <button type="button" className="rl-btn2" onClick={() => setModal(false)}>
            {t('ui.match.cancel')}
          </button>
        }
      />
      <ConfirmModal
        open={confirm}
        danger
        title={t('ui.match.surrender')}
        description={t('ui.match.surrenderInfo')}
        confirmLabel={t('ui.match.surrender')}
        cancelLabel={t('ui.match.cancel')}
        onConfirm={() => setConfirm(false)}
        onCancel={() => setConfirm(false)}
        testId="kit-confirm"
      />
      <Popover
        id="kit-popover"
        open={pop}
        anchor={anchor}
        onClose={() => setPop(false)}
        label={t('ui.glossary.title')}
        testId="kit-popover"
      >
        {t('ui.debt.hint')}
      </Popover>
    </section>
  );
}
