"use client";
import { useMemo, useState, useRef, useId } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { ApiError, errorFields } from "@/lib/errors";
import { Button, FormError } from "@/components/ui";
export interface FieldSpec {
  name: string;
  label: string;
  type?:
    | "text"
    | "email"
    | "password"
    | "tel"
    | "date"
    | "time"
    | "number"
    | "textarea"
    | "select";
  required?: boolean;
  options?: { value: string; label: string }[];
  description?: string;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: string;
  autoComplete?: string;
  visibleWhen?: { field: string; value: string };
}
export function SmartForm({
  fields,
  initial = {},
  onSubmit,
  submitLabel = "Save changes",
  successMessage = "Saved successfully.",
  validate,
  children,
}: {
  fields: FieldSpec[];
  initial?: Record<string, string>;
  onSubmit: (v: Record<string, string>) => Promise<unknown>;
  submitLabel?: string;
  successMessage?: string;
  validate?: (v: Record<string, string>) => string | undefined;
  children?: React.ReactNode;
}) {
  const formId = useId();
  const schema = useMemo(
    () =>
      z.object(
        Object.fromEntries(
          fields.map((f) => [
            f.name,
            z
              .string()
              .refine(
                (v) => !f.required || v.trim().length > 0,
                `${f.label} is required`,
              )
              .refine(
                (v) =>
                  !v ||
                  f.type !== "email" ||
                  z.string().email().safeParse(v).success,
                "Enter a valid email address.",
              )
              .refine(
                (v) =>
                  !v ||
                  f.type !== "number" ||
                  (Number.isFinite(Number(v)) &&
                    (f.min === undefined || Number(v) >= f.min) &&
                    (f.max === undefined || Number(v) <= f.max)),
                "Enter a number within the allowed range.",
              ),
          ]),
        ),
      ),
    [fields],
  );
  const {
    register,
    handleSubmit,
    setError,
    control,
    formState: { errors, isSubmitting },
  } = useForm<Record<string, string>>({
    resolver: zodResolver(schema),
    defaultValues: Object.fromEntries(
      fields.map((f) => [f.name, initial[f.name] ?? ""]),
    ),
  });
  const values = useWatch({ control });
  const [error, setFailure] = useState<unknown>(null);
  const lock = useRef(false);
  const errorRef = useRef<HTMLDivElement>(null);
  async function submit(v: Record<string, string>) {
    if (lock.current) return;
    lock.current = true;
    setFailure(null);
    try {
      const invalid = validate?.(v);
      if (invalid) throw new Error(invalid);
      await onSubmit(v);
      if (successMessage) toast.success(successMessage);
    } catch (e) {
      setFailure(e);
      if (e instanceof ApiError)
        for (const [k, message] of Object.entries(errorFields(e.body)))
          if (fields.some((f) => f.name === k)) setError(k, { message });
      setTimeout(() => errorRef.current?.focus(), 0);
    } finally {
      lock.current = false;
    }
  }
  return (
    <form
      className="form-stack"
      onSubmit={(event) => void handleSubmit(submit)(event)}
      noValidate
    >
      <div ref={errorRef} tabIndex={-1}>
        <FormError error={error} />
      </div>
      <div className="form-grid">
        {fields
          .filter(
            (f) =>
              !f.visibleWhen ||
              values[f.visibleWhen.field] === f.visibleWhen.value,
          )
          .map((f) => (
            <div
              className={`field ${f.type === "textarea" ? "span-2" : ""}`}
              key={f.name}
            >
              <label htmlFor={`${formId}-${f.name}`}>
                {f.label}
                {f.required ? " *" : ""}
              </label>
              {f.type === "select" ? (
                <select
                  id={`${formId}-${f.name}`}
                  {...register(f.name)}
                  disabled={f.disabled || isSubmitting}
                  aria-invalid={!!errors[f.name]}
                  aria-describedby={`${formId}-${f.name}-help`}
                >
                  <option value="">Select {f.label.toLowerCase()}</option>
                  {f.options?.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === "textarea" ? (
                <textarea
                  id={`${formId}-${f.name}`}
                  {...register(f.name)}
                  disabled={f.disabled || isSubmitting}
                  aria-invalid={!!errors[f.name]}
                  aria-describedby={`${formId}-${f.name}-help`}
                />
              ) : (
                <input
                  id={`${formId}-${f.name}`}
                  type={f.type || "text"}
                  {...register(f.name)}
                  readOnly={f.disabled}
                  disabled={isSubmitting}
                  min={f.min}
                  max={f.max}
                  step={f.step}
                  autoComplete={f.autoComplete}
                  aria-invalid={!!errors[f.name]}
                  aria-describedby={`${formId}-${f.name}-help`}
                />
              )}
              <span id={`${formId}-${f.name}-help`}>
                {errors[f.name]?.message ? (
                  <span className="field-error">
                    {String(errors[f.name]?.message)}
                  </span>
                ) : f.description ? (
                  <small>{f.description}</small>
                ) : null}
              </span>
            </div>
          ))}
      </div>
      {children}
      <div>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Please wait…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
