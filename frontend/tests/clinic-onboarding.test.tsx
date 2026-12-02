import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClinicInvitationAcceptance } from "@/features/clinics/clinic-invitation-acceptance";
import { ClinicRequestReviewPage } from "@/features/clinics/requests";
import {
  clinicAdminInvitationsApi,
  clinicRequestsAdminApi,
  usersApi,
} from "@/lib/api";

const mocks = vi.hoisted(() => ({
  admin: true,
  list: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  accept: vi.fn(),
  me: vi.fn(),
  register: vi.fn(),
}));

vi.mock("@/features/auth/provider", () => ({
  useAuth: () => ({
    user: mocks.admin ? { is_platform_admin: true } : undefined,
  }),
}));

vi.mock("@/lib/api", () => ({
  clinicRequestsAdminApi: {
    list: mocks.list,
    approve: mocks.approve,
    reject: mocks.reject,
  },
  clinicAdminInvitationsApi: { accept: mocks.accept },
  usersApi: { me: mocks.me },
  authApi: { register: mocks.register },
}));

const requestPage = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      id: "request-42",
      clinic_name: "Northside Clinic",
      clinic_email: "clinic@example.test",
      clinic_phone: "+1-555-0100",
      clinic_address: "10 Main Street",
      contact_name: "Alex Smith",
      contact_email: "alex@example.test",
      contact_role: "Clinic owner",
      message: "We would like to join.",
      status: "PENDING_REVIEW",
      created_at: "2030-10-07T09:00:00Z",
    },
  ],
};

const memberlessUser = {
  id: "user-42",
  username: "alex",
  email: "alex@example.test",
  first_name: "Alex",
  last_name: "Smith",
  phone: null,
  is_platform_admin: false,
  is_active: true,
  patient_profile: null,
  doctor_profile: null,
  memberships: [],
};

const clinicAdminUser = {
  ...memberlessUser,
  memberships: [
    {
      id: 8,
      clinic_id: "clinic-42",
      clinic_name: "Northside Clinic",
      role: "CLINIC_ADMIN" as const,
      is_active: true,
    },
  ],
};

function renderWithClient(node: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, ...render(node, { wrapper }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin = true;
  mocks.list.mockResolvedValue(requestPage);
  mocks.approve.mockResolvedValue({});
  mocks.reject.mockResolvedValue({});
  mocks.accept.mockResolvedValue({
    clinic_id: "clinic-42",
    membership_id: 8,
    role: "CLINIC_ADMIN",
    confirmation_email_sent: false,
  });
});

it("restricts clinic-request review to platform admins", () => {
  mocks.admin = false;
  renderWithClient(<ClinicRequestReviewPage />);
  expect(
    screen.getByText("Platform administrator access required"),
  ).toBeInTheDocument();
  expect(clinicRequestsAdminApi.list).not.toHaveBeenCalled();
});

it("renders an unpaginated clinic request list", async () => {
  mocks.list.mockResolvedValueOnce(requestPage.results);
  renderWithClient(<ClinicRequestReviewPage />);
  expect(
    await screen.findByRole("heading", { name: "Northside Clinic" }),
  ).toBeInTheDocument();
});

it("reports an unsupported list shape instead of crashing or showing an empty state", async () => {
  mocks.list.mockResolvedValueOnce({ requests: requestPage.results });
  renderWithClient(<ClinicRequestReviewPage />);
  expect(
    await screen.findByText(
      "The clinic request list returned an unsupported response format.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("No clinic applications to review"),
  ).not.toBeInTheDocument();
});

it("lets platform admins reject an application with an optional reason", async () => {
  renderWithClient(<ClinicRequestReviewPage />);
  await screen.findByRole("heading", { name: "Northside Clinic" });
  await userEvent.type(
    screen.getByLabelText("Rejection reason (optional)"),
    "Please provide a registration document.",
  );
  await userEvent.click(screen.getByRole("button", { name: "Reject" }));

  await waitFor(() =>
    expect(clinicRequestsAdminApi.reject).toHaveBeenCalledWith(
      "request-42",
      "Please provide a registration document.",
    ),
  );
  expect(clinicRequestsAdminApi.approve).not.toHaveBeenCalled();
});

it("lets platform admins approve a clinic application", async () => {
  renderWithClient(<ClinicRequestReviewPage />);
  await screen.findByRole("heading", { name: "Northside Clinic" });
  await userEvent.click(
    screen.getByRole("button", { name: "Approve and invite" }),
  );
  await waitFor(() =>
    expect(clinicRequestsAdminApi.approve).toHaveBeenCalledWith("request-42"),
  );
  expect(clinicRequestsAdminApi.reject).not.toHaveBeenCalled();
});

it("accepts a clinic-admin invitation only on click and refreshes the current user", async () => {
  mocks.me
    .mockResolvedValueOnce(memberlessUser)
    .mockResolvedValueOnce(clinicAdminUser);
  const { client } = renderWithClient(
    <ClinicInvitationAcceptance token="invite-token" />,
  );
  expect(
    await screen.findByRole("button", { name: "Accept invitation" }),
  ).toBeInTheDocument();
  expect(clinicAdminInvitationsApi.accept).not.toHaveBeenCalled();

  await userEvent.click(
    screen.getByRole("button", { name: "Accept invitation" }),
  );

  expect(
    await screen.findByRole("heading", { name: "Invitation accepted." }),
  ).toBeInTheDocument();
  expect(clinicAdminInvitationsApi.accept).toHaveBeenCalledWith("invite-token");
  expect(usersApi.me).toHaveBeenCalledTimes(2);
  expect(client.getQueryData(["me"])).toEqual(clinicAdminUser);
  expect(
    screen.getByText(/confirmation email could not be sent/i),
  ).toBeInTheDocument();
});
