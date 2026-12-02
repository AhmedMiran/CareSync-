"use client";
import { useRouter } from "next/navigation";
import { useState, useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { clinicsApi, schedulesApi, appointmentsApi } from "@/lib/api";
import { useAuth } from "@/features/auth/provider";
import { canBookManual } from "@/lib/permissions";
import { EntityPicker } from "@/components/forms/entity-picker";
import {
  PageHeading,
  Card,
  Button,
  ErrorState,
  Skeleton,
  Empty,
  FormError,
} from "@/components/ui";
import { Checkout } from "@/features/payments/checkout";
import { rememberPayment } from "@/lib/stripe/storage";
import { clinicToday, dateLabel } from "@/lib/dates";
import type {
  Doctor,
  Patient,
  Slot,
  PaidBooking,
  BookingInput,
} from "@/types/api";
import { ApiError } from "@/lib/errors";
export function bookingPayload(
  clinic: string,
  doctor: string,
  date: string,
  slot: Slot,
  reason: string,
): BookingInput {
  return {
    clinic,
    doctor,
    appointment_date: date,
    start_time: slot.start_time,
    end_time: slot.end_time,
    reason,
  };
}
export function Booking({
  manual = false,
  initialClinic = "",
  initialDoctor = "",
}: {
  manual?: boolean;
  initialClinic?: string;
  initialDoctor?: string;
}) {
  const { user, clinicId } = useAuth();
  const router = useRouter();
  const [clinic, setClinic] = useState(
    initialClinic || (manual ? clinicId : ""),
  );
  const [doctor, setDoctor] = useState<Doctor | null>(null);
  const [doctorId, setDoctorId] = useState(initialDoctor);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [date, setDate] = useState("");
  const [slot, setSlot] = useState<Slot | null>(null);
  const [step, setStep] = useState(1);
  const [reason, setReason] = useState("");
  const [booking, setBooking] = useState<PaidBooking | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [ambiguous, setAmbiguous] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [storageWarning, setStorageWarning] = useState(false);
  const clinicQ = useQuery({
    queryKey: ["clinic", clinic],
    queryFn: () => clinicsApi.detail(clinic),
    enabled: !!clinic,
  });
  const initialDoctorQuery = useQuery({
    queryKey: ["initial-booking-doctor", clinic, doctorId],
    enabled: !!clinic && !!doctorId && !doctor,
    queryFn: async () => {
      let page = 1;
      for (;;) {
        const result = await clinicsApi.doctors(clinic, { page: page++ });
        const found = result.results.find((d) => d.doctor_id === doctorId);
        if (found || !result.next) return found ?? null;
      }
    },
  });
  const selectedDoctor = doctor || initialDoctorQuery.data;
  const available = useQuery({
    queryKey: ["slots", clinic, doctorId, date],
    queryFn: () => schedulesApi.slots(clinic, doctorId, date),
    enabled: !!clinic && !!doctorId && !!date && step === 2,
  });
  const allowed = !manual || canBookManual(user, clinic);
  async function book() {
    if (!slot || !user || busy || lock.current || ambiguous || !allowed) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const body = bookingPayload(clinic, doctorId, date, slot, reason);
      if (manual) {
        if (!patient) throw new Error("Select a patient.");
        const a = await appointmentsApi.createManual({
          ...body,
          patient: patient.id,
        });
        router.push(`/appointments/${a.id}`);
      } else {
        const b = await appointmentsApi.createPaid(body);
        try {
          rememberPayment(user.id, b);
        } catch {
          setStorageWarning(true);
        }
        setBooking(b);
      }
    } catch (e) {
      setError(e);
      if (e instanceof ApiError && e.status === 400) {
        setSlot(null);
        setStep(2);
        await available.refetch();
      } else if (e instanceof ApiError && e.status === 503) setAmbiguous(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (booking)
    return (
      <>
        {storageWarning && (
          <p className="alert">
            Your browser could not retain payment recovery information. Keep
            this page open until payment completes.
          </p>
        )}
        <Checkout booking={booking} />
      </>
    );
  return (
    <>
      <PageHeading
        eyebrow={manual ? "Clinic appointments" : "Make time for your health"}
        title={manual ? "Book for a patient" : "Book your appointment"}
        description="Choose your clinic, doctor, and an available time."
      />
      <div className="steps" aria-label="Booking progress">
        {["Clinic & doctor", "Available time", "Review & confirm"].map(
          (s, i) => (
            <span key={s} className={step === i + 1 ? "current" : ""}>
              {i + 1}. {s}
            </span>
          ),
        )}
      </div>
      <div className="booking-layout">
        <Card>
          <FormError error={error} />
          {step === 1 && (
            <div className="form-stack">
              <EntityPicker
                label="Clinic"
                queryKey={["booking-clinics", manual]}
                load={async (page) => {
                  const result = await clinicsApi.list({ page });
                  return {
                    ...result,
                    results: result.results.filter(
                      (c) =>
                        c.is_active && (!manual || canBookManual(user, c.id)),
                    ),
                  };
                }}
                value={clinic}
                onChange={(id) => {
                  setClinic(id);
                  setDoctor(null);
                  setDoctorId("");
                  setPatient(null);
                  setSlot(null);
                }}
                idOf={(c) => c.id}
                labelOf={(c) => `${c.name} · ${c.address}`}
              />
              {clinic && allowed && (
                <EntityPicker
                  key={clinic}
                  label="Doctor"
                  queryKey={["booking-doctors", clinic]}
                  load={(page) => clinicsApi.doctors(clinic, { page })}
                  value={doctorId}
                  onChange={(id, d) => {
                    setDoctorId(id);
                    setDoctor(d);
                    setSlot(null);
                  }}
                  idOf={(d) => d.doctor_id}
                  labelOf={(d) =>
                    `${d.full_name} · ${d.specialization || "Doctor"} · Fee ${d.consultation_fee}`
                  }
                />
              )}{" "}
              {manual && clinic && allowed && (
                <>
                  <EntityPicker
                    key={`patient-${clinic}`}
                    label="Patient"
                    queryKey={["booking-patients", clinic, user?.id]}
                    load={(page, search) =>
                      clinicsApi.patients(clinic, search, page)
                    }
                    value={patient?.id || ""}
                    onChange={(_, p) => setPatient(p)}
                    idOf={(p) => p.id}
                    labelOf={(p) =>
                      `${p.full_name} · ${p.email} · ${p.phone || ""}`
                    }
                    serverSearch
                    minimum={2}
                  />
                  {patient && (
                    <p className="alert">
                      Selected: {patient.full_name} · {patient.email}
                    </p>
                  )}
                </>
              )}
              {manual && !allowed && (
                <p className="alert error">
                  Choose a clinic where you are authorized to make manual
                  bookings.
                </p>
              )}
              <Button
                disabled={
                  !clinic || !doctorId || (manual && !patient) || !allowed
                }
                onClick={() => {
                  setStep(2);
                  if (!date)
                    setDate(clinicToday(clinicQ.data?.timezone || "UTC"));
                }}
              >
                Choose a time
              </Button>
            </div>
          )}
          {step === 2 && (
            <div className="form-stack">
              <h2>When would you like to visit?</h2>
              <label>
                Appointment date
                <input
                  type="date"
                  value={date}
                  min={clinicToday(clinicQ.data?.timezone || "UTC")}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setSlot(null);
                  }}
                />
              </label>
              <p className="muted">
                {clinicQ.data?.name} ·{" "}
                {available.data?.timezone || clinicQ.data?.timezone}
              </p>
              {available.isLoading ? (
                <Skeleton />
              ) : available.error ? (
                <ErrorState
                  error={available.error}
                  retry={() => void available.refetch()}
                />
              ) : available.data?.slots.length ? (
                <div className="slot-grid">
                  {available.data.slots.map((s) => (
                    <button
                      key={`${s.start_time}-${s.end_time}`}
                      className={`slot ${slot?.start_time === s.start_time ? "selected" : ""}`}
                      disabled={!s.is_available}
                      onClick={() => setSlot(s)}
                      aria-pressed={slot?.start_time === s.start_time}
                    >
                      {s.start_time} – {s.end_time}
                      {s.unavailable_reason && (
                        <small>
                          {s.unavailable_reason
                            .replaceAll("_", " ")
                            .toLowerCase()}
                        </small>
                      )}
                      {!s.is_available && !s.unavailable_reason && (
                        <small>Unavailable</small>
                      )}
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  title="No available schedule for this date"
                  description="Try another date or doctor."
                />
              )}
              <div className="button-row">
                <Button variant="secondary" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button disabled={!slot} onClick={() => setStep(3)}>
                  Review appointment
                </Button>
              </div>
            </div>
          )}
          {step === 3 && (
            <div className="form-stack">
              <h2>Review your appointment</h2>
              <label>
                Reason for visit (optional)
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={1000}
                />
              </label>
              <div className="alert">
                {manual
                  ? "This is a manual/offline appointment. It begins pending and does not create a Stripe payment."
                  : "Your consultation fee and currency are determined by the clinic. You will review the exact total before paying through Stripe."}
              </div>
              <p className="muted">
                Patient cancellations at least five hours before the appointment
                are refundable, including the exact boundary. Later patient
                cancellations are non-refundable. The backend makes the final
                decision.
              </p>
              {ambiguous && (
                <div className="alert error">
                  The response was interrupted. Check your appointments before
                  retrying to avoid a duplicate reservation.{" "}
                  <Link href="/appointments" className="text-link">
                    View appointments
                  </Link>
                </div>
              )}
              <div className="button-row">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setStep(2)}
                >
                  Back
                </Button>
                <Button
                  disabled={busy || ambiguous}
                  onClick={() => void book()}
                >
                  {busy
                    ? "Reserving…"
                    : manual
                      ? "Create manual appointment"
                      : "Continue to secure payment"}
                </Button>
              </div>
            </div>
          )}
        </Card>
        <Card className="booking-summary">
          <p className="eyebrow">Your visit</p>
          <h2>{clinicQ.data?.name || "Select a clinic"}</h2>
          <p>{selectedDoctor?.full_name || "Choose your doctor"}</p>
          {selectedDoctor?.specialization && (
            <p>{selectedDoctor.specialization}</p>
          )}
          {date && <p>{dateLabel(date)}</p>}
          {slot && (
            <p>
              <strong>
                {slot.start_time} – {slot.end_time}
              </strong>
              <br />
              <small>
                {available.data?.timezone || clinicQ.data?.timezone}
              </small>
            </p>
          )}
          {patient && <p>Patient: {patient.full_name}</p>}
          <hr
            style={{
              border: 0,
              borderTop: "1px solid var(--border)",
              margin: "24px 0",
            }}
          />
          <p className="muted">
            Availability is checked again when you submit. A displayed opening
            is not a reservation.
          </p>
          {clinicQ.error && (
            <ErrorState
              error={clinicQ.error}
              retry={() => void clinicQ.refetch()}
            />
          )}
        </Card>
      </div>
    </>
  );
}
