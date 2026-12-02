import Link from "next/link";
import { statusMessages } from "@/lib/errors";
export default function Page() {
  return (
    <main id="main" className="container section">
      <p className="eyebrow">429</p>
      <h1>{statusMessages[429]}</h1>
      <Link className="button primary" href="/dashboard">
        Continue
      </Link>
    </main>
  );
}
