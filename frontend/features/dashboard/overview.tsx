"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { appointmentsApi } from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import {
  Card,
  PageHeading,
  Skeleton,
  ErrorState,
  Empty,
  StatusBadge,
  DataTable,
} from "@/components/ui";
import { dateLabel } from "@/lib/dates";
export function Overview() {
  const { user, role, clinicId } = useAuth();
  const query = useQuery({
    queryKey: ["dashboard", user?.id, role, clinicId],
    queryFn: () =>
      appointmentsApi.list({
        ...(role === "PATIENT"
          ? { patient: user?.id }
          : role === "DOCTOR"
            ? { doctor: user?.id }
            : {}),
        clinic: role === "PATIENT" ? undefined : clinicId,
        status: "CONFIRMED",
        ordering: "appointment_date",
        page_size: 5,
      }),
    enabled: !!user,
  });
  return (
    <>
      <PageHeading
        eyebrow={role.replaceAll("_", " ")}
        title={`Good to see you, ${user?.first_name || "there"}.`}
        description={
          role === "PATIENT"
            ? "Your appointments, care records, and next steps."
            : "A clear view of your clinic work."
        }
        action={
          <Link
            href={role === "PATIENT" ? "/book" : "/appointments"}
            className="button primary"
          >
            {role === "PATIENT" ? "Book an appointment" : "View appointments"}
          </Link>
        }
      />
      <div className="stats-grid">
        <Card className="stat">
          <p>Confirmed appointments</p>
          <strong>{query.data?.count ?? "—"}</strong>
          <small>In your current view</small>
        </Card>
        <Card className="stat">
          <p>Your clinic roles</p>
          <strong>{user?.memberships.length ?? 0}</strong>
          <small>Active memberships</small>
        </Card>
        <Card className="stat">
          <p>Your next step</p>
          <Link
            className="text-link"
            href={
              role === "DOCTOR"
                ? "/schedules"
                : role === "PATIENT"
                  ? "/medical-records"
                  : "/clinics"
            }
          >
            {role === "DOCTOR"
              ? "Review your availability"
              : role === "PATIENT"
                ? "Explore your care records"
                : "Review clinic details"}{" "}
            →
          </Link>
        </Card>
      </div>
      <Card>
        <h2>Confirmed visits</h2>
        <p className="muted">Appointments confirmed by the service.</p>
        {query.isPending ? (
          <Skeleton />
        ) : query.error ? (
          <ErrorState error={query.error} retry={() => void query.refetch()} />
        ) : !query.data?.results.length ? (
          <Empty
            title="No confirmed appointments"
            description="Confirmed visits will appear here."
          />
        ) : (
          <DataTable
            rows={query.data.results}
            rowKey={(a) => a.id}
            caption="Confirmed visits"
            columns={[
              {
                label: "Appointment",
                render: (a) => (
                  <Link href={`/appointments/${a.id}`}>
                    {dateLabel(a.appointment_date)} · {a.start_time.slice(0, 5)}
                  </Link>
                ),
              },
              { label: "Doctor", render: (a) => a.doctor_name },
              { label: "Clinic", render: (a) => a.clinic_name },
              {
                label: "Status",
                render: (a) => <StatusBadge status={a.status} />,
              },
            ]}
          />
        )}
      </Card>
      <div className="two-grid">
        <Card>
          <h2>Keep your details current</h2>
          <p className="muted">
            Update your contact information and profile before your next visit.
          </p>
          <Link href="/profile" className="text-link">
            Open profile →
          </Link>
        </Card>
        <Card>
          <h2>Every clinic has its own timezone</h2>
          <p className="muted">
            Booking and appointment times are displayed in the selected clinic’s
            local time.
          </p>
          <Link href="/clinics" className="text-link">
            Explore clinics →
          </Link>
        </Card>
      </div>
    </>
  );
}
