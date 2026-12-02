"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowUpRight, CheckCircle2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import { clinicRequestsApi } from "@/lib/api";

const baseFields: FieldSpec[] = [
  { name: "clinic_name", label: "Clinic name", required: true },
  {
    name: "clinic_email",
    label: "Clinic email",
    type: "email",
    required: true,
  },
  {
    name: "clinic_phone",
    label: "Clinic phone",
    type: "tel",
    required: true,
  },
  {
    name: "clinic_address",
    label: "Clinic address",
    type: "textarea",
    required: true,
  },
  {
    name: "timezone",
    label: "Clinic timezone",
    type: "select",
    required: true,
    description:
      "Prefilled from this device. Confirm or change it to the clinic’s IANA timezone (for example, Asia/Karachi).",
  },
  { name: "contact_name", label: "Your name", required: true },
  {
    name: "contact_email",
    label: "Your email",
    type: "email",
    required: true,
  },
  { name: "contact_role", label: "Your role (optional)" },
  {
    name: "message",
    label: "How can CareSync help? (optional)",
    type: "textarea",
  },
];

function subscribeTimezone() {
  return () => {};
}

function getBrowserTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
}

function getServerTimezone() {
  return null;
}

export function ClinicRegistration() {
  const [submitted, setSubmitted] = useState(false);
  const timezone = useSyncExternalStore(
    subscribeTimezone,
    getBrowserTimezone,
    getServerTimezone,
  );
  const timezoneOptions = useMemo(() => {
    if (timezone === null) return [];
    const zones = new Set(Intl.supportedValuesOf("timeZone"));
    if (timezone) zones.add(timezone);
    return Array.from(zones)
      .sort((a, b) => a.localeCompare(b))
      .map((zone) => ({ value: zone, label: zone }));
  }, [timezone]);
  const fields = useMemo(
    () =>
      baseFields.map((field) =>
        field.name === "timezone"
          ? { ...field, options: timezoneOptions }
          : field,
      ),
    [timezoneOptions],
  );

  async function submit(values: Record<string, string>) {
    await clinicRequestsApi.create({
      clinic_name: values.clinic_name,
      clinic_email: values.clinic_email,
      clinic_phone: values.clinic_phone,
      clinic_address: values.clinic_address,
      timezone: values.timezone.trim(),
      contact_name: values.contact_name,
      contact_email: values.contact_email,
      ...(values.contact_role.trim()
        ? { contact_role: values.contact_role.trim() }
        : {}),
      ...(values.message.trim() ? { message: values.message.trim() } : {}),
    });
    setSubmitted(true);
  }

  return (
    <main id="main" className="clinic-registration">
      <section className="container clinic-registration-layout">
        <div className="clinic-registration-copy">
          <p className="eyebrow">
            <span className="tiny-dot" /> For clinics ready to grow
          </p>
          <h1>
            Bring your clinic
            <br />
            <em>to CareSync.</em>
          </h1>
          <p className="hero-description">
            Tell us a little about your clinic. Our team will review your
            application and email you a secure link to verify your contact
            address.
          </p>
          <div className="clinic-registration-note">
            <ShieldCheck size={21} />
            <p>
              Your request stays pending while we verify your email. No account
              or clinic is created at this step.
            </p>
          </div>
        </div>
        <div className="clinic-registration-card">
          {submitted ? (
            <div className="clinic-registration-success" role="status">
              <CheckCircle2 size={42} />
              <p className="eyebrow">Request received</p>
              <h2>Check your email.</h2>
              <p>
                We’ve received your clinic application. Check the contact email
                you provided for a verification link from CareSync.
              </p>
            </div>
          ) : (
            <>
              <p className="eyebrow">Clinic application</p>
              <h2>Let’s get to know your clinic.</h2>
              <p className="muted">Fields marked with * are required.</p>
              {timezone === null ? (
                <p className="muted" role="status">
                  Preparing your application form…
                </p>
              ) : (
                <SmartForm
                  fields={fields}
                  initial={{ timezone }}
                  onSubmit={submit}
                  submitLabel="Send clinic application"
                  successMessage=""
                >
                  <p className="clinic-registration-privacy">
                    By submitting, you’re asking CareSync to contact you about
                    this clinic application.
                  </p>
                </SmartForm>
              )}
            </>
          )}
          <div className="clinic-registration-footer">
            <span>Already have a clinic workspace?</span>
            <Link href="/login">
              Log in <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
