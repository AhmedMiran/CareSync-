import Link from "next/link";
import { statusMessages } from "@/lib/errors";
export default function Page() {
  return (
    <main id="main" className="container section">
      <p className="eyebrow">503</p>
      <h1>{statusMessages[503]}</h1>
      <Link className="button primary" href="/dashboard">
        Continue
      </Link>
    </main>
  );
}
