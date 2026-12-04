"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  clinicsApi,
  membershipsApi,
  invitationsApi,
  usersApi,
} from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canManageClinic } from "@/lib/permissions";
import {
  PageHeading,
  Card,
  DataTable,
  Pagination,
  StatusBadge,
  Button,
  ErrorState,
  Skeleton,
  Empty,
  ConfirmDialog,
  FormError,
} from "@/components/ui";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import { EntityPicker } from "@/components/forms/entity-picker";
import { ApiError } from "@/lib/errors";
import type { Role, Invitation } from "@/types/api";
export function invitationStatus(i: Invitation) {
  return i.accepted_at
    ? "Accepted"
    : i.revoked_at
      ? "Revoked"
      : i.is_pending
        ? "Pending"
        : "Expired";
}
export function StaffPage({
  clinic,
  kind = "staff",
}: {
  clinic?: string;
  kind?: "staff" | "invitations";
}) {
  const { user, clinicId } = useAuth();
  const id = clinic || clinicId;
  const [page, setPage] = useState(1);
  const [create, setCreate] = useState(false);
  const authorized = canManageClinic(user, id);
  const staff = useQuery({
    queryKey: ["memberships", id, page],
    queryFn: () => membershipsApi.list(id, { page }),
    enabled: authorized && !!id && kind === "staff",
  });
  const invitations = useQuery({
    queryKey: ["invitations", id, page],
    queryFn: () => invitationsApi.list(id, { page }),
    enabled: authorized && !!id && kind === "invitations",
  });
  if (!id)
    return (
      <Empty
        title="Choose a clinic"
        description="Use the clinic selector to open this workspace."
      />
    );
  if (!authorized)
    return (
      <ErrorState
        error={
          new Error("Clinic administration access is required for this clinic.")
        }
      />
    );
  const q = kind === "staff" ? staff : invitations;
  return (
    <>
      <PageHeading
        eyebrow="Clinic team"
        title={kind === "staff" ? "Staff memberships" : "Staff invitations"}
        description={
          kind === "staff"
            ? "Retained roles and consultation fees."
            : "Invite colleagues by email and track acceptance."
        }
        action={
          <Button onClick={() => setCreate(!create)}>
            {create
              ? "Close form"
              : kind === "staff" && user?.is_platform_admin
                ? "Assign existing user"
                : "Invite staff"}
          </Button>
        }
      />
      {create && (
        <Card>
          <StaffForm
            clinic={id}
            direct={kind === "staff" && !!user?.is_platform_admin}
            onSaved={() => {
              setCreate(false);
              void q.refetch();
            }}
          />
        </Card>
      )}
      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : (
        <Card>
          {kind === "staff" && staff.data ? (
            <>
              <DataTable
                rows={staff.data.results}
                rowKey={(m) => m.id}
                caption="Staff memberships"
                columns={[
                  {
                    label: "Staff member",
                    render: (m) => (
                      <Link href={`/clinics/${id}/staff/${m.id}`}>
                        {m.user.first_name} {m.user.last_name}
                        <br />
                        <small>{m.user.email}</small>
                      </Link>
                    ),
                  },
                  { label: "Role", render: (m) => m.role.replaceAll("_", " ") },
                  {
                    label: "Fee",
                    render: (m) =>
                      m.role === "DOCTOR" ? m.consultation_fee : "—",
                  },
                  {
                    label: "Status",
                    render: (m) => (
                      <StatusBadge
                        status={m.is_active ? "Active" : "Inactive"}
                      />
                    ),
                  },
                ]}
              />
              {!staff.data.count && <Empty title="No staff assigned" />}
              <Pagination {...staff.data} page={page} onChange={setPage} />
            </>
          ) : invitations.data ? (
            <>
              <DataTable
                rows={invitations.data.results}
                rowKey={(i) => i.id}
                caption="Staff invitations"
                columns={[
                  {
                    label: "Recipient",
                    render: (i) => (
                      <Link href={`/clinics/${id}/invitations/${i.id}`}>
                        {i.email}
                      </Link>
                    ),
                  },
                  { label: "Role", render: (i) => i.role.replaceAll("_", " ") },
                  {
                    label: "Status",
                    render: (i) => <StatusBadge status={invitationStatus(i)} />,
                  },
                  {
                    label: "Expires",
                    render: (i) => new Date(i.expires_at).toLocaleString(),
                  },
                ]}
              />
              {!invitations.data.count && <Empty title="No invitations yet" />}
              <Pagination
                {...invitations.data}
                page={page}
                onChange={setPage}
              />
            </>
          ) : null}
        </Card>
      )}
    </>
  );
}
export function StaffForm({
  clinic,
  direct = false,
  onSaved,
}: {
  clinic: string;
  direct?: boolean;
  onSaved: () => void;
}) {
  const policy = useQuery({
    queryKey: ["assignment-policy", clinic],
    queryFn: () => clinicsApi.policy(clinic),
  });
  const [selected, setSelected] = useState("");
  if (policy.isPending) return <Skeleton />;
  if (policy.error)
    return (
      <ErrorState error={policy.error} retry={() => void policy.refetch()} />
    );
  if (!policy.data.can_assign)
    return (
      <Empty
        title="Staff assignment unavailable"
        description="The current policy does not permit staff assignment at this clinic."
      />
    );
  const allowedRoles = policy.data.allowed_roles;
  const fields: FieldSpec[] = [
    ...(!direct
      ? [
          {
            name: "email",
            label: "Staff email",
            type: "email" as const,
            required: true,
          },
        ]
      : []),
    {
      name: "role",
      label: "Role",
      type: "select",
      required: true,
      options: allowedRoles.map((role) => ({
        value: role,
        label: role.replaceAll("_", " "),
      })),
    },
    {
      name: "consultation_fee",
      visibleWhen: { field: "role", value: "DOCTOR" },
      label: "Doctor consultation fee",
      type: "number",
      min: 0,
      step: "0.01",
      description:
        "Required and greater than zero for doctors. Other roles use zero.",
    },
  ];
  return (
    <div className="form-stack">
      <h2>{direct ? "Assign an existing user" : "Invite a colleague"}</h2>
      {direct && (
        <EntityPicker
          label="User"
          queryKey={["staff-user-picker"]}
          load={(page) => usersApi.list({ page })}
          value={selected}
          onChange={setSelected}
          idOf={(u) => u.id}
          labelOf={(u) => `${u.first_name} ${u.last_name} · ${u.email}`}
        />
      )}
      <SmartForm
        fields={fields}
        validate={(v) =>
          direct && !selected
            ? "Select a user."
            : v.role === "DOCTOR" && Number(v.consultation_fee) <= 0
              ? "Doctors need a consultation fee greater than zero."
              : undefined
        }
        onSubmit={async (v) => {
          const body = {
            role: v.role as Role,
            consultation_fee: v.role === "DOCTOR" ? v.consultation_fee : "0.00",
          };
          if (direct)
            await membershipsApi.create(clinic, { ...body, user: selected });
          else await invitationsApi.create(clinic, { ...body, email: v.email });
          onSaved();
        }}
        submitLabel={direct ? "Assign role" : "Send invitation"}
      />
    </div>
  );
}
export function StaffDetail({
  clinic,
  id,
  invitation = false,
}: {
  clinic: string;
  id: string;
  invitation?: boolean;
}) {
  const { user } = useAuth();
  const authorized = canManageClinic(user, clinic);
  const member = useQuery({
    queryKey: ["membership", clinic, id],
    queryFn: () => membershipsApi.detail(clinic, Number(id)),
    enabled: authorized && !invitation,
  });
  const invite = useQuery({
    queryKey: ["invitation", clinic, id],
    queryFn: () => invitationsApi.detail(clinic, id),
    enabled: authorized && invitation,
  });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [futureAppointments, setFutureAppointments] = useState<number | null>(
    null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  if (!authorized)
    return (
      <ErrorState
        error={new Error("You do not have clinic administration access.")}
      />
    );
  const q = invitation ? invite : member;
  if (q.isPending) return <Skeleton />;
  if (q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const m = member.data;
  const i = invite.data;
  const label = invitation
    ? "Revoke invitation"
    : m?.is_active
      ? "Deactivate membership"
      : "Reactivate membership";
  async function action() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (invitation) {
        await invitationsApi.revoke(clinic, id);
      } else {
        const result = await membershipsApi.lifecycle(
          clinic,
          Number(id),
          m?.is_active ? "deactivate" : "reactivate",
          futureAppointments !== null,
        );
        if (result.cancelled_appointments > 0) {
          setNotice(
            result.patient_notifications_failed > 0
              ? `${result.cancelled_appointments} appointment(s) were cancelled, but email notification failed for ${result.patient_notifications_failed} patient(s). Please contact them directly.`
              : `${result.cancelled_appointments} upcoming appointment(s) were cancelled. Patients were notified by email.`,
          );
        }
      }
      setOpen(false);
      setFutureAppointments(null);
      await q.refetch();
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.status === 409 &&
        typeof e.body === "object" &&
        e.body !== null &&
        "code" in e.body &&
        e.body.code === "future_appointments" &&
        "count" in e.body &&
        typeof e.body.count === "number"
      ) {
        setFutureAppointments(e.body.count);
        setError(null);
        return;
      }
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link
        href={`/clinics/${clinic}/${invitation ? "invitations" : "staff"}`}
        className="breadcrumb"
      >
        ← Back to team
      </Link>
      <PageHeading
        title={i?.email || `${m?.user.first_name} ${m?.user.last_name}`}
        description={(i?.role || m?.role)?.replaceAll("_", " ")}
      />
      <Card>
        <StatusBadge
          status={
            i ? invitationStatus(i) : m?.is_active ? "Active" : "Inactive"
          }
        />
        {i && (
          <p style={{ marginTop: 20 }}>
            Expires {new Date(i.expires_at).toLocaleString()}
          </p>
        )}
        {m && <p style={{ marginTop: 20 }}>{m.user.email}</p>}
        {m?.role === "DOCTOR" && (
          <SmartForm
            fields={[
              {
                name: "consultation_fee",
                label: "Consultation fee",
                type: "number",
                required: true,
                min: 0.01,
                step: ".01",
              },
            ]}
            initial={{ consultation_fee: m.consultation_fee }}
            onSubmit={async (v) => {
              await membershipsApi.update(clinic, m.id, v.consultation_fee);
              await member.refetch();
            }}
          />
        )}
        {(!invitation || i?.is_pending) && (
          <div className="button-row">
            <Button
              variant="danger"
              onClick={() => {
                setError(null);
                setNotice(null);
                setFutureAppointments(null);
                setOpen(true);
              }}
            >
              {label}
            </Button>
          </div>
        )}
      </Card>
      {notice && (
        <p role="status" style={{ marginTop: 16 }}>
          {notice}
        </p>
      )}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`${label}?`}
        description={
          invitation
            ? "This will invalidate the invitation link. The recipient won’t be able to accept it."
            : futureAppointments !== null
              ? `This doctor has ${futureAppointments} upcoming appointment(s). Confirming will cancel them and email the patients. Paid appointments will not be refunded.`
              : m?.role === "DOCTOR"
                ? "If this doctor has upcoming appointments, continuing will cancel them and email the patients. Paid appointments will not be refunded. The user account and records remain."
                : "This deactivates access to this clinic only; the user account and their records remain. The service will block deactivation of the last active clinic administrator."
        }
        busy={busy}
        onConfirm={() => void action()}
        confirmLabel={
          futureAppointments !== null
            ? "Cancel appointments and deactivate"
            : label
        }
      >
        <FormError error={error} />
      </ConfirmDialog>
    </>
  );
}
