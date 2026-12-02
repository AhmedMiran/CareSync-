import { ClinicDetail } from "@/features/clinics/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ClinicDetail id={(await params).id} />;
}
