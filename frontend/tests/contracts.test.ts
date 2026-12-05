import { describe, it, expect } from "vitest";
import {
  canBookManual,
  canManageClinic,
  canManageEmailConfig,
  canEditClinical,
  canReadClinical,
  statusActions,
  canCancel,
  navigation,
  rolesFor,
} from "@/lib/permissions";
import { errorFields, retrySeconds } from "@/lib/errors";
import { allowedProxyPath } from "@/lib/auth/proxy-policy";
import { routes, queryString } from "@/lib/api/routes";
import { bookingPayload } from "@/features/appointments/booking";
import { user, ids, appointment, record, doctorUser } from "./fixtures";
describe("clinic and medical boundaries", () => {
  it("does not allow cross-clinic reception booking", () => {
    const receptionist = {
      ...user,
      memberships: [
        {
          id: 1,
          clinic_id: ids.clinic,
          clinic_name: "A",
          role: "RECEPTIONIST" as const,
          is_active: true,
        },
      ],
    };
    expect(canBookManual(receptionist, ids.clinic)).toBe(true);
    expect(canBookManual(receptionist, ids.other)).toBe(false);
    expect(canManageClinic(receptionist, ids.clinic)).toBe(false);
    expect(
      statusActions(receptionist, { ...appointment, status: "PENDING" }),
    ).toEqual(["CONFIRMED"]);
    expect(statusActions(receptionist, appointment)).toEqual([]);
  });
  it("does not give platform admins clinical access", () => {
    const admin = { ...user, id: ids.other, is_platform_admin: true };
    expect(canReadClinical(admin, record)).toBe(false);
    expect(canEditClinical(admin, record)).toBe(false);
    expect(navigation("PLATFORM_ADMIN").flat()).not.toContain(
      "/medical-records",
    );
  });
  it("keeps patient read access but requires an active author for edits", () => {
    expect(canReadClinical(user, record)).toBe(true);
    expect(canEditClinical(user, record)).toBe(false);
    expect(canEditClinical(doctorUser(), record)).toBe(true);
    expect(canEditClinical({ ...doctorUser(), memberships: [] }, record)).toBe(
      false,
    );
  });
  it("uses dedicated cancellation and terminal-state restrictions", () => {
    expect(statusActions(doctorUser(), appointment)).toEqual([
      "COMPLETED",
      "NO_SHOW",
    ]);
    expect(canCancel(user, appointment)).toBe(true);
    expect(canCancel(user, { ...appointment, status: "COMPLETED" })).toBe(
      false,
    );
  });
  it("switches role availability with the selected clinic", () => {
    expect(rolesFor(doctorUser(), ids.clinic)).toContain("DOCTOR");
    expect(rolesFor(doctorUser(), ids.other)).toEqual(["PATIENT"]);
    expect(navigation("PATIENT").flat()).not.toContain("/schedules");
  });
  it("only allows email configuration in an admin workspace", () => {
    const clinicAdmin = {
      ...user,
      memberships: [
        {
          id: 1,
          clinic_id: ids.clinic,
          clinic_name: "A",
          role: "CLINIC_ADMIN" as const,
          is_active: true,
        },
      ],
    };
    expect(
      canManageEmailConfig(clinicAdmin, ids.clinic, "CLINIC_ADMIN"),
    ).toBe(true);
    expect(canManageEmailConfig(clinicAdmin, ids.clinic, "PATIENT")).toBe(
      false,
    );

    const platformAdmin = { ...user, is_platform_admin: true };
    expect(
      canManageEmailConfig(platformAdmin, ids.clinic, "PLATFORM_ADMIN"),
    ).toBe(true);
    expect(
      canManageEmailConfig(platformAdmin, ids.clinic, "PATIENT"),
    ).toBe(false);
  });
});
describe("API contracts", () => {
  it("paid booking omits patient, amount, and status and retains exact slot times", () => {
    const body = bookingPayload(
      ids.clinic,
      ids.doctor,
      "2030-10-07",
      {
        start_time: "09:00",
        end_time: "09:30",
        is_available: true,
        unavailable_reason: null,
      },
      "Visit",
    );
    expect(body).toEqual({
      clinic: ids.clinic,
      doctor: ids.doctor,
      appointment_date: "2030-10-07",
      start_time: "09:00",
      end_time: "09:30",
      reason: "Visit",
    });
  });
  it("constructs UUID and integer routes without API prefixes", () => {
    expect(routes.doctorLeaves(ids.clinic)).toBe(
      `/clinics/${ids.clinic}/doctor-leaves/`,
    );
    expect(routes.doctorLeave(ids.clinic, ids.other)).toBe(
      `/clinics/${ids.clinic}/doctor-leaves/${ids.other}/`,
    );
    expect(allowedProxyPath(routes.doctorLeaves(ids.clinic), "GET")).toBe(true);
    expect(allowedProxyPath(routes.doctorLeaves(ids.clinic), "POST")).toBe(
      true,
    );
    expect(
      allowedProxyPath(routes.doctorLeave(ids.clinic, ids.other), "GET"),
    ).toBe(true);
    expect(
      allowedProxyPath(routes.doctorLeave(ids.clinic, ids.other), "PATCH"),
    ).toBe(true);
    expect(
      allowedProxyPath(routes.doctorLeave(ids.clinic, ids.other), "PUT"),
    ).toBe(true);
    expect(
      allowedProxyPath(routes.doctorLeave(ids.clinic, ids.other), "DELETE"),
    ).toBe(false);
    expect(allowedProxyPath("/schedules/doctor-exceptions/", "GET")).toBe(
      false,
    );
    expect(routes.clinicClosures(ids.clinic)).toBe(
      `/clinics/${ids.clinic}/closures/`,
    );
    expect(routes.clinicClosure(ids.clinic, ids.other)).toBe(
      `/clinics/${ids.clinic}/closures/${ids.other}/`,
    );
    expect(allowedProxyPath(routes.clinicClosures(ids.clinic), "GET")).toBe(
      true,
    );
    expect(allowedProxyPath(routes.clinicClosures(ids.clinic), "POST")).toBe(
      true,
    );
    expect(
      allowedProxyPath(routes.clinicClosure(ids.clinic, ids.other), "GET"),
    ).toBe(true);
    expect(
      allowedProxyPath(routes.clinicClosure(ids.clinic, ids.other), "DELETE"),
    ).toBe(true);
    expect(
      allowedProxyPath(routes.clinicClosure(ids.clinic, ids.other), "PATCH"),
    ).toBe(false);
    expect(allowedProxyPath("/schedules/closures/", "GET")).toBe(false);
    expect(allowedProxyPath(routes.policy(ids.clinic), "GET")).toBe(true);
    expect(allowedProxyPath(routes.invitations(ids.clinic), "GET")).toBe(true);
    expect(allowedProxyPath(routes.invitations(ids.clinic), "POST")).toBe(true);
    expect(
      allowedProxyPath(routes.invitation(ids.clinic, ids.invitation), "GET"),
    ).toBe(true);
    expect(
      allowedProxyPath(
        routes.revokeInvitation(ids.clinic, ids.invitation),
        "POST",
      ),
    ).toBe(true);
    expect(allowedProxyPath(routes.acceptInvitation, "POST")).toBe(true);
    expect(routes.clinicRequests).toBe("/onboarding/clinic-requests/");
    expect(allowedProxyPath(routes.clinicRequests, "POST")).toBe(true);
    expect(allowedProxyPath(routes.clinicRequests, "GET")).toBe(false);
    expect(routes.verifyClinicRequest).toBe(
      "/onboarding/clinic-requests/verify/",
    );
    expect(allowedProxyPath(routes.verifyClinicRequest, "POST")).toBe(true);
    expect(allowedProxyPath(routes.verifyClinicRequest, "GET")).toBe(false);
    expect(routes.adminClinicRequests).toBe(
      "/onboarding/admin/clinic-requests/",
    );
    expect(
      allowedProxyPath(routes.approveClinicRequest("request-42"), "POST"),
    ).toBe(true);
    expect(
      allowedProxyPath(routes.rejectClinicRequest("request-42"), "POST"),
    ).toBe(true);
    expect(allowedProxyPath(routes.acceptClinicAdminInvitation, "POST")).toBe(
      true,
    );
    expect(allowedProxyPath(routes.adminClinicRequests, "GET")).toBe(true);
    expect(allowedProxyPath(routes.adminClinicRequests, "POST")).toBe(false);
    expect(
      allowedProxyPath("/onboarding/admin/clinic-requests/../approve/", "POST"),
    ).toBe(false);
    expect(routes.membership(ids.clinic, 12)).toBe(
      `/clinics/${ids.clinic}/memberships/12/`,
    );
    expect(routes.payment(ids.payment)).toBe(`/payments/${ids.payment}/`);
    expect(queryString({ search: "A & B", page: 2, status: "" })).toBe(
      "?search=A+%26+B&page=2",
    );
  });
  it("maps DRF fields, business errors, and nested medication errors", () => {
    expect(
      errorFields({
        email: ["Invalid"],
        slot_error: ["Booked"],
        items: [{ dosage: ["Required"] }],
        non_field_errors: ["Try again"],
      }),
    ).toEqual({
      email: "Invalid",
      slot_error: "Booked",
      "items.0.dosage": "Required",
      non_field_errors: "Try again",
    });
    expect(retrySeconds("30")).toBe(30);
  });
  it("rejects proxy traversal, webhook calls, invented lists, and deletes", () => {
    expect(allowedProxyPath(`/payments/${ids.payment}/`, "GET")).toBe(true);
    for (const p of [
      "/payments/",
      "/payments/stripe/webhook/",
      "/auth/jwt/create/",
      "/users/../admin/",
    ])
      expect(allowedProxyPath(p, "POST")).toBe(false);
    expect(allowedProxyPath(`/clinics/${ids.clinic}/`, "DELETE")).toBe(false);
  });
});
