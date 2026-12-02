import type { Metadata } from "next";
import { ClinicRequestVerification } from "@/features/clinics/verification";

export const metadata: Metadata = {
  title: "Verify clinic email | CareSync",
  description: "Verify the email address for your CareSync clinic application.",
  referrer: "no-referrer",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const query = await searchParams;
  const token =
    typeof query.token === "string" ? query.token.trim() : "";

  return <ClinicRequestVerification token={token} />;
}
