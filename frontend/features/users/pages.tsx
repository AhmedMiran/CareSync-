"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { usersApi, authApi, healthApi } from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import {
  PageHeading,
  Card,
  DataTable,
  StatusBadge,
  ErrorState,
  Skeleton,
  Pagination,
  Empty,
  Button,
} from "@/components/ui";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
export function ProfilePage() {
  const { user, reload } = useAuth();
  if (!user) return null;
  const identity: FieldSpec[] = [
    { name: "first_name", label: "First name", required: true },
    { name: "last_name", label: "Last name", required: true },
    { name: "username", label: "Username", required: true },
    { name: "phone", label: "Phone", type: "tel" },
  ];
  const doctorAllowed =
    user.is_platform_admin ||
    user.memberships.some((m) => m.role === "DOCTOR" && m.is_active);
  return (
    <>
      <PageHeading
        title="Your profile"
        description="Keep your account and care details up to date."
      />
      <Card>
        <h2>Personal details</h2>
        <p className="muted">
          {user.email} · Change your email in account settings.
        </p>
        <SmartForm
          fields={identity}
          initial={{
            first_name: user.first_name,
            last_name: user.last_name,
            username: user.username,
            phone: user.phone || "",
          }}
          onSubmit={async (v) => {
            await usersApi.update(v);
            await reload();
          }}
        />
      </Card>
      <Card>
        <h2>Patient profile</h2>
        <p className="muted">
          {user.patient_profile
            ? "Edit your personal care information."
            : "Create a patient profile for your own care."}
        </p>
        <SmartForm
          fields={[
            { name: "date_of_birth", label: "Date of birth", type: "date" },
            {
              name: "gender",
              label: "Gender",
              type: "select",
              options: [
                { value: "MALE", label: "Male" },
                { value: "FEMALE", label: "Female" },
                { value: "OTHER", label: "Other" },
              ],
            },
            { name: "blood_group", label: "Blood group" },
            {
              name: "emergency_contact",
              label: "Emergency contact",
              type: "tel",
            },
          ]}
          initial={
            user.patient_profile
              ? {
                  date_of_birth: user.patient_profile.date_of_birth || "",
                  gender: user.patient_profile.gender,
                  blood_group: user.patient_profile.blood_group,
                  emergency_contact: user.patient_profile.emergency_contact,
                }
              : {}
          }
          onSubmit={async (v) => {
            await usersApi.savePatient(
              { ...v, date_of_birth: v.date_of_birth || null },
              !!user.patient_profile,
            );
            await reload();
          }}
        />
      </Card>
      {doctorAllowed && (
        <Card>
          <h2>Doctor profile</h2>
          <SmartForm
            fields={[
              ...(!user.doctor_profile
                ? [
                    {
                      name: "license_number",
                      label: "License number",
                      required: true,
                    },
                  ]
                : []),
              {
                name: "specialization",
                label: "Specialization",
                required: true,
              },
              {
                name: "bio",
                label: "Professional biography",
                type: "textarea",
              },
            ]}
            initial={{
              specialization: user.doctor_profile?.specialization || "",
              bio: user.doctor_profile?.bio || "",
            }}
            onSubmit={async (v) => {
              await usersApi.saveDoctor(v, !!user.doctor_profile);
              await reload();
            }}
          >
            {user.doctor_profile && (
              <p className="muted">
                License: {user.doctor_profile.license_number}. Contact the
                platform administrator for credential corrections.
              </p>
            )}
          </SmartForm>
        </Card>
      )}
      <Card>
        <h2>Your clinic memberships</h2>
        {user.memberships.length ? (
          <DataTable
            caption="My clinic memberships"
            rows={user.memberships}
            rowKey={(m) => m.id}
            columns={[
              {
                label: "Clinic",
                render: (m) => (
                  <Link href={`/clinics/${m.clinic_id}`}>{m.clinic_name}</Link>
                ),
              },
              { label: "Role", render: (m) => m.role.replaceAll("_", " ") },
              {
                label: "Status",
                render: (m) => (
                  <StatusBadge status={m.is_active ? "Active" : "Inactive"} />
                ),
              },
            ]}
          />
        ) : (
          <Empty
            title="No staff memberships"
            description="You can use your patient workspace to book your own appointments."
          />
        )}
      </Card>
    </>
  );
}
export function SettingsPage() {
  const { reload, logout } = useAuth();
  return (
    <>
      <PageHeading
        title="Account settings"
        description="Manage your sign-in details."
      />
      <Card>
        <h2>Change password</h2>
        <SmartForm
          fields={[
            {
              name: "current_password",
              label: "Current password",
              type: "password",
              required: true,
              autoComplete: "current-password",
            },
            {
              name: "new_password",
              label: "New password",
              type: "password",
              required: true,
              autoComplete: "new-password",
            },
            {
              name: "confirm_password",
              label: "Confirm new password",
              type: "password",
              required: true,
              autoComplete: "new-password",
            },
          ]}
          validate={(v) =>
            v.new_password !== v.confirm_password
              ? "Passwords do not match."
              : undefined
          }
          onSubmit={async (v) => {
            await authApi.setPassword({
              current_password: v.current_password,
              new_password: v.new_password,
            });
            await logout();
          }}
          submitLabel="Change password and sign out"
        />
      </Card>
      <Card>
        <h2>Change email</h2>
        <SmartForm
          fields={[
            {
              name: "current_password",
              label: "Current password",
              type: "password",
              required: true,
            },
            {
              name: "new_email",
              label: "New email address",
              type: "email",
              required: true,
            },
          ]}
          onSubmit={async (v) => {
            await authApi.setEmail(v);
            await reload();
          }}
        />
      </Card>
      <Card>
        <h2>Account retention</h2>
        <p className="muted">
          Self-service account deletion is not supported. Contact your clinic
          for account assistance. Clinical and financial history is retained.
        </p>
      </Card>
    </>
  );
}
export function UserDirectory() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["users", page],
    queryFn: () => usersApi.list({ page }),
    enabled: !!user?.is_platform_admin,
  });
  if (!user?.is_platform_admin)
    return <Empty title="Platform administrator access required" />;
  return (
    <>
      <PageHeading
        title="User directory"
        description="Platform administration. This directory does not grant access to clinical records."
      />
      <label className="toolbar">
        Filter this page
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Name or email"
        />
      </label>
      <Card>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : (
          <>
            <DataTable
              rows={q.data.results.filter((u) =>
                (u.first_name + " " + u.last_name + " " + u.email)
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )}
              rowKey={(u) => u.id}
              caption="User directory"
              columns={[
                {
                  label: "Name",
                  render: (u) => (
                    <Link href={`/users/${u.id}`}>
                      {u.first_name} {u.last_name}
                    </Link>
                  ),
                },
                { label: "Email", render: (u) => u.email },
                {
                  label: "Platform admin",
                  render: (u) => (u.is_platform_admin ? "Yes" : "No"),
                },
                {
                  label: "Account",
                  render: (u) => (
                    <StatusBadge status={u.is_active ? "Active" : "Inactive"} />
                  ),
                },
              ]}
            />
            <Pagination {...q.data} page={page} onChange={setPage} />
          </>
        )}
      </Card>
    </>
  );
}
export function UserDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["user", id],
    queryFn: () => usersApi.detail(id),
    enabled: !!user?.is_platform_admin,
  });
  if (!user?.is_platform_admin)
    return <Empty title="Platform administrator access required" />;
  if (q.isPending) return <Skeleton />;
  if (q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const u = q.data;
  return (
    <>
      <Link href="/users" className="breadcrumb">
        ← User directory
      </Link>
      <PageHeading
        title={`${u.first_name} ${u.last_name}`}
        description={u.email}
      />
      <Card>
        <p>Username: {u.username}</p>
        <p>Phone: {u.phone || "Not provided"}</p>
        <StatusBadge status={u.is_active ? "Active" : "Inactive"} />
      </Card>
      <Card>
        <h2>Clinic roles</h2>
        <DataTable
          rows={u.memberships}
          rowKey={(m) => m.id}
          caption="User memberships"
          columns={[
            {
              label: "Clinic",
              render: (m) => (
                <Link href={`/clinics/${m.clinic_id}/staff/${m.id}`}>
                  {m.clinic_name}
                </Link>
              ),
            },
            { label: "Role", render: (m) => m.role.replaceAll("_", " ") },
            {
              label: "Status",
              render: (m) => (
                <StatusBadge status={m.is_active ? "Active" : "Inactive"} />
              ),
            },
          ]}
        />
        <Link href="/staff" className="button secondary">
          Assign a clinic role
        </Link>
      </Card>
      <p className="muted">
        Medical records and prescriptions are not available through
        administrative user access.
      </p>
    </>
  );
}
export function Operations() {
  const { user } = useAuth();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: healthApi.get,
    enabled: !!user?.is_platform_admin,
    refetchInterval: 30000,
  });
  if (!user?.is_platform_admin)
    return <Empty title="Platform administrator access required" />;
  return (
    <>
      <PageHeading
        title="Operations"
        description="Application and database readiness."
      />
      <Card>
        <h2>Service health</h2>
        {health.isPending ? (
          <Skeleton />
        ) : health.error ? (
          <ErrorState
            error={health.error}
            retry={() => void health.refetch()}
          />
        ) : (
          <>
            <StatusBadge
              status={health.data.status === "ok" ? "Active" : "Inactive"}
            />
            <p style={{ marginTop: 20 }}>Database: {health.data.database}</p>
            <Button variant="secondary" onClick={() => void health.refetch()}>
              Check now
            </Button>
          </>
        )}
      </Card>
      <Card>
        <h2>Payment investigation</h2>
        <p>
          Open an appointment to inspect its cancellation and refund summary. A
          payment status link is available when the booking reference is
          retained in this browser session.
        </p>
        <Link href="/appointments" className="button secondary">
          Review appointments
        </Link>
        <p className="muted" style={{ marginTop: 20 }}>
          There is no payment-list or reconciliation API. Authorized operators
          must use the backend maintenance commands and Stripe dashboard for
          further investigation.
        </p>
        <a
          className="text-link"
          href="https://dashboard.stripe.com/"
          target="_blank"
          rel="noreferrer"
        >
          Open Stripe dashboard ↗
        </a>
      </Card>
    </>
  );
}
