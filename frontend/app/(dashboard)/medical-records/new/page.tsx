import { RecordEditor } from "@/features/medical/pages";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ appointment?: string }>;
}) {
  return <RecordEditor appointmentId={(await searchParams).appointment} />;
}
