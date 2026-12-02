import Link from "next/link";
import { HeartPulse } from "lucide-react";
export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="CareSync home">
      <span>
        <HeartPulse size={24} aria-hidden="true" />
      </span>
      CareSync<span className="brand-dot">.</span>
    </Link>
  );
}
