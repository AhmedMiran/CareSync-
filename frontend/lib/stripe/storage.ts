import type { PaidBooking } from "@/types/api";
interface StoredPayments {
  user: string;
  links: Record<string, string>;
}
export function rememberPayment(
  user: string,
  booking: Pick<PaidBooking, "appointment_id" | "payment_id">,
) {
  const data = readPayments(user);
  data.links[booking.appointment_id] = booking.payment_id;
  sessionStorage.setItem("caresync-payments", JSON.stringify(data));
}
export function readPayments(user: string): StoredPayments {
  try {
    const value: unknown = JSON.parse(
      sessionStorage.getItem("caresync-payments") || "null",
    );
    if (
      value &&
      typeof value === "object" &&
      "user" in value &&
      value.user === user &&
      "links" in value &&
      value.links &&
      typeof value.links === "object"
    )
      return {
        user,
        links: Object.fromEntries(
          Object.entries(value.links).filter(
            (pair): pair is [string, string] => typeof pair[1] === "string",
          ),
        ),
      };
  } catch {
    /* An unavailable/corrupt store cannot be used for payment recovery. */
  }
  return { user, links: {} };
}
