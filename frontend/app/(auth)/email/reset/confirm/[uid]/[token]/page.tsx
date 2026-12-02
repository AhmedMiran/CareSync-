import { AuthPage } from "@/features/auth/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ uid: string; token: string }>;
}) {
  const { uid, token } = await params;
  return <AuthPage mode="confirm-email" uid={uid} token={token} />;
}
