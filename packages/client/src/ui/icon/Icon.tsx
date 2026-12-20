/**
 * Icon of the Rollisle set (UI redesign line A). Draws with currentColor, so the parent's `color` tints it.
 * Decorative by default (hidden from screen readers); pass `label` when the icon alone carries meaning.
 */
import { useLayoutEffect, type CSSProperties } from 'react';
import type { IconName } from './icons.ts';
import { ensureIconSprite, symbolId } from './sprite.ts';
import './icon.css';

export interface IconProps {
  name: IconName;
  /** Size in CSS px of the 24 grid; rendered in rem so it follows the user's font size. Default 24. */
  size?: number;
  /** Accessible name. Without it the icon is decorative. */
  label?: string;
  className?: string;
}

export function Icon({ name, size, label, className }: IconProps) {
  useLayoutEffect(() => ensureIconSprite(), []);
  const style: CSSProperties | undefined =
    size === undefined ? undefined : { width: `${size / 16}rem`, height: `${size / 16}rem` };
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true as const };
  return (
    <svg
      className={className ? `rl-icon ${className}` : 'rl-icon'}
      viewBox="0 0 24 24"
      focusable="false"
      style={style}
      {...a11y}
    >
      <use href={`#${symbolId(name)}`} />
    </svg>
  );
}
