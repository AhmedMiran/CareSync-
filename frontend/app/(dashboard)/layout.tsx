import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthProvider } from "@/features/auth/provider";
import { Portal } from "@/components/layout/portal";
export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const jar = await cookies();
  if (!jar.has("caresync_access") && !jar.has("caresync_refresh"))
    redirect("/login");
  return (
    <AuthProvider>
      <Portal>{children}</Portal>
    </AuthProvider>
  );
}
