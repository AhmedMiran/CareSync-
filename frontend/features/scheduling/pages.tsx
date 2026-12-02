"use client";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  schedulesApi,
  clinicsApi,
  membershipsApi,
  clinicClosuresApi,
  doctorLeavesApi,
} from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canSchedule, canManageClinic } from "@/lib/permissions";
import {
  ConfirmDialog,
  PageHeading,
  Card,
  DataTable,
  StatusBadge,
  ErrorState,
  Skeleton,
  Empty,
  Pagination,
  Button,
  FormError,
} from "@/components/ui";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import { EntityPicker } from "@/components/forms/entity-picker";
import { weekdays } from "@/lib/dates";
import type {
  Schedule,
  ScheduleInput,
  ClinicClosureInput,
  DoctorLeave,
  DoctorLeaveInput,
} from "@/types/api";
export type ScheduleKind = "schedules";
const titles = {
  schedules: "Weekly schedules",
};
function SchedulePage() {
  const { user, clinicId } = useAuth();
  const [page, setPage] = useState(1);
  const allowed = canSchedule(user, clinicId);
  const q = useQuery({
    queryKey: ["schedules", clinicId, page],
    queryFn: () => schedulesApi.list({ page }),
    enabled: allowed,
  });
  if (!clinicId)
    return (
      <Empty
        title="Select a clinic"
        description="Choose a clinic in the workspace selector."
      />
    );
  if (!allowed)
    return (
      <ErrorState
        error={
          new Error(
            "Your role cannot manage this availability at the selected clinic.",
          )
        }
      />
    );
  return (
    <>
      <PageHeading
        eyebrow="Availability"
        title={titles.schedules}
        description="All times are in the clinic’s local timezone. Changes are checked against existing appointments."
        action={
          <Link href="/schedules/new" className="button primary">
            Add schedule
          </Link>
        }
      />
      <Card>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : (
          <>
            <DataTable
              rows={q.data.results.filter((r) => r.clinic === clinicId)}
              rowKey={(r) => r.id}
              caption={titles.schedules}
              columns={[
                {
                  label: "Weekday",
                  render: (r) => (
                    <Link href={`/schedules/${r.id}`}>
                      {weekdays[r.day_of_week]}
                    </Link>
                  ),
                },
                {
                  label: "Time",
                  render: (r) =>
                    r.start_time
                      ? `${r.start_time.slice(0, 5)} – ${r.end_time?.slice(0, 5)}`
                      : "Full day",
                },
                {
                  label: "Slot length",
                  render: (r) => `${r.slot_duration_mins} minutes`,
                },
                {
                  label: "Status",
                  render: (r) => (
                    <StatusBadge status={r.is_active ? "Active" : "Inactive"} />
                  ),
                },
              ]}
            />
            {!q.data.results.some((r) => r.clinic === clinicId) && (
              <Empty title="No entries for this clinic on this page" />
            )}
            <Pagination {...q.data} page={page} onChange={setPage} />
            <small>
              Showing this clinic’s entries from the permitted availability
              pages.
            </small>
          </>
        )}
      </Card>
    </>
  );
}
export function SchedulingPage({
  kind,
}: {
  kind: ScheduleKind | "closures" | "leave";
}) {
  if (kind === "closures") return <ClinicClosuresPage />;
  if (kind === "leave") return <DoctorLeavesPage />;
  return <SchedulePage />;
}
function ScheduleEditor({ id }: { id?: string }) {
  const router = useRouter();
  const { user, clinicId } = useAuth();
  const q = useQuery({
    queryKey: ["schedules", "detail", id],
    queryFn: () => schedulesApi.detail(Number(id)),
    enabled: !!id,
  });
  if (id && q.isPending) return <Skeleton />;
  if (id && q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const clinic = q.data?.clinic || clinicId;
  const allowed = canSchedule(user, clinic);
  if (!clinic) return <Empty title="Select a clinic first" />;
  if (!allowed)
    return (
      <ErrorState
        error={new Error("You cannot manage this clinic’s availability.")}
      />
    );
  return (
    <>
      <Link href="/schedules" className="breadcrumb">
        ← {titles.schedules}
      </Link>
      <PageHeading title={`${id ? "Edit" : "Add"} weekly schedule`} />
      <Card>
        <SchedulingForm
          key={id || "schedules"}
          existing={q.data}
          clinic={clinic}
          onSaved={() => router.push("/schedules")}
        />
      </Card>
    </>
  );
}
export function SchedulingEditor({
  kind,
  id,
}: {
  kind: ScheduleKind | "leave";
  id?: string;
}) {
  return kind === "leave" ? (
    <DoctorLeaveEditor id={id} />
  ) : (
    <ScheduleEditor id={id} />
  );
}
export function SchedulingForm({
  existing,
  clinic,
  onSaved,
}: {
  existing?: Schedule;
  clinic: string;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const decision = useRef<((confirmed: boolean) => void) | null>(null);
  function finishConfirmation(confirmed: boolean) {
    decision.current?.(confirmed);
    decision.current = null;
    setConfirmOpen(false);
  }

  const admin = canManageClinic(user, clinic);
  const [doctor, setDoctor] = useState(
    existing?.doctor || (!admin ? user?.id : "") || "",
  );
  const clinicQ = useQuery({
    queryKey: ["clinic", clinic],
    queryFn: () => clinicsApi.detail(clinic),
  });
  const fields: FieldSpec[] = [
    {
      name: "day_of_week",
      label: "Weekday",
      type: "select",
      required: true,
      options: weekdays.map((day, i) => ({
        value: String(i),
        label: day,
      })),
    },
    { name: "start_time", label: "Start time", type: "time", required: true },
    { name: "end_time", label: "End time", type: "time", required: true },
    {
      name: "slot_duration_mins",
      label: "Slot duration (minutes)",
      type: "number",
      min: 1,
      max: 1440,
      required: true,
    },
    {
      name: "is_active",
      label: "Status",
      type: "select",
      required: true,
      options: [
        { value: "true", label: "Active" },
        { value: "false", label: "Inactive" },
      ],
      description: "Disabling an entry retains its history.",
    },
  ];
  const initial: Record<string, string> = {
    is_active: String(existing?.is_active ?? true),
    start_time: existing?.start_time?.slice(0, 5) || "",
    end_time: existing?.end_time?.slice(0, 5) || "",
    day_of_week: String(existing?.day_of_week ?? ""),
    slot_duration_mins: String(existing?.slot_duration_mins ?? 30),
  };
  return (
    <div className="form-stack">
      <p className="alert">
        {clinicQ.data?.name || "Selected clinic"} ·{" "}
        {clinicQ.data?.timezone || "Clinic local timezone"}
      </p>
      {admin && (
        <EntityPicker
          label="Doctor"
          queryKey={["schedule-doctors", clinic]}
          load={async (page) => {
            const data = await membershipsApi.list(clinic, { page });
            return {
              ...data,
              results: data.results.filter(
                (m) => m.role === "DOCTOR" && m.is_active,
              ),
            };
          }}
          value={doctor}
          onChange={setDoctor}
          idOf={(m) => m.user.id}
          labelOf={(m) =>
            `${m.user.first_name} ${m.user.last_name} · ${m.user.email}`
          }
        />
      )}{" "}
      {!admin && (
        <p>
          Doctor: {user?.first_name} {user?.last_name}
        </p>
      )}
      <SmartForm
        fields={fields}
        initial={initial}
        onSubmit={async (v) => {
          if (existing && existing.is_active !== (v.is_active === "true")) {
            const confirmed = await new Promise<boolean>((resolve) => {
              decision.current = resolve;
              setConfirmOpen(true);
            });
            if (!confirmed) throw new Error("No changes saved.");
          }
          const payload: ScheduleInput = {
            clinic,
            ...(admin ? { doctor } : {}),
            day_of_week: Number(v.day_of_week),
            start_time: v.start_time + ":00",
            end_time: v.end_time + ":00",
            slot_duration_mins: Number(v.slot_duration_mins),
            is_active: v.is_active === "true",
          };
          if (existing) await schedulesApi.update(Number(existing.id), payload);
          else await schedulesApi.create(payload);
          onSaved();
        }}
      />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={(value) => {
          if (!value) finishConfirmation(false);
        }}
        title="Change availability status?"
        description="This changes whether the availability entry is active. The service checks existing appointments before saving."
        onConfirm={() => finishConfirmation(true)}
      />
    </div>
  );
}

function dateRange(leave: Pick<DoctorLeave, "start_date" | "end_date">) {
  return leave.start_date === leave.end_date
    ? leave.start_date
    : `${leave.start_date} – ${leave.end_date}`;
}

function DoctorLeavesPage() {
  const { user, clinicId } = useAuth();
  const [page, setPage] = useState(1);
  const allowed = canSchedule(user, clinicId);
  const q = useQuery({
    queryKey: ["doctor-leaves", clinicId, page],
    queryFn: () => doctorLeavesApi.list(clinicId!, { page, page_size: 20 }),
    enabled: allowed,
  });
  if (!clinicId)
    return (
      <Empty
        title="Select a clinic"
        description="Choose a clinic in the workspace selector."
      />
    );
  if (!allowed)
    return (
      <ErrorState
        error={new Error("Your role cannot view doctor leave for this clinic.")}
      />
    );
  return (
    <>
      <PageHeading
        eyebrow="Availability"
        title="Doctor leave"
        description="Full-day leave can cover a date range. Partial-day leave applies to a single clinic-local date."
        action={
          <Link href="/leave/new" className="button primary">
            Add leave
          </Link>
        }
      />
      <Card>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : (
          <>
            <DataTable
              rows={q.data.results.filter((leave) => leave.clinic === clinicId)}
              rowKey={(leave) => leave.id}
              caption="Doctor leave"
              columns={[
                {
                  label: "Doctor",
                  render: (leave) => (
                    <Link href={`/leave/${leave.id}`}>{leave.doctor_name}</Link>
                  ),
                },
                {
                  label: "Dates",
                  render: dateRange,
                },
                {
                  label: "Time",
                  render: (leave) =>
                    leave.is_full_day
                      ? "Full day"
                      : `${leave.start_time?.slice(0, 5)} – ${leave.end_time?.slice(0, 5)}`,
                },
                {
                  label: "Reason",
                  render: (leave) => leave.reason || "—",
                },
                {
                  label: "Status",
                  render: (leave) => (
                    <StatusBadge
                      status={leave.is_active ? "Active" : "Inactive"}
                    />
                  ),
                },
              ]}
            />
            {!q.data.results.some((leave) => leave.clinic === clinicId) && (
              <Empty title="No doctor leave for this clinic" />
            )}
            <Pagination {...q.data} page={page} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}

function DoctorLeaveEditor({ id }: { id?: string }) {
  const router = useRouter();
  const { user, clinicId } = useAuth();
  const allowed = canSchedule(user, clinicId);
  const q = useQuery({
    queryKey: ["doctor-leave", clinicId, id],
    queryFn: () => doctorLeavesApi.detail(clinicId!, id!),
    enabled: Boolean(clinicId && id && allowed),
  });
  if (!clinicId) return <Empty title="Select a clinic first" />;
  if (!allowed)
    return (
      <ErrorState
        error={new Error("You cannot manage doctor leave for this clinic.")}
      />
    );
  if (id && q.isPending) return <Skeleton />;
  if (id && q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  if (q.data && q.data.clinic !== clinicId)
    return (
      <ErrorState error={new Error("This leave belongs to another clinic.")} />
    );
  return (
    <>
      {id && (
        <Link href="/leave" className="breadcrumb">
          ← Doctor leave
        </Link>
      )}
      <PageHeading
        eyebrow="Availability"
        title={id ? "Doctor leave" : "Add doctor leave"}
        description={
          id
            ? "Update leave details or deactivate it to stop blocking availability."
            : "Create leave for yourself, or select a doctor if you manage this clinic."
        }
      />
      <Card>
        <DoctorLeaveForm
          clinic={clinicId}
          existing={q.data}
          onSaved={() => router.push("/leave")}
        />
      </Card>
      {q.data && (
        <DoctorLeaveStatusAction
          clinic={clinicId}
          leave={q.data}
          onUpdated={() => q.refetch()}
        />
      )}
    </>
  );
}

export function DoctorLeaveStatusAction({
  clinic,
  leave,
  onUpdated,
}: {
  clinic: string;
  leave: DoctorLeave;
  onUpdated: () => Promise<unknown>;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const activating = !leave.is_active;
  async function changeStatus() {
    setBusy(true);
    setError(null);
    try {
      await doctorLeavesApi.update(clinic, leave.id, {
        is_active: activating,
      });
      setConfirmOpen(false);
      await onUpdated();
    } catch (requestError) {
      setError(requestError);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form-stack">
      <StatusBadge status={leave.is_active ? "Active" : "Inactive"} />
      <div>
        <Button
          variant={activating ? "secondary" : "danger"}
          onClick={() => setConfirmOpen(true)}
        >
          {activating ? "Reactivate leave" : "Deactivate leave"}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`${activating ? "Reactivate" : "Deactivate"} leave?`}
        description="This updates only the leave’s active state. Existing appointments are not canceled. Reactivation is rejected if the leave conflicts with appointments."
        busy={busy}
        onConfirm={() => void changeStatus()}
        confirmLabel={
          activating ? "Confirm reactivation" : "Confirm deactivation"
        }
      >
        <FormError error={error} />
      </ConfirmDialog>
    </div>
  );
}

export function DoctorLeaveForm({
  clinic,
  existing,
  onSaved,
}: {
  clinic: string;
  existing?: DoctorLeave;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const manager = canManageClinic(user, clinic);
  const [doctor, setDoctor] = useState(
    existing?.doctor || (manager ? "" : user?.id || ""),
  );
  const [fullDay, setFullDay] = useState(existing?.is_full_day ?? true);
  const fields: FieldSpec[] = [
    { name: "start_date", label: "Start date", type: "date", required: true },
    ...(fullDay
      ? [
          {
            name: "end_date",
            label: "End date",
            type: "date" as const,
            required: true,
          },
        ]
      : []),
    ...(!fullDay
      ? [
          {
            name: "start_time",
            label: "Start time",
            type: "time" as const,
            required: true,
          },
          {
            name: "end_time",
            label: "End time",
            type: "time" as const,
            required: true,
          },
        ]
      : []),
    { name: "reason", label: "Reason", type: "textarea" },
  ];
  const initial: Record<string, string> = {
    start_date: existing?.start_date || "",
    end_date: existing?.end_date || "",
    start_time: existing?.start_time?.slice(0, 5) || "",
    end_time: existing?.end_time?.slice(0, 5) || "",
    reason: existing?.reason || "",
  };
  const doctorPage = (page: number) => membershipsApi.list(clinic, { page });
  return (
    <div className="form-stack">
      {manager && !existing && (
        <EntityPicker
          label="Doctor"
          queryKey={["doctor-leave-doctors", clinic]}
          load={async (page) => {
            const data = await doctorPage(page);
            return {
              ...data,
              results: data.results.filter(
                (membership) =>
                  membership.role === "DOCTOR" && membership.is_active,
              ),
            };
          }}
          value={doctor}
          onChange={(value) => setDoctor(value)}
          idOf={(membership) => membership.user.id}
          labelOf={(membership) =>
            `${membership.user.first_name} ${membership.user.last_name} · ${membership.user.email}`
          }
        />
      )}
      {existing && (
        <p className="alert">
          {existing.doctor_name} · {dateRange(existing)}
        </p>
      )}
      {!manager && (
        <p>
          Doctor: {user?.first_name} {user?.last_name}
        </p>
      )}
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={fullDay}
          onChange={(event) => setFullDay(event.target.checked)}
        />
        Full-day leave
      </label>
      <SmartForm
        fields={fields}
        initial={initial}
        validate={(values) =>
          manager && !existing && !doctor
            ? "Select a doctor."
            : fullDay && values.end_date < values.start_date
              ? "End date must be on or after start date."
              : !fullDay && values.start_time >= values.end_time
                ? "End time must be after start time."
                : undefined
        }
        submitLabel={existing ? "Save changes" : "Save leave"}
        onSubmit={async (values) => {
          const body: DoctorLeaveInput = {
            ...(manager && !existing ? { doctor } : {}),
            start_date: values.start_date,
            end_date: fullDay ? values.end_date : values.start_date,
            is_full_day: fullDay,
            start_time: fullDay ? null : `${values.start_time}:00`,
            end_time: fullDay ? null : `${values.end_time}:00`,
            reason: values.reason || "",
          };
          if (existing) await doctorLeavesApi.update(clinic, existing.id, body);
          else await doctorLeavesApi.create(clinic, body);
          onSaved();
        }}
      />
    </div>
  );
}

function ClinicClosuresPage() {
  const { user, clinicId } = useAuth();
  const [page, setPage] = useState(1);
  const allowed = canManageClinic(user, clinicId);
  const q = useQuery({
    queryKey: ["clinic-closures", clinicId, page],
    queryFn: () => clinicClosuresApi.list(clinicId!, { page, page_size: 20 }),
    enabled: allowed,
  });
  if (!clinicId)
    return (
      <Empty
        title="Select a clinic"
        description="Choose a clinic in the workspace selector."
      />
    );
  if (!allowed)
    return (
      <ErrorState
        error={new Error("Your role cannot manage closures for this clinic.")}
      />
    );
  return (
    <>
      <PageHeading
        eyebrow="Availability"
        title="Clinic closures"
        description="Closures use the clinic’s local date and time. Existing bookings are not canceled when a closure is added."
        action={
          <Link href="/closures/new" className="button primary">
            Add closure
          </Link>
        }
      />
      <Card>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : (
          <>
            <DataTable
              rows={q.data.results.filter(
                (closure) => closure.clinic === clinicId,
              )}
              rowKey={(closure) => closure.id}
              caption="Clinic closures"
              columns={[
                {
                  label: "Date",
                  render: (closure) => (
                    <Link href={`/closures/${closure.id}`}>
                      {closure.closure_date}
                    </Link>
                  ),
                },
                {
                  label: "Time",
                  render: (closure) =>
                    closure.is_full_day
                      ? "Full day"
                      : `${closure.start_time?.slice(0, 5)} – ${closure.end_time?.slice(0, 5)}`,
                },
                {
                  label: "Reason",
                  render: (closure) => closure.reason || "—",
                },
              ]}
            />
            {!q.data.results.some((closure) => closure.clinic === clinicId) && (
              <Empty title="No clinic closures" />
            )}
            <Pagination {...q.data} page={page} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}

export function ClinicClosureEditor({ id }: { id?: string }) {
  const router = useRouter();
  const { user, clinicId } = useAuth();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<unknown>(null);
  const q = useQuery({
    queryKey: ["clinic-closure", clinicId, id],
    queryFn: () => clinicClosuresApi.detail(clinicId!, id!),
    enabled: Boolean(clinicId && id),
  });
  if (!clinicId) return <Empty title="Select a clinic first" />;
  const allowed = canManageClinic(user, clinicId);
  if (!allowed)
    return (
      <ErrorState
        error={new Error("You cannot manage closures for this clinic.")}
      />
    );
  if (id && q.isPending) return <Skeleton />;
  if (id && q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const closure = q.data;
  if (closure && closure.clinic !== clinicId)
    return (
      <ErrorState
        error={new Error("This closure belongs to another clinic.")}
      />
    );

  async function deleteClosure() {
    if (!id) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await clinicClosuresApi.delete(clinicId, id);
      setConfirmOpen(false);
      router.push("/closures");
    } catch (error) {
      setDeleteError(error);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      {id && (
        <Link href="/closures" className="breadcrumb">
          ← Clinic closures
        </Link>
      )}
      <PageHeading
        eyebrow="Availability"
        title={id ? "Clinic closure" : "Add clinic closure"}
        description={
          id
            ? "Review this closure or delete it to reopen the affected time."
            : "Choose a full-day closure or a time range in the clinic’s local timezone."
        }
      />
      <Card>
        {closure ? (
          <div className="form-stack">
            <p>
              <strong>Date:</strong> {closure.closure_date}
            </p>
            <p>
              <strong>Time:</strong>{" "}
              {closure.is_full_day
                ? "Full day"
                : `${closure.start_time?.slice(0, 5)} – ${closure.end_time?.slice(0, 5)}`}
            </p>
            <p>
              <strong>Reason:</strong> {closure.reason || "—"}
            </p>
            <p className="muted">
              Deleting this closure may make its time available for new
              bookings. Existing bookings are not changed.
            </p>
            {deleteError ? <ErrorState error={deleteError} /> : null}
            <div>
              <Button variant="danger" onClick={() => setConfirmOpen(true)}>
                Delete closure
              </Button>
            </div>
          </div>
        ) : (
          <ClinicClosureForm
            onSaved={() => {
              router.push("/closures");
            }}
          />
        )}
      </Card>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete clinic closure?"
        description="This removes the closure and may reopen the affected time range for new bookings."
        busy={deleting}
        onConfirm={() => void deleteClosure()}
        confirmLabel="Delete closure"
      />
    </>
  );
}

export function ClinicClosureForm({ onSaved }: { onSaved: () => void }) {
  const { clinicId } = useAuth();
  const [fullDay, setFullDay] = useState(true);
  const fields: FieldSpec[] = [
    { name: "closure_date", label: "Date", type: "date", required: true },
    ...(!fullDay
      ? [
          {
            name: "start_time",
            label: "Start time",
            type: "time" as const,
            required: true,
          },
          {
            name: "end_time",
            label: "End time",
            type: "time" as const,
            required: true,
          },
        ]
      : []),
    { name: "reason", label: "Reason", type: "textarea" },
  ];
  return (
    <SmartForm
      key={String(fullDay)}
      fields={fields}
      initial={{ closure_date: "", start_time: "", end_time: "", reason: "" }}
      validate={(values) =>
        !fullDay && values.start_time >= values.end_time
          ? "End time must be after start time."
          : undefined
      }
      onSubmit={async (values) => {
        if (!clinicId) throw new Error("Select a clinic first.");
        const body: ClinicClosureInput = {
          closure_date: values.closure_date,
          is_full_day: fullDay,
          start_time: fullDay ? null : `${values.start_time}:00`,
          end_time: fullDay ? null : `${values.end_time}:00`,
          reason: values.reason || "",
        };
        await clinicClosuresApi.create(clinicId, body);
        onSaved();
      }}
    >
      <label className="checkbox-label">
        <input
          type="checkbox"
          checked={fullDay}
          onChange={(event) => setFullDay(event.target.checked)}
        />
        Full-day closure
      </label>
    </SmartForm>
  );
}
