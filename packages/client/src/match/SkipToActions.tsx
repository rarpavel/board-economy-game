import { useId } from 'react';
import { useI18n } from '../i18n/I18nProvider.tsx';
import { focusActions } from '../plan/matchKeys.ts';
import { shortcutsOn } from '../settings/shortcuts.ts';
import { Button } from '../ui/index.ts';

/**
 * Spec §25 З41 (scenario audit r1 group 7 M6): the first Tab stop of the match, shown only under keyboard focus.
 * «До дій» moves focus to the moment's action; its description names the keys (Enter, B and T when on, the arrows of
 * the board, Esc).
 */
export function SkipToActions() {
  const { t } = useI18n();
  const id = useId();
  return (
    <>
      <Button
        className="skip-to-actions"
        aria-describedby={id}
        data-testid="skip-to-actions"
        onClick={() => focusActions(document)}
      >
        {t('ui.keys.skip')}
      </Button>
      <span id={id} className="visually-hidden">
        {t(shortcutsOn() ? 'ui.keys.hint' : 'ui.keys.hintOff')}
      </span>
    </>
  );
}
