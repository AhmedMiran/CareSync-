import { afterEach, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/provider";
import {
  SchedulingForm,
  DoctorLeaveForm,
  DoctorLeaveStatusAction,
  ClinicClosureForm,
} from "@/features/scheduling/pages";
import { StaffDetail, StaffForm } from "@/features/clinics/staff";
import { ClinicRegistration } from "@/features/clinics/registration";
import { ClinicRequestVerification } from "@/features/clinics/verification";
import { RecordForm } from "@/features/medical/pages";
import { clinic, doctorUser, ids, appointment, page } from "./fixtures";
import type { User } from "@/types/api";
import { ApiError } from "@/lib/errors";
import {
  schedulesApi,
  membershipsApi,
  invitationsApi,
  medicalRecordsApi,
  clinicRequestsApi,
  clinicClosuresApi,
  doctorLeavesApi,
} from "@/lib/api";
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/auth/provider", () => ({
  useAuth: vi.fn(() => ({ user: doctorUser(), clinicId: ids.clinic })),
}));
vi.mock("@/lib/api", () => ({
  clinicsApi: {
    detail: async () => clinic,
    policy: async () => ({
      can_assign: true,
      allowed_roles: ["DOCTOR", "RECEPTIONIST", "CLINIC_ADMIN"],
    }),
  },
  clinicRequestsApi: {
    create: vi.fn(async () => ({
      id: "request-1",
      status: "PENDING_VERIFICATION",
      created_at: "2030-10-07T09:00:00Z",
    })),
    verifyEmail: vi.fn(async () => undefined),
  },
  membershipsApi: {
    list: vi.fn(async () => page([])),
    detail: vi.fn(async () => ({
      id: 1,
      user: {
        id: ids.doctor,
        email: "sam@example.test",
        first_name: "Sam",
        last_name: "Noor",
      },
      clinic: { id: ids.clinic, Clinic_name: clinic.name, role: "DOCTOR" },
      role: "DOCTOR",
      is_active: true,
      consultation_fee: "50.00",
      deactivated_at: null,
    })),
    lifecycle: vi.fn(async () => ({
      id: 1,
      user: {
        id: ids.doctor,
        email: "sam@example.test",
        first_name: "Sam",
        last_name: "Noor",
      },
      clinic: { id: ids.clinic, Clinic_name: clinic.name, role: "DOCTOR" },
      role: "DOCTOR",
      is_active: false,
      consultation_fee: "50.00",
      deactivated_at: null,
      cancelled_appointments: 1,
      patient_notifications_failed: 0,
    })),
  },
  schedulesApi: {
    create: vi.fn(async () => ({ id: 1 })),
  },
  doctorLeavesApi: {
    create: vi.fn(async () => ({ id: ids.other })),
    update: vi.fn(async () => ({ id: ids.other })),
  },
  clinicClosuresApi: {
    create: vi.fn(async () => ({ id: ids.other })),
  },
  invitationsApi: { create: vi.fn(async () => ({ id: ids.invitation })) },
  appointmentsApi: {
    detail: async () => appointment,
    list: async () => page([appointment]),
  },
  medicalRecordsApi: { create: vi.fn(async () => ({ id: ids.record })) },
}));
function authValue(user: User): ReturnType<typeof useAuth> {
  return {
    user,
    clinicId: ids.clinic,
    loading: false,
    error: null,
    setClinicId: () => {},
    role: user.is_platform_admin
      ? "PLATFORM_ADMIN"
      : user.memberships.some(
            (membership) => membership.role === "CLINIC_ADMIN",
          )
        ? "CLINIC_ADMIN"
        : "DOCTOR",
    setRole: () => {},
    reload: async () => undefined,
    logout: async () => {},
  };
}
afterEach(() => {
  vi.mocked(useAuth).mockReturnValue(authValue(doctorUser()));
});
function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {children}
    </QueryClientProvider>
  );
}
it("only verifies a clinic email after the user clicks the button", async () => {
  render(<ClinicRequestVerification token="email-token" />);
  expect(clinicRequestsApi.verifyEmail).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Verify email" }));

  await waitFor(() =>
    expect(clinicRequestsApi.verifyEmail).toHaveBeenCalledWith("email-token"),
  );
  expect(
    await screen.findByRole("heading", {
      name: "Your clinic request is under review.",
    }),
  ).toBeInTheDocument();
});
it("disables verification without a token and explains a rejected link", async () => {
  const { rerender } = render(<ClinicRequestVerification token="" />);
  expect(screen.getByRole("button", { name: "Verify email" })).toBeDisabled();
  expect(clinicRequestsApi.verifyEmail).not.toHaveBeenCalled();

  vi.mocked(clinicRequestsApi.verifyEmail).mockRejectedValueOnce(
    new ApiError(400, { detail: "Invalid token." }),
  );
  rerender(<ClinicRequestVerification token="expired-token" />);
  await userEvent.click(screen.getByRole("button", { name: "Verify email" }));
  expect(
    await screen.findByText(/invalid, expired, or has already been used/i),
  ).toBeInTheDocument();
});
it("submits a clinic application without empty optionals or backend status", async () => {
  render(<ClinicRegistration />);
  await userEvent.type(
    await screen.findByLabelText(/Clinic name/),
    "Northside Clinic",
  );
  await userEvent.type(
    screen.getByLabelText(/Clinic email/),
    "contact@example.com",
  );
  await userEvent.type(screen.getByLabelText(/Clinic phone/), "+1-555-0100");
  await userEvent.type(
    screen.getByLabelText(/Clinic address/),
    "10 Main Street",
  );
  const timezone = screen.getByLabelText(/Clinic timezone/);
  expect(timezone).toHaveValue(
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  );
  expect(
    screen.getByRole("option", { name: "Asia/Karachi" }),
  ).toBeInTheDocument();
  await userEvent.selectOptions(timezone, "Asia/Karachi");
  await userEvent.type(screen.getByLabelText(/Your name/), "Alex Smith");
  await userEvent.type(screen.getByLabelText(/Your email/), "alex@example.com");
  await userEvent.click(
    screen.getByRole("button", { name: "Send clinic application" }),
  );

  await waitFor(() =>
    expect(clinicRequestsApi.create).toHaveBeenCalledWith({
      clinic_name: "Northside Clinic",
      clinic_email: "contact@example.com",
      clinic_phone: "+1-555-0100",
      clinic_address: "10 Main Street",
      timezone: "Asia/Karachi",
      contact_name: "Alex Smith",
      contact_email: "alex@example.com",
    }),
  );
  expect(clinicRequestsApi.create).not.toHaveBeenCalledWith(
    expect.objectContaining({ status: expect.anything() }),
  );
  expect(
    await screen.findByRole("heading", { name: "Check your email." }),
  ).toBeInTheDocument();
});
it("schedule form preserves weekday zero and omits doctor for own schedules", async () => {
  render(<SchedulingForm clinic={ids.clinic} onSaved={() => {}} />, {
    wrapper,
  });
  await userEvent.selectOptions(screen.getByLabelText("Weekday *"), "0");
  await userEvent.type(screen.getByLabelText("Start time *"), "09:00");
  await userEvent.type(screen.getByLabelText("End time *"), "12:00");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(schedulesApi.create).toHaveBeenCalledWith({
      clinic: ids.clinic,
      day_of_week: 0,
      start_time: "09:00:00",
      end_time: "12:00:00",
      slot_duration_mins: 30,
      is_active: true,
    }),
  );
});
it("full-day doctor leave sends a date range and omits the doctor for self-service", async () => {
  render(<DoctorLeaveForm clinic={ids.clinic} onSaved={() => {}} />, {
    wrapper,
  });
  await userEvent.type(screen.getByLabelText("Start date *"), "2030-10-07");
  await userEvent.type(screen.getByLabelText("End date *"), "2030-10-09");
  await userEvent.type(screen.getByLabelText("Reason"), "Leave");
  await userEvent.click(screen.getByRole("button", { name: "Save leave" }));
  await waitFor(() =>
    expect(doctorLeavesApi.create).toHaveBeenCalledWith(ids.clinic, {
      start_date: "2030-10-07",
      end_date: "2030-10-09",
      is_full_day: true,
      start_time: null,
      end_time: null,
      reason: "Leave",
    }),
  );
});
it("partial-day doctor leave sends one date and times with seconds", async () => {
  render(<DoctorLeaveForm clinic={ids.clinic} onSaved={() => {}} />, {
    wrapper,
  });
  await userEvent.click(screen.getByLabelText("Full-day leave"));
  await userEvent.type(screen.getByLabelText("Start date *"), "2030-10-07");
  await userEvent.type(screen.getByLabelText("Start time *"), "13:00");
  await userEvent.type(screen.getByLabelText("End time *"), "17:00");
  await userEvent.click(screen.getByRole("button", { name: "Save leave" }));
  await waitFor(() =>
    expect(doctorLeavesApi.create).toHaveBeenCalledWith(ids.clinic, {
      start_date: "2030-10-07",
      end_date: "2030-10-07",
      is_full_day: false,
      start_time: "13:00:00",
      end_time: "17:00:00",
      reason: "",
    }),
  );
});
it.each(["clinic admin", "platform admin"])(
  "%s selects an active clinic doctor for leave",
  async (role) => {
    const actor =
      role === "platform admin"
        ? { ...doctorUser(), is_platform_admin: true }
        : {
            ...doctorUser(),
            memberships: [
              {
                id: 2,
                clinic_id: ids.clinic,
                clinic_name: clinic.name,
                role: "CLINIC_ADMIN" as const,
                is_active: true,
              },
            ],
          };
    vi.mocked(useAuth).mockReturnValue(authValue(actor));
    vi.mocked(membershipsApi.list).mockResolvedValueOnce(
      page([
        {
          id: 2,
          user: {
            id: ids.other,
            email: "doctor@example.test",
            first_name: "Alex",
            last_name: "Smith",
          },
          clinic: {
            id: ids.clinic,
            Clinic_name: "Harbor Clinic",
            role: "DOCTOR",
          },
          role: "DOCTOR",
          is_active: true,
          consultation_fee: "0.00",
          deactivated_at: null,
        },
      ]),
    );
    render(<DoctorLeaveForm clinic={ids.clinic} onSaved={() => {}} />, {
      wrapper,
    });
    await userEvent.selectOptions(
      await screen.findByRole("combobox", { name: "Choose doctor" }),
      ids.other,
    );
    await userEvent.type(screen.getByLabelText("Start date *"), "2030-10-07");
    await userEvent.type(screen.getByLabelText("End date *"), "2030-10-07");
    await userEvent.click(screen.getByRole("button", { name: "Save leave" }));
    await waitFor(() =>
      expect(doctorLeavesApi.create).toHaveBeenCalledWith(
        ids.clinic,
        expect.objectContaining({ doctor: ids.other }),
      ),
    );
  },
);
it("deactivates leave with a status-only PATCH after confirmation", async () => {
  const existing = {
    id: ids.other,
    clinic: ids.clinic,
    doctor: ids.doctor,
    doctor_name: "Sam Khan",
    start_date: "2030-10-07",
    end_date: "2030-10-08",
    is_full_day: true,
    start_time: null,
    end_time: null,
    reason: "Leave",
    is_active: true,
    created_by: ids.doctor,
    created_at: "2030-01-01T00:00:00Z",
    updated_at: "2030-01-01T00:00:00Z",
  };
  render(
    <DoctorLeaveStatusAction
      clinic={ids.clinic}
      leave={existing}
      onUpdated={async () => undefined}
    />,
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Deactivate leave" }),
  );
  await userEvent.click(
    await screen.findByRole("button", { name: "Confirm deactivation" }),
  );
  await waitFor(() =>
    expect(doctorLeavesApi.update).toHaveBeenCalledWith(ids.clinic, ids.other, {
      is_active: false,
    }),
  );
});
it("clinic closure form sends a scoped full-day payload with null times", async () => {
  render(<ClinicClosureForm onSaved={() => {}} />, { wrapper });
  await userEvent.type(screen.getByLabelText("Date *"), "2030-10-07");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() =>
    expect(clinicClosuresApi.create).toHaveBeenCalledWith(ids.clinic, {
      closure_date: "2030-10-07",
      is_full_day: true,
      start_time: null,
      end_time: null,
      reason: "",
    }),
  );
});
it("clinic closure form sends partial-day times and no clinic in the body", async () => {
  render(<ClinicClosureForm onSaved={() => {}} />, { wrapper });
  await userEvent.click(screen.getByLabelText("Full-day closure"));
  await userEvent.type(screen.getByLabelText("Date *"), "2030-10-07");
  await userEvent.type(screen.getByLabelText("Start time *"), "13:00");
  await userEvent.type(screen.getByLabelText("End time *"), "15:00");
  await userEvent.type(screen.getByLabelText("Reason"), "Staff meeting");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() =>
    expect(clinicClosuresApi.create).toHaveBeenCalledWith(ids.clinic, {
      closure_date: "2030-10-07",
      is_full_day: false,
      start_time: "13:00:00",
      end_time: "15:00:00",
      reason: "Staff meeting",
    }),
  );
});
it("staff form uses policy roles and normalizes non-doctor fee to zero", async () => {
  render(<StaffForm clinic={ids.clinic} onSaved={() => {}} />, { wrapper });
  await userEvent.type(
    await screen.findByLabelText("Staff email *"),
    "staff@example.test",
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Role *"),
    "RECEPTIONIST",
  );
  expect(
    screen.queryByRole("option", { name: "CLINIC ADMIN" }),
  ).toBeInTheDocument();
  await userEvent.click(
    screen.getByRole("button", { name: "Send invitation" }),
  );
  await waitFor(() =>
    expect(invitationsApi.create).toHaveBeenCalledWith(ids.clinic, {
      email: "staff@example.test",
      role: "RECEPTIONIST",
      consultation_fee: "0.00",
    }),
  );
});
it("allows clinic admins to invite another clinic admin by email", async () => {
  vi.mocked(invitationsApi.create).mockClear();
  render(<StaffForm clinic={ids.clinic} onSaved={() => {}} />, { wrapper });
  await userEvent.type(
    await screen.findByLabelText("Staff email *"),
    "admin@example.test",
  );
  await userEvent.selectOptions(
    screen.getByLabelText("Role *"),
    "CLINIC_ADMIN",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Send invitation" }),
  );

  await waitFor(() =>
    expect(invitationsApi.create).toHaveBeenCalledWith(ids.clinic, {
      email: "admin@example.test",
      role: "CLINIC_ADMIN",
      consultation_fee: "0.00",
    }),
  );
});
it("requires a second confirmation before deactivating a doctor with appointments", async () => {
  const member = await membershipsApi.detail(ids.clinic, 1);
  const lifecycleResult = {
    ...member,
    cancelled_appointments: 2,
    patient_notifications_failed: 0,
  };
  vi.mocked(useAuth).mockReturnValue(
    authValue({
      ...doctorUser(),
      memberships: [
        {
          id: 1,
          clinic_id: ids.clinic,
          clinic_name: clinic.name,
          role: "CLINIC_ADMIN",
          is_active: true,
        },
      ],
    }),
  );
  vi.mocked(membershipsApi.lifecycle)
    .mockReset()
    .mockRejectedValueOnce(
      new ApiError(409, {
        code: "future_appointments",
        count: 2,
        detail: "Confirm again to deactivate.",
      }),
    )
    .mockResolvedValueOnce(lifecycleResult);

  render(<StaffDetail clinic={ids.clinic} id="1" />, { wrapper });
  await userEvent.click(
    await screen.findByRole("button", { name: "Deactivate membership" }),
  );
  const dialog = screen.getByRole("dialog");
  await userEvent.click(
    within(dialog).getByRole("button", { name: "Deactivate membership" }),
  );
  expect(
    await within(dialog).findByText(/2 upcoming appointment\(s\)/),
  ).toBeInTheDocument();
  expect(
    within(dialog).getByText(/will cancel them and email the patients/i),
  ).toBeInTheDocument();
  expect(within(dialog).getByText(/will not be refunded/i)).toBeInTheDocument();
  expect(membershipsApi.lifecycle).toHaveBeenLastCalledWith(
    ids.clinic,
    1,
    "deactivate",
    false,
  );

  await userEvent.click(
    within(dialog).getByRole("button", {
      name: "Cancel appointments and deactivate",
    }),
  );
  await waitFor(() =>
    expect(membershipsApi.lifecycle).toHaveBeenLastCalledWith(
      ids.clinic,
      1,
      "deactivate",
      true,
    ),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "2 upcoming appointment(s) were cancelled",
  );
});
it("record form derives relationships by submitting only appointment plus clinical content", async () => {
  render(<RecordForm initialAppointment={ids.appointment} />, { wrapper });
  await screen.findByText(/Patient: Aisha Khan/);
  await userEvent.type(screen.getByLabelText("Diagnosis *"), "Review");
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(medicalRecordsApi.create).toHaveBeenCalled());
  const body = vi.mocked(medicalRecordsApi.create).mock.calls[0]?.[0];
  expect(body).toMatchObject({
    appointment: ids.appointment,
    diagnosis: "Review",
  });
  expect(body).not.toHaveProperty("clinic");
  expect(body).not.toHaveProperty("patient");
  expect(body).not.toHaveProperty("doctor");
});
