import { RecordEditor } from "@/features/medical/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <RecordEditor id={(await params).id} />;
}
