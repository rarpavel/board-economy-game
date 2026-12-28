/**
 * «QR-код» of the waiting room (spec §25 З660, D920, texts-v1 §4.300): friends in the same place point a phone's camera
 * at it and come in by the same link «Поділитися» sends. The code is drawn here, no service sees the link. It opens
 * over the room, so the seats and «Старт» keep their place, and closes by itself once no seat is open.
 */
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { Button } from '../ui/index.ts';
import { Modal } from '../ui/overlay/index.ts';
import { qrModules } from '../ui/qr.ts';

/** Light modules a reader needs around the code. */
const QUIET = 4;

export interface RoomQrProps {
  readonly link: string;
  readonly code: string;
  readonly people: number;
  readonly seats: number;
}

export function RoomQr({ link, code, people, seats }: RoomQrProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const full = people >= seats;
  // The last seat is taken: closed for good, so a friend who leaves does not open it again.
  if (open && full) setOpen(false);
  const drawn = useMemo(() => {
    const modules = qrModules(link);
    if (modules === null) return null;
    const path = modules
      .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + QUIET} ${y + QUIET}h1v1h-1z` : '')))
      .join('');
    return { path, size: modules.length + 2 * QUIET };
  }, [link]);
  if (drawn === null || full) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="room-qr-open">
        {t('ui.room.qr')}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('ui.room.qrTitle')}
        description={t('ui.room.qrHow')}
        closeLabel={t('ui.common.close')}
        testId="room-qr"
      >
        <svg
          className="room-qr-code"
          viewBox={`0 0 ${drawn.size} ${drawn.size}`}
          role="img"
          aria-label={t('ui.room.qrA11y', { code })}
          shapeRendering="crispEdges"
        >
          <rect width={drawn.size} height={drawn.size} className="room-qr-paper" />
          <path d={drawn.path} className="room-qr-ink" />
        </svg>
        <p className="room-qr-count" role="status" data-testid="room-qr-count">
          {t('ui.room.peopleCount', { people, seats })}
        </p>
      </Modal>
    </>
  );
}
