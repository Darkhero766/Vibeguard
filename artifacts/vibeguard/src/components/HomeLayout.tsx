import type { ReactNode } from 'react';
import { Nav } from './Nav';
import { DashboardFooter } from './DashboardFooter';
import './HomeLayout.css';

export function HomeLayout({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex min-h-[100dvh] flex-col bg-background">
      <Nav />
      <main className={`home-layout relative isolate flex-1 ${className}`}>
        <div
          aria-hidden="true"
          className="vg-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-[340px] opacity-50"
        />
        {children}
      </main>
      <DashboardFooter onHome={false} />
    </div>
  );
}
