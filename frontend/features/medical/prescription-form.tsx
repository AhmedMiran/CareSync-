"use client";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { medicalRecordsApi, prescriptionsApi } from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canEditClinical } from "@/lib/permissions";
import { EntityPicker } from "@/components/forms/entity-picker";
import { Button, FormError, ErrorState } from "@/components/ui";
import { ApiError, errorFields } from "@/lib/errors";
const schema = z.object({
  medical_record: z.string().min(1, "Select a medical record."),
  general_instructions: z.string(),
  items: z
    .array(
      z.object({
        medication_name: z.string().min(1, "Medication is required."),
        dosage: z.string().min(1, "Dosage is required."),
        frequency: z.string().min(1, "Frequency is required."),
        duration: z.string().min(1, "Duration is required."),
        instructions: z.string(),
      }),
    )
    .min(1, "Add at least one medication."),
});
type Values = z.infer<typeof schema>;
const blank = {
  medication_name: "",
  dosage: "",
  frequency: "",
  duration: "",
  instructions: "",
};
export function PrescriptionForm({
  initialRecord = "",
}: {
  initialRecord?: string;
}) {
  const router = useRouter();
  const { user } = useAuth();
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      medical_record: initialRecord,
      general_instructions: "",
      items: [blank],
    },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const recordId = useWatch({ control, name: "medical_record" });
  const record = useQuery({
    queryKey: ["prescription-record", recordId],
    queryFn: () => medicalRecordsApi.detail(recordId),
    enabled: !!recordId,
  });
  const [error, setError] = useState<unknown>(null);
  const lock = useRef(false);
  async function submit(v: Values) {
    if (lock.current) return;
    setError(null);
    if (!record.data || !user || !canEditClinical(user, record.data)) {
      setError(
        new Error(
          "Select a record you authored at a clinic where your doctor membership is active.",
        ),
      );
      return;
    }
    lock.current = true;
    try {
      const p = await prescriptionsApi.create(v);
      router.push(`/prescriptions/${p.id}`);
    } catch (e) {
      setError(e);
    } finally {
      lock.current = false;
    }
  }
  const backendFields =
    error instanceof ApiError ? errorFields(error.body) : {};
  return (
    <form
      className="form-stack"
      onSubmit={(event) => void handleSubmit(submit)(event)}
    >
      <FormError error={error} />
      <EntityPicker
        label="Medical record"
        queryKey={["prescription-records", user?.id]}
        load={async (page) => {
          const data = await medicalRecordsApi.list({ page, doctor: user?.id });
          return {
            ...data,
            results: data.results.filter(
              (r) => !!user && canEditClinical(user, r),
            ),
          };
        }}
        value={recordId}
        onChange={(id) =>
          setValue("medical_record", id, { shouldValidate: true })
        }
        idOf={(r) => r.id}
        labelOf={(r) => `${r.patient_name} · ${r.diagnosis} · ${r.clinic_name}`}
      />
      {errors.medical_record && (
        <p role="alert" className="field-error">
          {errors.medical_record.message}
        </p>
      )}
      {record.error && (
        <ErrorState error={record.error} retry={() => void record.refetch()} />
      )}
      <label>
        General instructions
        <textarea {...register("general_instructions")} />
      </label>
      {fields.map((field, index) => (
        <fieldset className="medication-row" key={field.id}>
          <legend>Medication {index + 1}</legend>
          <div className="form-grid">
            {(
              [
                "medication_name",
                "dosage",
                "frequency",
                "duration",
                "instructions",
              ] as const
            ).map((name) => (
              <label key={name}>
                {name.replaceAll("_", " ")}
                <input
                  {...register(`items.${index}.${name}`)}
                  aria-invalid={!!errors.items?.[index]?.[name]}
                  aria-describedby={`med-${index}-${name}`}
                />
                <span id={`med-${index}-${name}`} className="field-error">
                  {errors.items?.[index]?.[name]?.message ||
                    backendFields[`items.${index}.${name}`]}
                </span>
              </label>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            disabled={fields.length === 1 || isSubmitting}
            onClick={() => remove(index)}
          >
            Remove medication {index + 1}
          </Button>
        </fieldset>
      ))}
      <div className="button-row">
        <Button
          type="button"
          variant="secondary"
          disabled={isSubmitting}
          onClick={() => append({ ...blank })}
        >
          Add medication
        </Button>
        <Button
          type="submit"
          disabled={isSubmitting || record.isPending || !record.data}
        >
          {isSubmitting ? "Saving…" : "Create prescription"}
        </Button>
      </div>
    </form>
  );
}
