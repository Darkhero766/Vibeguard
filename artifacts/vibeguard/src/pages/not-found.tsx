import { HomeLayout } from '@/components/HomeLayout';

export default function NotFound() {
  return (
    <HomeLayout>
      <div className="home-wrap home-body">
        <section className="home-sheet bg-[var(--lemon)]">
          <p className="home-label">Error 404</p>
          <h1 className="home-heading">Page not found</h1>
          <p className="mt-5">This link may be out of date. Return home to continue.</p>
          <a href="/" className="home-button mt-8">Back to home →</a>
        </section>
      </div>
    </HomeLayout>
  );
}
