import { UserDetail } from "@/features/users/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <UserDetail id={(await params).id} />;
}
