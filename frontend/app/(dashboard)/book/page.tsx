import { Booking } from "@/features/appointments/booking";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ clinic?: string; doctor?: string }>;
}) {
  const p = await searchParams;
  return <Booking initialClinic={p.clinic} initialDoctor={p.doctor} />;
}
