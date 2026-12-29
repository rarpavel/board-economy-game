/**
 * The choice of the field where a match is set up (spec §25 З740, D1000, texts-v1 §4.330): the «Грати» sheet of the hub
 * and the waiting room show the field as a small picture with its name; «Змінити» opens the pictures of all fields and
 * «Випадкове» over the screen, so the seats and «Старт» keep their place. The pictures are cut from the hub's stills
 * (about 10 kB each) and load when they are first on screen, not with the hub.
 */
import { useId, useState } from 'react';
import { skinName } from '../og/og.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import fantasy from '../screens/hub/thumb-fantasy.webp';
import island from '../screens/hub/thumb-island.webp';
import reef from '../screens/hub/thumb-reef.webp';
import space from '../screens/hub/thumb-space.webp';
import steam from '../screens/hub/thumb-steam.webp';
import ua from '../screens/hub/thumb-ua.webp';
import { Button, Icon } from '../ui/index.ts';
import { Modal } from '../ui/overlay/index.ts';
import { DEFAULT_ROOM_SKIN, freeFields, type FieldChoice } from './roomSkin.ts';
import './fieldPicker.css';

/** 400×250 cuts of `screens/hub/still-*.webp`. */
const THUMBS: Readonly<Record<string, string>> = {
  [DEFAULT_ROOM_SKIN]: ua,
  'skin.island': island,
  'skin.fantasy': fantasy,
  'skin.space': space,
  'skin.steam': steam,
  'skin.reef': reef,
};

/** The small picture of a field; null for one without its own (a field from the shop, a newer server's). */
export function fieldThumb(skin: string): string | null {
  return (Object.hasOwn(THUMBS, skin) ? THUMBS[skin] : undefined) ?? null;
}

const W = 160;
const H = 100;

function FieldArt({ skin }: { readonly skin: string }) {
  const src = fieldThumb(skin);
  return src === null ? (
    <span className="field-art" aria-hidden="true" />
  ) : (
    <img className="field-art" src={src} alt="" decoding="async" draggable={false} />
  );
}

/** «Випадкове»: a strip of every field it may draw. */
export function RandomFieldArt() {
  const fields = freeFields().filter((f) => fieldThumb(f) !== null);
  const strip = W / fields.length;
  return (
    <svg
      className="skin-preview field-art"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      {fields.map((f, i) => (
        <svg
          key={f}
          x={i * strip}
          width={strip}
          height={H}
          viewBox={`${(W - strip) / 2} 0 ${strip} ${H}`}
        >
          <image href={fieldThumb(f) ?? undefined} width={W} height={H} />
        </svg>
      ))}
    </svg>
  );
}

export interface FieldPickerProps {
  /** The field on now: the room's, or on the hub the one the next match gets. */
  readonly skin: string;
  /** «Випадкове» is on: `skin` was drawn for this match. */
  readonly random: boolean;
  /** Absent for a guest of a room: they see the field, the host picks it. */
  readonly onPick?: ((choice: FieldChoice) => void) | undefined;
  readonly disabled?: boolean;
  /** Test id of the line with the field's name. */
  readonly testId: string;
}

export function FieldPicker({ skin, random, onPick, disabled = false, testId }: FieldPickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const noteId = useId();
  const canPick = onPick !== undefined && !disabled;
  // The host role or the connection went away: closed for good.
  if (open && !canPick) setOpen(false);
  const free = freeFields();
  // A bought field stays in the list while it is the one in use.
  const fields = free.includes(skin) ? free : [skin, ...free];
  const pick = (choice: FieldChoice): void => {
    setOpen(false);
    onPick?.(choice);
  };
  return (
    <div className="field-row">
      <FieldArt skin={skin} />
      <div className="field-row-text">
        <p data-testid={testId} aria-live="polite">
          {t('ui.room.field', { skin: skinName(t, skin) })}
        </p>
        {random && onPick !== undefined && (
          <p className="field-row-note" data-testid={`${testId}-random`}>
            {t('ui.field.randomOn')}
          </p>
        )}
      </div>
      {onPick !== undefined && (
        <Button
          disabled={disabled}
          aria-label={t('ui.field.changeA11y')}
          data-testid={`${testId}-change`}
          onClick={() => setOpen(true)}
        >
          {t('ui.field.change')}
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('ui.field.title')}
        closeLabel={t('ui.common.close')}
        testId="field-picker"
      >
        <ul className="field-grid">
          {fields.map((f) => {
            const on = !random && f === skin;
            return (
              <li key={f}>
                <Button
                  className="field-tile"
                  aria-pressed={on}
                  data-autofocus={on ? '' : undefined}
                  data-field={f}
                  onClick={() => pick({ skin: f })}
                >
                  <FieldArt skin={f} />
                  <span className="field-tile-name">{skinName(t, f)}</span>
                  {on && <Mark />}
                </Button>
              </li>
            );
          })}
          <li>
            <Button
              className="field-tile"
              aria-pressed={random}
              aria-describedby={noteId}
              data-autofocus={random ? '' : undefined}
              data-field="random"
              onClick={() => pick('random')}
            >
              <RandomFieldArt />
              <span className="field-tile-name">{t('ui.field.random')}</span>
              <span id={noteId} className="field-tile-note">
                {t('ui.field.randomDesc')}
              </span>
              {random && <Mark />}
            </Button>
          </li>
        </ul>
      </Modal>
    </div>
  );
}

function Mark() {
  return (
    <span className="field-tile-mark" aria-hidden="true">
      <Icon name="check" size={16} />
    </span>
  );
}
