/**
 * Kit section of the form controls (line B): every variant on one block, copy from the catalogue. The kit page picks
 * up `KitSection` from each `ui/<group>/kit.tsx`.
 */
import { useState } from 'react';
import type { MessageKey } from '../../i18n/i18n.ts';
import { useI18n } from '../../i18n/I18nProvider.tsx';
import { Checkbox, Segmented, Select, Slider, Stepper, Switch } from './index.ts';

const MOTION = ['normal', 'fast', 'none'] as const;
type Motion = (typeof MOTION)[number];
const ECONOMY = ['auto', 'on', 'off'] as const;
type Economy = (typeof ECONOMY)[number];
const LEVELS = ['auto', 'easy', 'intermediate', 'medium'] as const;
type Level = (typeof LEVELS)[number];

export function KitSection() {
  const { t } = useI18n();
  const [sound, setSound] = useState(true);
  const [vibration, setVibration] = useState(false);
  const [hints, setHints] = useState(true);
  const [leftHand, setLeftHand] = useState(false);
  const [motion, setMotion] = useState<Motion>('normal');
  const [economy, setEconomy] = useState<Economy>('auto');
  const [scale, setScale] = useState(150);
  const [level, setLevel] = useState<Level>('auto');
  const [music, setMusic] = useState(60);
  const musicName = t('ui.settings.music');
  return (
    <section data-testid="kit-forms" className="kit-block">
      <Switch label={t('ui.settings.sound')} checked={sound} onChange={setSound} />
      <Switch label={t('ui.settings.vibration')} checked={vibration} onChange={setVibration} />
      <Switch label={t('ui.settings.leftHand')} checked onChange={() => undefined} disabled />
      <Checkbox label={t('ui.settings.hints')} checked={hints} onChange={setHints} />
      <Checkbox label={t('ui.settings.leftHand')} checked={leftHand} onChange={setLeftHand} />
      <Segmented
        label={t('ui.settings.motion')}
        value={motion}
        onChange={setMotion}
        options={MOTION.map((c) => ({
          value: c,
          label: t(`ui.settings.motion.${c}` as MessageKey),
        }))}
      />
      <Segmented
        label={t('ui.settings.economy')}
        tone="hud"
        value={economy}
        onChange={setEconomy}
        options={ECONOMY.map((c) => ({
          value: c,
          label: t(`ui.settings.economy.${c}` as MessageKey),
        }))}
      />
      <Slider
        label={t('ui.settings.textScale')}
        value={scale}
        min={100}
        max={200}
        step={10}
        onChange={setScale}
        valueText={(v) => `${v}%`}
      />
      <Slider
        label={t('ui.settings.effects')}
        value={30}
        min={0}
        max={100}
        onChange={() => undefined}
        disabled
      />
      <Select
        label={t('ui.settings.botLevel')}
        value={level}
        onChange={setLevel}
        options={LEVELS.map((c) => ({
          value: c,
          label: t(`ui.settings.botLevel.${c}` as MessageKey),
        }))}
      />
      <Stepper
        label={musicName}
        value={music}
        min={0}
        max={100}
        step={10}
        onChange={setMusic}
        format={(v) => t('ui.settings.volumeValue', { value: String(v) })}
        downLabel={t('ui.settings.volumeDown', { name: musicName })}
        upLabel={t('ui.settings.volumeUp', { name: musicName })}
      />
    </section>
  );
}
