/**
 * Buttons of the design system (#92 part a): the context button (64 pt, one per screen, pending spinner, critical outline in
 * the last 5 s), the secondary button (48 pt) and the text button for destructive or minor actions (44 pt).
 * Audit r2 H23: the primary is one look (`rl-cta`, clay with a lip) in two sizes: `hero` (the context button) and `md`
 * (a primary inside a card or a row, 44 pt, smaller lip). There is no other primary class.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'type'>;

export interface ContextButtonProps extends Native {
  readonly children: ReactNode;
  /** Small text after the label: a key hint or the seconds left. */
  readonly sub?: ReactNode;
  /** Waiting for the server (after 300 ms): spinner, still focusable. */
  readonly busy?: boolean;
  /** Last 5 s of the decision timer: danger outline (with the digits in `sub`). */
  readonly critical?: boolean;
  readonly className?: string;
}

export function ContextButton({
  children,
  sub,
  busy = false,
  critical = false,
  className,
  ...rest
}: ContextButtonProps) {
  const cls = ['rl-cta', critical ? 'critical' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls} aria-busy={busy || undefined} {...rest}>
      {busy && <span className="spin" aria-hidden="true" />}
      {children}
      {sub !== undefined && <span className="sub num">{sub}</span>}
    </button>
  );
}

export interface ButtonProps extends Native {
  readonly children: ReactNode;
  readonly variant?: 'primary' | 'secondary' | 'text';
  readonly className?: string | undefined;
}

const BASE: Readonly<Record<NonNullable<ButtonProps['variant']>, string>> = {
  primary: 'rl-cta rl-cta-md',
  secondary: 'rl-btn2',
  text: 'rl-btn-text',
};

export function Button({ children, variant = 'secondary', className, ...rest }: ButtonProps) {
  const base = BASE[variant];
  return (
    <button type="button" className={[base, className ?? ''].filter(Boolean).join(' ')} {...rest}>
      {children}
    </button>
  );
}
