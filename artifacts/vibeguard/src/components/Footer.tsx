import { DashboardFooter } from './DashboardFooter';

export function Footer() {
  return (
    <DashboardFooter onHome={false} description={
      <>Review your code with <a href="/foxy" className="underline underline-offset-4">Foxy</a> and check your website with SUE.</>
    } />
  );
}
