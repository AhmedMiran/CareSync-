import { ClinicClosureEditor } from "@/features/scheduling/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <ClinicClosureEditor id={(await params).id} />;
}
