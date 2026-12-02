import { EmailConfigPage } from "@/features/communications/email-config";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <EmailConfigPage clinicId={(await params).id} />;
}
