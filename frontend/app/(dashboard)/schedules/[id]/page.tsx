import { SchedulingEditor } from "@/features/scheduling/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <SchedulingEditor kind="schedules" id={(await params).id} />;
}
