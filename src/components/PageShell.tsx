import type { ReactNode } from 'react';

type PageShellProps = {
  children: ReactNode;
  className?: string;
  centered?: boolean;
};

export function PageShell({ children, className = '', centered = false }: PageShellProps) {
  return <div className={`page-shell${centered ? ' page-shell-centered' : ''} ${className}`}>{children}</div>;
}
