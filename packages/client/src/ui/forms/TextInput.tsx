/**
 * A one-line text field (scenario audit g6 F6-H1, «Змінити нік» in Profile): the native input with the kit's look, so a
 * screen needs no bare `<input>` (re-audit u5 M5). The label stays the screen's own `<label>` around it.
 */
import type { InputHTMLAttributes } from 'react';

export type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>;

export function TextInput({ className, ...rest }: TextInputProps) {
  return (
    <input
      type="text"
      className={className === undefined ? 'rl-text-input' : `rl-text-input ${className}`}
      {...rest}
    />
  );
}
