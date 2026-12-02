import Link from "next/link";
import { statusMessages } from "@/lib/errors";
export default function Page() {
  return (
    <main id="main" className="container section">
      <p className="eyebrow">401</p>
      <h1>{statusMessages[401]}</h1>
      <Link className="button primary" href="/login">
        Continue
      </Link>
    </main>
  );
}
