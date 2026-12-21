import { useId, type ReactNode } from 'react';

/** A titled card of settings rows; the match menu (redesign M2) uses the same cards. */
export function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="rl-set-sec" aria-labelledby={id}>
      <h2 id={id} className="rl-set-sec-title">
        {title}
      </h2>
      <div className="rl-set-card">{children}</div>
    </section>
  );
}
