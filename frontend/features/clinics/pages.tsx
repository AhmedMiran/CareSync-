"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Stethoscope } from "lucide-react";
import { clinicsApi } from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canManageClinic } from "@/lib/permissions";
import {
  PageHeading,
  Card,
  Empty,
  ErrorState,
  Skeleton,
  Pagination,
  StatusBadge,
  Button,
  ConfirmDialog,
  FormError,
} from "@/components/ui";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import type { Clinic, ClinicInput } from "@/types/api";
export function ClinicsPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["clinics", page],
    queryFn: () => clinicsApi.list({ page }),
  });
  return (
    <>
      <PageHeading
        eyebrow="Find your care"
        title="A clinic that fits your life."
        description="Explore active clinics and their doctors."
        action={
          user?.is_platform_admin && (
            <Link href="/clinics/new" className="button primary">
              Create clinic
            </Link>
          )
        }
      />
      <label className="toolbar">
        Filter clinics on this page
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Clinic name or address"
        />
      </label>
      {q.isPending ? (
        <Skeleton />
      ) : q.error ? (
        <ErrorState error={q.error} retry={() => void q.refetch()} />
      ) : (
        <>
          <div className="entity-grid">
            {q.data.results
              .filter((c) =>
                (c.name + " " + c.address)
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )
              .map((c) => (
                <article className="entity-card" key={c.id}>
                  <div
                    className="button-row"
                    style={{ marginTop: 0, justifyContent: "space-between" }}
                  >
                    <MapPin color="#087b74" />
                    <StatusBadge status={c.is_active ? "Active" : "Inactive"} />
                  </div>
                  <h2 style={{ marginTop: 20 }}>{c.name}</h2>
                  <p>{c.address}</p>
                  <p>{c.timezone}</p>
                  <div className="button-row">
                    <Link
                      href={`/clinics/${c.id}`}
                      className="button secondary"
                    >
                      View clinic
                    </Link>
                    {c.is_active && (
                      <Link href={`/book?clinic=${c.id}`} className="text-link">
                        Find a doctor →
                      </Link>
                    )}
                  </div>
                </article>
              ))}
          </div>
          {!q.data.count && <Empty title="No clinics available" />}
          <Pagination {...q.data} page={page} onChange={setPage} />
        </>
      )}
    </>
  );
}
const baseFields: FieldSpec[] = [
  { name: "name", label: "Clinic name", required: true },
  { name: "email", label: "Clinic email", type: "email", required: true },
  { name: "phone", label: "Phone", type: "tel", required: true },
  { name: "address", label: "Address", type: "textarea", required: true },
];
function ClinicForm({
  clinic,
  onSaved,
}: {
  clinic?: Clinic;
  onSaved: (c: Clinic) => void;
}) {
  const { user } = useAuth();
  const fields = [
    ...baseFields,
    ...(user?.is_platform_admin
      ? [
          {
            name: "timezone",
            label: "Timezone",
            type: "select" as const,
            required: true,
            options: Intl.supportedValuesOf("timeZone")
              .concat("UTC")
              .map((v) => ({ value: v, label: v })),
            description:
              "Timezone changes are rejected once any appointment exists.",
          },
        ]
      : []),
  ];
  return (
    <SmartForm
      fields={fields}
      initial={
        clinic
          ? {
              name: clinic.name,
              email: clinic.email,
              phone: clinic.phone,
              address: clinic.address,
              timezone: clinic.timezone,
            }
          : { timezone: "Asia/Karachi" }
      }
      onSubmit={async (v) =>
        onSaved(
          clinic
            ? await clinicsApi.update(clinic.id, v)
            : await clinicsApi.create(v as unknown as ClinicInput),
        )
      }
    />
  );
}
export function ClinicCreate() {
  const router = useRouter();
  const { user } = useAuth();
  if (!user?.is_platform_admin)
    return (
      <ErrorState
        error={new Error("Only platform administrators can create clinics.")}
      />
    );
  return (
    <>
      <PageHeading title="Create a clinic" />
      <Card>
        <ClinicForm onSaved={(c) => router.push(`/clinics/${c.id}`)} />
      </Card>
    </>
  );
}
export function ClinicDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["clinic", id],
    queryFn: () => clinicsApi.detail(id),
  });
  const [page, setPage] = useState(1);
  const doctors = useQuery({
    queryKey: ["doctors", id, page],
    queryFn: () => clinicsApi.doctors(id, { page }),
    enabled: !!q.data?.is_active,
  });
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (q.isPending) return <Skeleton />;
  if (q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const c = q.data;
  const manage = canManageClinic(user, id);
  async function lifecycle() {
    setBusy(true);
    setError(null);
    try {
      await clinicsApi.lifecycle(id, c.is_active ? "deactivate" : "reactivate");
      setConfirm(false);
      await q.refetch();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link href="/clinics" className="breadcrumb">
        ← Clinics
      </Link>
      <PageHeading
        eyebrow={c.timezone}
        title={c.name}
        description={c.address}
        action={
          manage && (
            <Button variant="secondary" onClick={() => setEdit(!edit)}>
              {edit ? "Close editor" : "Edit clinic"}
            </Button>
          )
        }
      />
      {edit && (
        <Card>
          <ClinicForm
            clinic={c}
            onSaved={() => {
              setEdit(false);
              void q.refetch();
            }}
          />
        </Card>
      )}
      <Card>
        <div className="detail-grid">
          <div>
            <small>Email</small>
            <p>
              <a className="text-link" href={`mailto:${c.email}`}>
                {c.email}
              </a>
            </p>
          </div>
          <div>
            <small>Phone</small>
            <p>
              <a className="text-link" href={`tel:${c.phone}`}>
                {c.phone}
              </a>
            </p>
          </div>
        </div>
        <StatusBadge status={c.is_active ? "Active" : "Inactive"} />
        {manage && (
          <div className="button-row">
            <Link className="button secondary" href={`/clinics/${id}/staff`}>
              Manage staff
            </Link>
            <Link
              className="button secondary"
              href={`/clinics/${id}/invitations`}
            >
              Invitations
            </Link>
            {user?.is_platform_admin && (
              <Button variant="danger" onClick={() => setConfirm(true)}>
                {c.is_active ? "Deactivate" : "Reactivate"} clinic
              </Button>
            )}
          </div>
        )}
      </Card>
      <h2>Meet the clinic’s doctors</h2>
      {!c.is_active ? (
        <Empty title="Clinic is inactive" />
      ) : doctors.isPending ? (
        <Skeleton />
      ) : doctors.error ? (
        <ErrorState
          error={doctors.error}
          retry={() => void doctors.refetch()}
        />
      ) : (
        <>
          <div className="entity-grid">
            {doctors.data?.results.map((d) => (
              <article className="entity-card" key={d.doctor_id}>
                <Stethoscope color="#087b74" />
                <h2 style={{ marginTop: 15 }}>{d.full_name}</h2>
                <p>{d.specialization || "Specialization not provided"}</p>
                <p>
                  Consultation fee: {d.consultation_fee}
                  <br />
                  <small>Currency confirmed at checkout.</small>
                </p>
                <Link
                  href={`/book?clinic=${id}&doctor=${d.doctor_id}`}
                  className="button primary"
                >
                  View availability
                </Link>
              </article>
            ))}
          </div>
          {doctors.data && !doctors.data.count && (
            <Empty title="No active doctors" />
          )}
          {doctors.data && (
            <Pagination {...doctors.data} page={page} onChange={setPage} />
          )}
        </>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        busy={busy}
        title={`${c.is_active ? "Deactivate" : "Reactivate"} clinic?`}
        description={
          c.is_active
            ? "Future active appointments must be resolved first. Weekly schedules will be disabled. History is retained."
            : "An active clinic administrator is required. Previously disabled schedules must be re-enabled separately."
        }
        onConfirm={() => void lifecycle()}
      >
        <FormError error={error} />
      </ConfirmDialog>
    </>
  );
}
