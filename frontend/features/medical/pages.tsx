"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  medicalRecordsApi,
  prescriptionsApi,
  appointmentsApi,
} from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canAuthor, canEditClinical, canReadClinical } from "@/lib/permissions";
import {
  PageHeading,
  Card,
  DataTable,
  Pagination,
  ErrorState,
  Skeleton,
  Empty,
} from "@/components/ui";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import { EntityPicker } from "@/components/forms/entity-picker";
import type { MedicalRecord, RecordInput, Appointment } from "@/types/api";
import { PrescriptionForm } from "./prescription-form";
export function MedicalList({
  prescriptions = false,
}: {
  prescriptions?: boolean;
}) {
  const { user, role, clinicId } = useAuth();
  const [page, setPage] = useState(1);
  const clinicalView = role === "PATIENT" || role === "DOCTOR";
  const records = useQuery({
    queryKey: ["records", page, user?.id, role, clinicId],
    queryFn: () =>
      medicalRecordsApi.list({
        page,
        ...(role === "DOCTOR"
          ? { doctor: user?.id, clinic: clinicId }
          : { patient: user?.id }),
      }),
    enabled: clinicalView && !prescriptions,
  });
  const scripts = useQuery({
    queryKey: ["prescriptions", page, user?.id, role, clinicId],
    queryFn: () =>
      prescriptionsApi.list({
        page,
        ...(role === "DOCTOR"
          ? { doctor: user?.id, clinic: clinicId }
          : { patient: user?.id }),
      }),
    enabled: clinicalView && prescriptions,
  });
  if (!clinicalView)
    return (
      <Empty
        title="Clinical content is private"
        description="Administrative roles do not grant clinical access. Switch to your patient or doctor workspace to view your own clinical content."
      />
    );
  const q = prescriptions ? scripts : records;
  return (
    <>
      <PageHeading
        eyebrow={role === "DOCTOR" ? "Authored by you" : "Your care history"}
        title={prescriptions ? "Prescriptions" : "Medical records"}
        description="Visible only to the patient and authoring doctor."
        action={
          role === "DOCTOR" &&
          canAuthor(user, clinicId) && (
            <Link
              href={
                prescriptions ? "/prescriptions/new" : "/medical-records/new"
              }
              className="button primary"
            >
              {prescriptions ? "Create prescription" : "Create medical record"}
            </Link>
          )
        }
      />
      <Card>
        {q.isPending ? (
          <Skeleton />
        ) : q.error ? (
          <ErrorState error={q.error} retry={() => void q.refetch()} />
        ) : prescriptions && scripts.data ? (
          <>
            <DataTable
              rows={scripts.data.results.filter(
                (r) => !!user && canReadClinical(user, r),
              )}
              rowKey={(r) => r.id}
              caption="Prescriptions"
              columns={[
                {
                  label: "Prescription",
                  render: (r) => (
                    <Link href={`/prescriptions/${r.id}`}>
                      {new Date(r.created_at).toLocaleDateString()}
                    </Link>
                  ),
                },
                { label: "Patient", render: (r) => r.patient_name },
                { label: "Doctor", render: (r) => r.doctor_name },
                { label: "Items", render: (r) => r.items.length },
              ]}
            />
            {!scripts.data.count && <Empty title="No prescriptions yet" />}
            <Pagination {...scripts.data} page={page} onChange={setPage} />
          </>
        ) : records.data ? (
          <>
            <DataTable
              rows={records.data.results.filter(
                (r) => !!user && canReadClinical(user, r),
              )}
              rowKey={(r) => r.id}
              caption="Medical records"
              columns={[
                {
                  label: "Record",
                  render: (r) => (
                    <Link href={`/medical-records/${r.id}`}>
                      {r.diagnosis || "Visit record"}
                    </Link>
                  ),
                },
                { label: "Patient", render: (r) => r.patient_name },
                { label: "Doctor", render: (r) => r.doctor_name },
                {
                  label: "Created",
                  render: (r) => new Date(r.created_at).toLocaleDateString(),
                },
              ]}
            />
            {!records.data.count && <Empty title="No medical records yet" />}
            <Pagination {...records.data} page={page} onChange={setPage} />
          </>
        ) : null}
      </Card>
    </>
  );
}
export function MedicalDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["record", id],
    queryFn: () => medicalRecordsApi.detail(id),
  });
  if (q.isPending) return <Skeleton />;
  if (q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const r = q.data;
  if (!user || !canReadClinical(user, r))
    return <Empty title="This record is private" />;
  return (
    <>
      <Link href="/medical-records" className="breadcrumb">
        ← Medical records
      </Link>
      <PageHeading
        eyebrow={r.clinic_name}
        title={r.diagnosis || "Visit record"}
        description={`${r.patient_name} · ${r.doctor_name}`}
        action={
          canEditClinical(user, r) && (
            <Link
              href={`/medical-records/${id}/edit`}
              className="button secondary"
            >
              Edit record
            </Link>
          )
        }
      />
      {[
        ["Symptoms", r.symptoms],
        ["Diagnosis", r.diagnosis],
        ["Treatment plan", r.treatment_plan],
        ...(user.id === r.doctor ? [["Internal notes", r.notes || ""]] : []),
      ].map(([label, value]) => (
        <Card key={label}>
          <h2>{label}</h2>
          <p className="rich-text">{value || "Not provided"}</p>
        </Card>
      ))}
      <Card>
        <h2>Vital signs</h2>
        {Object.keys(r.vital_signs || {}).length ? (
          <dl className="detail-grid">
            {Object.entries(r.vital_signs).map(([key, value]) => (
              <div key={key}>
                <dt>{key.replaceAll("_", " ")}</dt>
                <dd>
                  {typeof value === "object"
                    ? JSON.stringify(value)
                    : String(value)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="muted">No vital signs recorded.</p>
        )}
      </Card>
      <Card>
        <h2>Prescriptions</h2>
        {r.prescriptions.map((p) => (
          <p key={p.id}>
            <Link className="text-link" href={`/prescriptions/${p.id}`}>
              {new Date(p.created_at).toLocaleDateString()} · {p.items.length}{" "}
              medication items →
            </Link>
          </p>
        ))}
        {canEditClinical(user, r) && (
          <Link
            href={`/prescriptions/new?record=${r.id}`}
            className="button primary"
          >
            Create prescription
          </Link>
        )}
      </Card>
    </>
  );
}
export function RecordEditor({
  id,
  appointmentId = "",
}: {
  id?: string;
  appointmentId?: string;
}) {
  const q = useQuery({
    queryKey: ["record", id],
    queryFn: () => medicalRecordsApi.detail(id!),
    enabled: !!id,
  });
  const { user, clinicId } = useAuth();
  if (id && q.isPending) return <Skeleton />;
  if (id && q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  if (q.data && user && !canEditClinical(user, q.data))
    return (
      <Empty title="Only the active authoring doctor can edit this record" />
    );
  if (!id && !canAuthor(user, clinicId))
    return <Empty title="Choose a clinic where you are an active doctor" />;
  return (
    <>
      <PageHeading
        title={id ? "Edit medical record" : "Create medical record"}
        description="The patient and clinic come from the selected appointment."
      />
      <Card>
        <RecordForm
          key={id || appointmentId}
          existing={q.data}
          initialAppointment={appointmentId}
        />
      </Card>
    </>
  );
}
export function RecordForm({
  existing,
  initialAppointment = "",
}: {
  existing?: MedicalRecord;
  initialAppointment?: string;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [appointment, setAppointment] = useState(
    existing?.appointment || initialAppointment,
  );
  const selected = useQuery({
    queryKey: ["record-appointment", appointment],
    queryFn: () => appointmentsApi.detail(appointment),
    enabled: !!appointment && !existing,
  });
  const validAppointment = (a: Appointment) =>
    !!user &&
    a.doctor === user.id &&
    ["CONFIRMED", "COMPLETED"].includes(a.status) &&
    canAuthor(user, a.clinic);
  const fields: FieldSpec[] = [
    { name: "symptoms", label: "Symptoms", type: "textarea" },
    { name: "diagnosis", label: "Diagnosis", type: "textarea", required: true },
    { name: "treatment_plan", label: "Treatment plan", type: "textarea" },
    {
      name: "bp",
      label: "Blood pressure",
      description: "Enter the measurement recorded at the visit.",
    },
    { name: "pulse", label: "Pulse", type: "number", min: 0 },
    {
      name: "temperature_c",
      label: "Temperature (°C)",
      type: "number",
      step: ".1",
    },
    {
      name: "notes",
      label: "Internal notes",
      type: "textarea",
      description:
        "Visible to the authoring doctor; omitted from ordinary patient views.",
    },
  ];
  const initial: Record<string, string> = existing
    ? {
        symptoms: existing.symptoms,
        diagnosis: existing.diagnosis,
        treatment_plan: existing.treatment_plan,
        notes: existing.notes || "",
        bp: String(existing.vital_signs?.bp || ""),
        pulse:
          existing.vital_signs?.pulse === undefined
            ? ""
            : String(existing.vital_signs.pulse),
        temperature_c:
          existing.vital_signs?.temperature_c === undefined
            ? ""
            : String(existing.vital_signs.temperature_c),
      }
    : {};
  return (
    <div className="form-stack">
      {!existing && (
        <EntityPicker
          label="Appointment"
          queryKey={["clinical-appointments", user?.id]}
          load={async (page) => {
            const data = await appointmentsApi.list({ page, doctor: user?.id });
            return { ...data, results: data.results.filter(validAppointment) };
          }}
          value={appointment}
          onChange={setAppointment}
          idOf={(a) => a.id}
          labelOf={(a) =>
            `${a.patient_name} · ${a.clinic_name} · ${a.appointment_date} ${a.start_time.slice(0, 5)} · ${a.status}`
          }
        />
      )}{" "}
      {selected.data && (
        <p className="alert">
          Patient: {selected.data.patient_name} · Clinic:{" "}
          {selected.data.clinic_name}
        </p>
      )}
      <SmartForm
        fields={fields}
        initial={initial}
        validate={() =>
          !existing && (!selected.data || !validAppointment(selected.data))
            ? "Choose an eligible confirmed or completed appointment that is assigned to you."
            : undefined
        }
        onSubmit={async (v) => {
          const vital_signs: Record<string, unknown> = {
            ...(existing?.vital_signs || {}),
          };
          for (const key of ["bp", "pulse", "temperature_c"]) {
            if (v[key])
              vital_signs[key] = key === "bp" ? v[key] : Number(v[key]);
            else delete vital_signs[key];
          }
          const content: Omit<RecordInput, "appointment"> = {
            symptoms: v.symptoms,
            diagnosis: v.diagnosis,
            treatment_plan: v.treatment_plan,
            notes: v.notes,
            vital_signs,
          };
          const result = existing
            ? await medicalRecordsApi.update(existing.id, content)
            : await medicalRecordsApi.create({ appointment, ...content });
          router.push(`/medical-records/${result.id}`);
        }}
      />
      {selected.error && (
        <ErrorState
          error={selected.error}
          retry={() => void selected.refetch()}
        />
      )}
    </div>
  );
}
export function PrescriptionCreate({ record = "" }: { record?: string }) {
  return (
    <>
      <PageHeading
        title="Create prescription"
        description="Choose a record you authored, then add the medication instructions."
      />
      <Card>
        <PrescriptionForm initialRecord={record} />
      </Card>
    </>
  );
}
export function PrescriptionDetail({ id }: { id: string }) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["prescription", id],
    queryFn: () => prescriptionsApi.detail(id),
  });
  if (q.isPending) return <Skeleton />;
  if (q.error)
    return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const p = q.data;
  if (!user || !canReadClinical(user, p))
    return <Empty title="This prescription is private" />;
  return (
    <>
      <Link href="/prescriptions" className="breadcrumb">
        ← Prescriptions
      </Link>
      <PageHeading
        title="Prescription"
        description={`${p.patient_name} · ${p.doctor_name} · ${new Date(p.created_at).toLocaleDateString()}`}
      />
      <Card>
        <h2>General instructions</h2>
        <p className="rich-text">{p.general_instructions || "None provided"}</p>
      </Card>
      {p.items.map((item, index) => (
        <Card key={item.id || index}>
          <p className="eyebrow">Medication {index + 1}</p>
          <h2>{item.medication_name}</h2>
          <dl className="detail-grid">
            {[
              ["Dosage", item.dosage],
              ["Frequency", item.frequency],
              ["Duration", item.duration],
              ["Instructions", item.instructions],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="rich-text">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
      <Link className="text-link" href={`/medical-records/${p.medical_record}`}>
        View related medical record →
      </Link>
    </>
  );
}
