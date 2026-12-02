"use client";
import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/auth/provider";
import { Skeleton } from "@/components/ui";

export default function EmailOAuthCallback() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading } = useAuth();

  const connected = searchParams.get("connected");
  const clinicId = searchParams.get("clinic_id");
  const error = searchParams.get("error");

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.push("/login");
      return;
    }
    const targetClinic = clinicId || "";
    if (connected === "true") {
      router.push(`/clinics/${targetClinic}/email-config?connected=true`);
    } else if (error) {
      router.push(
        `/clinics/${targetClinic}/email-config?error=${encodeURIComponent(error)}`,
      );
    } else {
      router.push(`/clinics/${targetClinic}/email-config`);
    }
  }, [user, loading, router, connected, clinicId, error]);

  return (
    <main id="main" className="container section">
      <Skeleton />
    </main>
  );
}
