/**
 * «Поділитися» on the results (spec §25 З590, D850, texts-v1 §4.265): one tap opens the system's share menu with the
 * picture of the player's own result and a link to the game; where there is no such menu the picture is downloaded, and
 * where a download is dropped too it opens on the screen with the link beside it. Nothing goes to the server.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { siteOrigin } from '../app/siteOrigin.ts';
import type { BoardLook } from '../board/looks.ts';
import { formatAmount } from '../i18n/i18n.ts';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { skinName } from '../og/og.ts';
import { Button } from '../ui/index.ts';
import { Icon } from '../ui/icon/index.ts';
import { Modal } from '../ui/overlay/index.ts';
import { resultPicture as drawDefault, type PictureFacts } from './resultPicture.ts';
import { clockText } from './results.ts';
import { useSeatColour } from './seatColours.ts';
import { shareResult } from './shareResult.ts';

/** The picture is drawn once the win sequence (≤ 3.5 s) is over, so the menu opens within the tap that asked for it. */
const DRAW_AFTER_MS = 4000;

export interface ShareResultProps {
  readonly seat: number;
  readonly place: number;
  readonly players: number;
  readonly capital: number;
  readonly clockMs: number | null;
  readonly skin: string;
  readonly look: BoardLook | undefined;
  /** A line for the player (the match's toast). */
  readonly say: (line: string) => void;
  /** Tests pass a stub: jsdom has no canvas. */
  readonly draw?: (facts: PictureFacts) => Promise<Blob>;
}

export function ShareResult({
  seat,
  place,
  players,
  capital,
  clockMs,
  skin,
  look,
  say,
  draw = drawDefault,
}: ShareResultProps) {
  const { t, locale } = useI18n();
  /** The pawn on the picture has the colour the player had on the board (З570), not the colour of the turn order. */
  const colour = useSeatColour()(seat);
  const won = place === 1;
  const heading = won ? t('ui.results.won') : t('ui.results.placeTitle', { place });
  const facts: PictureFacts = {
    skin,
    player: colour,
    look,
    won,
    heading,
    field: t('ui.results.shareField', { skin: skinName(t, skin) }),
    tiles: [
      { label: t('ui.results.capital'), value: formatAmount(locale, capital) },
      { label: t('ui.results.sharePlayers'), value: String(players) },
      ...(clockMs === null
        ? []
        : [{ label: t('ui.results.shareClock'), value: clockText(clockMs) }]),
    ],
    address: new URL(siteOrigin()).host,
  };
  const text = t('ui.results.shareText', { result: heading, link: siteOrigin() });
  // The facts as text: the picture is drawn again only when something on it changed (the language, a late clock).
  const key = JSON.stringify(facts);
  const drawn = useRef<{ readonly key: string; readonly picture: Promise<Blob> } | null>(null);
  const picture = useCallback((): Promise<Blob> => {
    if (drawn.current?.key !== key) {
      const next = { key, picture: draw(JSON.parse(key) as PictureFacts) };
      drawn.current = next;
      // A failed drawing (the art did not load) is tried again on the next tap.
      next.picture.catch(() => {
        if (drawn.current === next) drawn.current = null;
      });
    }
    return drawn.current.picture;
  }, [key, draw]);
  useEffect(() => {
    const id = window.setTimeout(() => void picture().catch(() => undefined), DRAW_AFTER_MS);
    return () => window.clearTimeout(id);
  }, [picture]);

  const [busy, setBusy] = useState(false);
  /** The picture's URL while it is on the screen. */
  const [shown, setShown] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (shown === null) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);

  const share = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const blob = await picture();
      const outcome = await shareResult(blob, text);
      if (outcome === 'saved') say(t('ui.results.shareSaved'));
      if (outcome === 'show') {
        setShown(URL.createObjectURL(blob));
        setOpen(true);
      }
    } catch {
      say(t('ui.results.shareFailed'));
    } finally {
      setBusy(false);
    }
  };
  const canShareText = typeof navigator.share === 'function';
  const sendLink = async (): Promise<void> => {
    if (canShareText) {
      await navigator.share({ text }).catch(() => undefined);
      return;
    }
    const copied = await navigator.clipboard?.writeText(siteOrigin()).then(
      () => true,
      () => false,
    );
    say(copied === true ? t('ui.friends.copied') : siteOrigin());
  };

  return (
    <>
      <Button
        className="results-share"
        data-testid="results-share"
        aria-label={t('ui.results.shareA11y')}
        aria-busy={busy || undefined}
        onClick={() => void share()}
      >
        <Icon name="share" size={20} />
        <span className="results-share-label">{t('ui.results.share')}</span>
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t('ui.results.shareShowTitle')}
        description={t('ui.results.shareShow')}
        closeLabel={t('ui.common.close')}
        testId="results-share-show"
        actions={
          <Button
            variant="primary"
            data-testid="results-share-link"
            onClick={() => void sendLink()}
          >
            {t(canShareText ? 'ui.results.shareLink' : 'ui.friends.copyLink')}
          </Button>
        }
      >
        {shown !== null && (
          <img
            className="results-share-picture"
            data-testid="results-share-picture"
            src={shown}
            alt={[heading, ...facts.tiles.map((x) => `${x.label}: ${x.value}`)].join(', ')}
          />
        )}
      </Modal>
    </>
  );
}
