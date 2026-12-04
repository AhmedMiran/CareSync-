import type { Page as BrowserPage } from "@playwright/test";
import {
  ids,
  user,
  clinic,
  appointment,
  record,
  page,
  doctorUser,
} from "../fixtures";
import type { User, Role } from "@/types/api";
export async function mockApi(
  browser: BrowserPage,
  role: "PATIENT" | Role = "PATIENT",
) {
  const actor: User =
    role === "PATIENT"
      ? user
      : role === "DOCTOR"
        ? doctorUser()
        : {
            ...user,
            id: ids.other,
            memberships: [
              {
                id: 2,
                clinic_id: ids.clinic,
                clinic_name: clinic.name,
                role,
                is_active: true,
              },
            ],
          };
  let currentAppointment = { ...appointment };
  let paymentStatus = "PENDING";
  const calls: {
    path: string;
    method: string;
    body: Record<string, unknown>;
  }[] = [];
  await browser.context().addCookies([
    {
      name: "caresync_access",
      value: "test-cookie-no-real-token",
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await browser.route("**/api/session", async (route) => {
    const method = route.request().method();
    calls.push({
      path: "/session",
      method,
      body: route.request().postDataJSON() || {},
    });
    await route.fulfill({ json: { authenticated: method !== "DELETE" } });
  });
  await browser.route("**/api/backend/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.replace("/api/backend", "");
    const method = req.method();
    const body: Record<string, unknown> = req.postDataJSON() || {};
    calls.push({ path, method, body });
    let data: unknown;
    let status = 200;
    if (path === "/users/me/") data = actor;
    else if (path === "/clinics/") data = page([clinic]);
    else if (path === `/clinics/${ids.clinic}/`) data = clinic;
    else if (path.endsWith("/doctors/"))
      data = page([
        {
          doctor_id: ids.doctor,
          full_name: "Dr Sam Noor",
          specialization: "Family medicine",
          consultation_fee: "75.50",
        },
      ]);
    else if (path.endsWith("/patients/"))
      data = page([
        { id: ids.user, full_name: "Aisha Khan", email: user.email, phone: "" },
      ]);
    else if (path.endsWith("/staff-assignment-policy/"))
      data = {
        actor_scope: role,
        clinic_active: true,
        can_assign: true,
        allowed_roles:
          role === "CLINIC_ADMIN"
            ? ["CLINIC_ADMIN", "DOCTOR", "RECEPTIONIST"]
            : ["DOCTOR", "RECEPTIONIST"],
      };
    else if (path.endsWith("/staff-invitations/") && method === "POST") {
      status = 201;
      data = {
        id: ids.invitation,
        ...body,
        clinic: ids.clinic,
        is_pending: true,
        accepted_at: null,
        revoked_at: null,
        expires_at: "2030-01-01T00:00:00Z",
      };
    } else if (path.endsWith("/staff-invitations/")) data = page([]);
    else if (path === "/schedules/available-slots/")
      data = {
        clinic_id: ids.clinic,
        doctor_id: ids.doctor,
        date: url.searchParams.get("date"),
        timezone: clinic.timezone,
        total_slots: 2,
        slots: [
          {
            start_time: "09:00",
            end_time: "09:30",
            is_available: true,
            unavailable_reason: null,
          },
          {
            start_time: "09:30",
            end_time: "10:00",
            is_available: false,
            unavailable_reason: "BOOKED",
          },
        ],
      };
    else if (path === "/schedules/" && method === "POST") {
      status = 201;
      data = { id: 1, ...body };
    } else if (path === "/schedules/") data = page([]);
    else if (path === "/appointments/create-payment/") {
      status = 201;
      data = {
        appointment_id: ids.appointment,
        payment_id: ids.payment,
        client_secret: "pi_test_secret_fixture_only",
        publishable_key: "pk_test_fixture_only",
        amount: "75.50",
        currency: "usd",
        status: "PENDING",
      };
      currentAppointment = { ...appointment, status: "PENDING_PAYMENT" };
    } else if (path === `/appointments/${ids.appointment}/cancel/`) {
      currentAppointment = {
        ...currentAppointment,
        status: "CANCELLED",
        cancellation: {
          cancelled_at: "2030-01-01T00:00:00Z",
          cancelled_by: actor.id,
          actor_role: role,
          reason: String(body.reason),
          refundable: true,
        },
      };
      data = currentAppointment;
    } else if (path === "/appointments/") data = page([currentAppointment]);
    else if (path === `/appointments/${ids.appointment}/`)
      data = currentAppointment;
    else if (path === `/payments/${ids.payment}/`)
      data = {
        id: ids.payment,
        appointment_id: ids.appointment,
        amount: "75.50",
        currency: "usd",
        status: paymentStatus,
        refund: null,
      };
    else if (path === "/medical/records/" && method === "POST") {
      status = 201;
      data = { ...record, ...body };
    } else if (path === "/medical/records/") data = page([record]);
    else if (path === `/medical/records/${ids.record}/`) data = record;
    else if (path === "/medical/prescriptions/" && method === "POST") {
      status = 201;
      data = {
        id: ids.prescription,
        ...body,
        clinic: ids.clinic,
        doctor: ids.doctor,
        doctor_name: "Dr Sam Noor",
        patient: ids.user,
        patient_name: "Aisha Khan",
        created_at: "2030-01-01T00:00:00Z",
      };
    } else if (path === `/medical/prescriptions/${ids.prescription}/`)
      data = {
        id: ids.prescription,
        medical_record: ids.record,
        clinic: ids.clinic,
        doctor: ids.doctor,
        doctor_name: "Dr Sam Noor",
        patient: ids.user,
        patient_name: "Aisha Khan",
        general_instructions: "Take as prescribed",
        items: [
          {
            medication_name: "Test medication",
            dosage: "1 tablet",
            frequency: "Daily",
            duration: "7 days",
            instructions: "",
          },
        ],
        created_at: "2030-01-01T00:00:00Z",
      };
    else if (path.startsWith("/auth/users/")) {
      data = {};
    } else {
      status = 404;
      data = { detail: "No test fixture for this request." };
    }
    await route.fulfill({ status, json: data });
  });
  return {
    calls,
    actor,
    markPaid: () => {
      paymentStatus = "PAID";
      currentAppointment = { ...currentAppointment, status: "CONFIRMED" };
    },
  };
}
export async function mockStripe(browser: BrowserPage) {
  await browser.addInitScript(() => {
    Object.assign(window, {
      Stripe: () => ({
        _registerWrapper() {},
        registerAppInfo() {},
        createToken: async () => ({}),
        createPaymentMethod: async () => ({}),
        confirmCardPayment: async () => ({}),
        confirmPayment: async () => ({
          paymentIntent: { status: "succeeded" },
        }),
        elements: () => ({
          on() {},
          off() {},
          update() {},
          create: () => ({
            mount(node: string | HTMLElement) {
              const root =
                typeof node === "string" ? document.querySelector(node) : node;
              if (root) root.textContent = "Stripe test payment element";
            },
            on() {},
            off() {},
            destroy() {},
            unmount() {},
            update() {},
          }),
        }),
      }),
    });
  });
}
