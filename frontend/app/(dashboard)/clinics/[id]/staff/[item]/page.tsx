import { StaffDetail } from "@/features/clinics/staff";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string; item: string }>;
}) {
  const p = await params;
  return <StaffDetail clinic={p.id} id={p.item} invitation={false} />;
}
