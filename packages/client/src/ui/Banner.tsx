/** Banner (connection and system: dark; hint: honey; warning: pink) and toast of the design system (#92 part a). */
import type { ReactNode } from 'react';

export function Banner({
  children,
  tone = 'system',
  role = 'status',
  className,
  id,
  testId,
}: {
  children?: ReactNode;
  tone?: 'system' | 'hint' | 'warn';
  /** `alert` for an error the player must hear now («Немає зв'язку»), `status` otherwise. */
  role?: 'status' | 'alert';
  /** A screen's own hook for placing it (`banner` in the match frame); the look stays the banner's. */
  className?: string;
  id?: string;
  testId?: string;
}) {
  const cls = ['rl-banner', tone === 'system' ? '' : tone, className ?? '']
    .filter(Boolean)
    .join(' ');
  return (
    <p className={cls} role={role} id={id} data-testid={testId}>
      {children}
    </p>
  );
}

export function Toast({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p className="rl-toast" role="status" data-testid={testId}>
      {children}
    </p>
  );
}

/** «+64» / «−64» amount with colour and sign (never colour alone). */
export function Delta({ amount, text }: { amount: number; text: string }) {
  return <span className={`num ${amount >= 0 ? 'rl-plus' : 'rl-minus'}`}>{text}</span>;
}
