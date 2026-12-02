import { PrescriptionDetail } from "@/features/medical/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <PrescriptionDetail id={(await params).id} />;
}
