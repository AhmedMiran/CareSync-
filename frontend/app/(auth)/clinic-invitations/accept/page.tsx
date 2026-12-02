import type { Metadata } from "next";
import { ClinicInvitationAcceptance } from "@/features/clinics/clinic-invitation-acceptance";

export const metadata: Metadata = {
  title: "Accept clinic invitation | CareSync",
  description: "Sign in to accept your CareSync clinic administrator invitation.",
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

  return <ClinicInvitationAcceptance token={token} />;
}
