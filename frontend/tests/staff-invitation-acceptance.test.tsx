import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthPage } from "@/features/auth/pages";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  sessionRequest: vi.fn(),
  me: vi.fn(),
  accept: vi.fn(),
  register: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));

vi.mock("@/lib/api/client", () => ({
  sessionRequest: mocks.sessionRequest,
}));

vi.mock("@/lib/api", () => ({
  authApi: { register: mocks.register },
  usersApi: { me: mocks.me },
  invitationsApi: { accept: mocks.accept },
}));

const user = {
  id: "user-1",
  username: "alexsmith",
  email: "alex@example.test",
  first_name: "Alex",
  last_name: "Smith",
  phone: null,
  is_platform_admin: false,
  is_active: true,
  patient_profile: null,
  doctor_profile: null,
  memberships: [
    {
      id: 8,
      clinic_id: "clinic-1",
      clinic_name: "Northside",
      role: "DOCTOR" as const,
      is_active: true,
    },
  ],
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const result = render(
    <QueryClientProvider client={client}>
      <AuthPage mode="invitation" token="invite-token" />
    </QueryClientProvider>,
  );
  return { client, ...result };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.sessionRequest.mockResolvedValue(undefined);
  mocks.me.mockResolvedValue(user);
  mocks.accept.mockResolvedValue({
    detail: "Invitation accepted.",
    clinic_id: "clinic-1",
    membership_id: 8,
    role: "DOCTOR",
    user_id: "user-1",
    account_created: true,
    confirmation_email_sent: true,
  });
});

it("registers and accepts in one public request without sending email or role", async () => {
  const { client } = renderPage();
  await userEvent.type(screen.getByLabelText("First name *"), "Alex");
  await userEvent.type(screen.getByLabelText("Last name *"), "Smith");
  await userEvent.type(screen.getByLabelText("Username *"), "alexsmith");
  await userEvent.type(
    screen.getByLabelText("Email address *"),
    "alex@example.test",
  );
  await userEvent.type(screen.getByLabelText("Password *"), "Strong-pass-1");
  await userEvent.type(
    screen.getByLabelText("Confirm password *"),
    "Strong-pass-1",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Accept invitation" }),
  );

  await waitFor(() =>
    expect(mocks.accept).toHaveBeenCalledWith({
      token: "invite-token",
      first_name: "Alex",
      last_name: "Smith",
      username: "alexsmith",
      phone: "",
      password: "Strong-pass-1",
      re_password: "Strong-pass-1",
    }),
  );
  expect(mocks.accept.mock.calls[0]?.[0]).not.toHaveProperty("email");
  expect(mocks.accept.mock.calls[0]?.[0]).not.toHaveProperty("role");
  expect(mocks.accept.mock.calls[0]?.[0]).not.toHaveProperty("user_id");
  expect(mocks.register).not.toHaveBeenCalled();
  expect(mocks.sessionRequest).toHaveBeenCalledWith("POST", {
    email: "alex@example.test",
    password: "Strong-pass-1",
  });
  expect(mocks.me).toHaveBeenCalledOnce();
  expect(client.getQueryData(["me"])).toEqual(user);
  expect(mocks.replace).toHaveBeenCalledWith("/dashboard");
});

it("signs existing users in and accepts using only the invitation token", async () => {
  renderPage();
  await userEvent.click(
    screen.getByRole("checkbox", { name: "I already have an account" }),
  );
  await userEvent.type(
    screen.getByLabelText("Email address *"),
    "alex@example.test",
  );
  await userEvent.type(screen.getByLabelText("Password *"), "existing-pass");
  await userEvent.click(
    screen.getByRole("button", { name: "Accept invitation" }),
  );

  await waitFor(() =>
    expect(mocks.accept).toHaveBeenCalledWith({ token: "invite-token" }),
  );
  expect(mocks.sessionRequest).toHaveBeenCalledWith("POST", {
    email: "alex@example.test",
    password: "existing-pass",
  });
  expect(mocks.me).toHaveBeenCalledOnce();
});
