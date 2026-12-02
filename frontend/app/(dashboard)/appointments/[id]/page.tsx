import { AppointmentDetail } from "@/features/appointments/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <AppointmentDetail id={(await params).id} />;
}
