"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { appointmentsApi, clinicsApi } from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canCancel, statusActions, canAuthor } from "@/lib/permissions";
import {
  Card,
  PageHeading,
  DataTable,
  StatusBadge,
  Skeleton,
  ErrorState,
  Empty,
  Pagination,
  Button,
  ConfirmDialog,
  FormError,
} from "@/components/ui";
import { dateLabel, money } from "@/lib/dates";
import { appointmentStatuses } from "@/types/api";
import { readPayments } from "@/lib/stripe/storage";
export function AppointmentsPage() {
  const { user, role, clinicId } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [date, setDate] = useState("");
  const q = useQuery({
    queryKey: ["appointments", page, status, date, role, clinicId, user?.id],
    queryFn: () =>
      appointmentsApi.list({
        page,
        status,
        appointment_date: date,
        clinic: role === "PATIENT" ? undefined : clinicId,
        patient: role === "PATIENT" ? user?.id : undefined,
        doctor: role === "DOCTOR" ? user?.id : undefined,
        ordering: "-appointment_date",
      }),
  });
  return (
    <>
      <PageHeading
        title="Appointments"
        description="Your visits and their latest confirmed status."
        action={
          <Link
            href={
              role === "PATIENT" || role === "DOCTOR" ? "/book" : "/book/manual"
            }
            className="button primary"
          >
            {role === "DOCTOR" ? "Book a personal visit" : "Book appointment"}
          </Link>
        }
      />
      <div className="toolbar">
        <label>
          Status
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {appointmentStatuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <Button
          variant="secondary"
          onClick={() => {
            setStatus("");
            setDate("");
            setPage(1);
          }}
        >
          Clear filters
        </Button>
      </div>
      <Card>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : (
          <>
            {!q.data.count ? (
              <Empty
                title="No appointments found"
                description="Try a different filter or book your next visit."
              />
            ) : (
              <DataTable
                rows={q.data.results}
                rowKey={(a) => a.id}
                caption="Appointments"
                columns={[
                  {
                    label: "Date & time",
                    render: (a) => (
                      <Link href={`/appointments/${a.id}`}>
                        {dateLabel(a.appointment_date)}
                        <br />
                        <small>
                          {a.start_time.slice(0, 5)} – {a.end_time.slice(0, 5)}{" "}
                          · clinic time
                        </small>
                      </Link>
                    ),
                  },
                  { label: "Patient", render: (a) => a.patient_name },
                  { label: "Doctor", render: (a) => a.doctor_name },
                  { label: "Clinic", render: (a) => a.clinic_name },
                  {
                    label: "Status",
                    render: (a) => <StatusBadge status={a.status} />,
                  },
                ]}
              />
            )}
            <Pagination {...q.data} page={page} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
export function AppointmentDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["appointment", id],
    queryFn: () => appointmentsApi.detail(id),
  });
  const clinic = useQuery({
    queryKey: ["clinic", q.data?.clinic],
    queryFn: () => clinicsApi.detail(q.data!.clinic),
    enabled: !!q.data,
  });
  const [action, setAction] = useState<
    "cancel" | "CONFIRMED" | "COMPLETED" | "NO_SHOW" | null
  >(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const paymentRef = useQuery({
    queryKey: ["payment-reference", user?.id, id],
    queryFn: () => readPayments(user!.id).links[id] || "",
    enabled: !!user,
  });
  const paymentId = paymentRef.data || "";
  if (q.isPending) return <Skeleton />;
  if (q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const a = q.data;
  if (!user) return null;
  async function perform() {
    if (!action || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (action === "cancel") await appointmentsApi.cancel(id, reason);
      else await appointmentsApi.status(id, action);
      setAction(null);
      await q.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link className="breadcrumb" href="/appointments">
        ← Appointments
      </Link>
      <PageHeading
        eyebrow={a.clinic_name}
        title={`${dateLabel(a.appointment_date)} · ${a.start_time.slice(0, 5)}`}
        description={`${clinic.data?.timezone || "Clinic local time"} · ${a.start_time.slice(0, 5)}–${a.end_time.slice(0, 5)}`}
        action={<StatusBadge status={a.status} />}
      />
      <Card>
        <dl className="detail-grid">
          <div>
            <dt>Doctor</dt>
            <dd>{a.doctor_name}</dd>
          </div>
          <div>
            <dt>Patient</dt>
            <dd>{a.patient_name}</dd>
          </div>
          <div>
            <dt>Clinic</dt>
            <dd>{a.clinic_name}</dd>
          </div>
          <div>
            <dt>Reason</dt>
            <dd className="rich-text">{a.reason || "Not provided"}</dd>
          </div>
        </dl>
        <div className="button-row">
          {statusActions(user, a).map((s) => (
            <Button key={s} onClick={() => setAction(s)}>
              {s === "CONFIRMED"
                ? "Confirm appointment"
                : s === "COMPLETED"
                  ? "Mark completed"
                  : "Mark no-show"}
            </Button>
          ))}
          {canCancel(user, a) && (
            <Button variant="danger" onClick={() => setAction("cancel")}>
              Cancel appointment
            </Button>
          )}
          {user.id === a.doctor &&
            canAuthor(user, a.clinic) &&
            ["CONFIRMED", "COMPLETED"].includes(a.status) && (
              <Link
                className="button secondary"
                href={`/medical-records/new?appointment=${a.id}`}
              >
                Create medical record
              </Link>
            )}
        </div>
      </Card>
      {a.cancellation && (
        <Card>
          <h2>Cancellation result</h2>
          <p className="rich-text">
            {a.cancellation.reason || "No reason provided"}
          </p>
          <p>
            {a.cancellation.refundable
              ? "Eligible for a refund under the recorded cancellation policy."
              : "Non-refundable under the recorded cancellation policy."}
          </p>
          <small>
            {new Date(a.cancellation.cancelled_at).toLocaleString()}
          </small>
        </Card>
      )}
      {a.refund && (
        <Card>
          <h2>Refund</h2>
          <p>
            {money(a.refund.amount, a.refund.currency)} · {a.refund.status}
          </p>
        </Card>
      )}
      <Card>
        <h2>Payment information</h2>
        {paymentId ? (
          <Link href={`/payments/${paymentId}`} className="button secondary">
            Check payment status
          </Link>
        ) : (
          <p className="muted">
            No payment reference is saved in this browser session. Manual
            bookings have no online payment. For a paid booking made elsewhere,
            contact your clinic to investigate; payment references cannot be
            recovered from this appointment.
          </p>
        )}
      </Card>
      <p className="muted">
        Need another time? Cancel this visit first, then{" "}
        <Link href="/book" className="text-link">
          make a new booking
        </Link>
        . Review refund eligibility before cancelling.
      </p>
      <ConfirmDialog
        open={!!action}
        onOpenChange={(v) => !v && setAction(null)}
        title={
          action === "cancel"
            ? "Cancel this appointment?"
            : "Update appointment status?"
        }
        description={
          action === "cancel"
            ? "Patients are refundable at least five hours before clinic-local start time, including the exact boundary. Later patient cancellations are non-refundable. Staff cancellations are refundable unless the staff member is also the patient. The backend decides and may keep the appointment active if a provider fails."
            : "This changes the appointment lifecycle. Confirm only when the selected status accurately reflects this visit."
        }
        onConfirm={() => void perform()}
        busy={busy}
        confirmLabel={
          action === "cancel" ? "Confirm cancellation" : "Update status"
        }
      >
        {action === "cancel" && (
          <label>
            Cancellation reason
            <textarea
              value={reason}
              maxLength={1000}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
        )}
        <FormError error={error} />
      </ConfirmDialog>
    </>
  );
}
