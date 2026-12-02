import type { Metadata } from "next";
import { ClinicRegistration } from "@/features/clinics/registration";

export const metadata: Metadata = {
  title: "Register a clinic | CareSync",
  description:
    "Apply to bring your clinic to CareSync. We’ll email a verification link after you submit.",
};

export default function Page() {
  return <ClinicRegistration />;
}
