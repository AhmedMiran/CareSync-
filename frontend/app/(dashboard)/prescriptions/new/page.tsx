import { PrescriptionCreate } from "@/features/medical/pages";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ record?: string }>;
}) {
  return <PrescriptionCreate record={(await searchParams).record} />;
}
