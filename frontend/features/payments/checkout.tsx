"use client";
import { useMemo, useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Elements,
  PaymentElement,
  useStripe,
  useElements,
} from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { paymentsApi, appointmentsApi } from "@/lib/api";
import {
  Button,
  Card,
  StatusBadge,
  ErrorState,
  Skeleton,
  FormError,
  PageHeading,
} from "@/components/ui";
import { money } from "@/lib/dates";
import type { PaidBooking, PaymentStatus } from "@/types/api";
export const paymentMessages: Record<PaymentStatus, string> = {
  PENDING:
    "Payment is awaiting confirmation. Your appointment is not confirmed yet.",
  PAID: "Payment received. Check your appointment below for its current status.",
  FAILED:
    "Payment failed. Your appointment may no longer be held. Review it before booking again.",
  CANCELLED:
    "This payment was cancelled. Check the appointment before starting another booking.",
  REFUND_PENDING: "Your refund is being processed.",
  REFUND_FAILED: "The refund needs attention. Please contact your clinic.",
  REFUNDED: "Your refund has been confirmed by the service.",
};
export function PaymentState({ status }: { status: PaymentStatus }) {
  return (
    <div aria-live="polite">
      <StatusBadge status={status} />
      <p style={{ marginTop: 17 }}>{paymentMessages[status]}</p>
    </div>
  );
}
function PaymentForm({
  booking,
  onSubmitted,
}: {
  booking: PaidBooking;
  onSubmitted: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState<unknown>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/payments/${booking.payment_id}`,
        },
        redirect: "if_required",
      });
      if (result.error) {
        setError(
          new Error(result.error.message || "Payment could not be completed."),
        );
      } else onSubmitted();
    } catch {
      setError(
        new Error(
          "Unable to complete payment. Check payment status before retrying.",
        ),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="form-stack">
      <PaymentElement />
      <FormError error={error} />
      <Button type="submit" disabled={!stripe || !elements || busy}>
        {busy
          ? "Processing…"
          : `Pay ${money(booking.amount, booking.currency)}`}
      </Button>
      <p className="security-note">
        Card details go directly to Stripe. Your appointment is confirmed only
        after the backend receives payment confirmation.
      </p>
    </form>
  );
}
export function Checkout({ booking }: { booking: PaidBooking }) {
  const stripe = useMemo(
    () => loadStripe(booking.publishable_key),
    [booking.publishable_key],
  );
  const [submitted, setSubmitted] = useState(false);
  if (submitted) return <PaymentDetail id={booking.payment_id} />;
  return (
    <Card>
      <h2>Complete your booking</h2>
      <p className="muted">
        Consultation · {money(booking.amount, booking.currency)}
      </p>
      <Elements
        stripe={stripe}
        options={{
          clientSecret: booking.client_secret,
          appearance: {
            theme: "stripe",
            variables: {
              colorPrimary: "#087b74",
              colorText: "#112f3a",
              borderRadius: "8px",
            },
          },
        }}
      >
        <PaymentForm booking={booking} onSubmitted={() => setSubmitted(true)} />
      </Elements>
      <Link href={`/payments/${booking.payment_id}`} className="text-link">
        Check payment status →
      </Link>
    </Card>
  );
}
export function PaymentDetail({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.search)
      window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const payment = useQuery({
    queryKey: ["payment", id],
    queryFn: () => paymentsApi.detail(id),
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      return !q.state.error &&
        (!status || status === "PENDING" || status === "REFUND_PENDING")
        ? 4000
        : false;
    },
    refetchIntervalInBackground: false,
  });
  const a = useQuery({
    queryKey: [
      "appointment",
      payment.data?.appointment_id,
      payment.data?.status,
    ],
    queryFn: () => appointmentsApi.detail(payment.data!.appointment_id),
    enabled: !!payment.data,
    refetchInterval: (q) =>
      q.state.data?.status === "PENDING_PAYMENT" && !q.state.error
        ? 5000
        : false,
  });
  return (
    <>
      <PageHeading
        eyebrow="Payments"
        title="Your payment status"
        description="Updates come directly from the clinic platform."
      />
      {payment.isPending ? (
        <Skeleton />
      ) : payment.error ? (
        <ErrorState
          error={payment.error}
          retry={() => void payment.refetch()}
        />
      ) : (
        <Card>
          <h2>{money(payment.data.amount, payment.data.currency)}</h2>
          <PaymentState status={payment.data.status} />
          {a.data && (
            <p>
              Appointment: <StatusBadge status={a.data.status} />
            </p>
          )}
          {a.error && (
            <ErrorState error={a.error} retry={() => void a.refetch()} />
          )}
          <Link
            href={`/appointments/${payment.data.appointment_id}`}
            className="button secondary"
          >
            Open appointment
          </Link>
          {payment.data.refund && (
            <p style={{ marginTop: 20 }}>
              Refund:{" "}
              {money(payment.data.refund.amount, payment.data.refund.currency)}{" "}
              · {payment.data.refund.status.toLowerCase()}
            </p>
          )}
        </Card>
      )}
    </>
  );
}
