import { MedicalDetail } from "@/features/medical/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <MedicalDetail id={(await params).id} />;
}
