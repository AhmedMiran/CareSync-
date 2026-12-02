import { StaffPage } from "@/features/clinics/staff";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <StaffPage kind="invitations" clinic={(await params).id} />;
}
