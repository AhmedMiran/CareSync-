import Link from "next/link";
export default function NotFound() {
  return (
    <main id="main" className="container section">
      <p className="eyebrow">404 · Page not found</p>
      <h1>We couldn’t find that page.</h1>
      <p>The link may be outdated, or the item may no longer be available.</p>
      <Link className="button primary" href="/dashboard">
        Go to your dashboard
      </Link>
    </main>
  );
}
