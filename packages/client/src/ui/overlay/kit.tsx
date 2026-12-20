/** Kit v2 section of the overlays (line C): a button per overlay; the overlays themselves open on top of the kit. */
import { useRef, useState } from 'react';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { ConfirmModal, Modal, Popover } from './index.ts';

export function KitSection() {
  const { t } = useI18n();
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
      </div>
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
