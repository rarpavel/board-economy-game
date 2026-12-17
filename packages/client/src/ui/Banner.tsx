/** Banner (connection and system: dark; hint: honey; warning: pink) and toast of the design system (#92 part a). */
import type { ReactNode } from 'react';

export function Banner({
  children,
  tone = 'system',
  testId,
}: {
  children: ReactNode;
  tone?: 'system' | 'hint' | 'warn';
  testId?: string;
}) {
  const cls = tone === 'system' ? 'rl-banner' : `rl-banner ${tone}`;
  return (
    <p className={cls} role="status" data-testid={testId}>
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
