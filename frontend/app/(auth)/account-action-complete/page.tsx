import Link from "next/link";
export default function Page() {
  return (
    <main id="main" className="container section">
      <h1>Account action completed</h1>
      <p>The action link has been removed from the address bar.</p>
      <Link href="/login" className="button primary">
        Continue to sign in
      </Link>
    </main>
  );
}
