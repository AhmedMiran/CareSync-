import { SchedulingEditor } from "@/features/scheduling/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <SchedulingEditor kind="leave" id={(await params).id} />;
}
