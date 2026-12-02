import { AuthPage } from "@/features/auth/pages";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <AuthPage mode="invitation" token={(await searchParams).token || ""} />
  );
}
