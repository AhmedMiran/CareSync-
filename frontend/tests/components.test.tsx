import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SmartForm } from "@/components/forms/smart-form";
import { EntityPicker } from "@/components/forms/entity-picker";
import { ErrorState } from "@/components/ui";
import { ApiError } from "@/lib/errors";
import { PaymentState } from "@/features/payments/checkout";
import { MedicalDetail } from "@/features/medical/pages";
import { user, record, page } from "./fixtures";
vi.mock("@/features/auth/provider", () => ({
  useAuth: () => ({ user, role: "PATIENT", clinicId: "" }),
}));
vi.mock("@/lib/api", () => ({
  medicalRecordsApi: { detail: vi.fn(async () => record) },
}));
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
describe("forms and states", () => {
  it("prevents duplicate submits while an API request is pending", async () => {
    let resolve: () => void = () => {};
    const handler = vi.fn(
      () =>
        new Promise<void>((r) => {
          resolve = r;
        }),
    );
    render(
      <SmartForm
        fields={[{ name: "name", label: "Name", required: true }]}
        onSubmit={handler}
      />,
    );
    await userEvent.type(screen.getByLabelText("Name *"), "Aisha");
    const button = screen.getByRole("button", { name: "Save changes" });
    await userEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.submit(button.closest("form")!);
    expect(handler).toHaveBeenCalledTimes(1);
    resolve();
    await waitFor(() => expect(button).not.toBeDisabled());
  });
  it("renders backend validation near the field and in a summary", async () => {
    render(
      <SmartForm
        fields={[
          { name: "email", label: "Email", type: "email", required: true },
        ]}
        onSubmit={async () => {
          throw new ApiError(400, { email: ["Already registered"] });
        }}
      />,
    );
    await userEvent.type(screen.getByLabelText("Email *"), "a@example.test");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findAllByText("Already registered")).toHaveLength(2);
  });
  it("waits for two characters before patient search", async () => {
    const load = vi.fn(async () => page([{ id: "1", name: "Aisha" }]));
    render(
      <EntityPicker
        label="Patient"
        queryKey={["patients"]}
        load={load}
        value=""
        onChange={() => {}}
        idOf={(v) => v.id}
        labelOf={(v) => v.name}
        minimum={2}
        serverSearch
      />,
      { wrapper },
    );
    await userEvent.type(screen.getByLabelText("Search patient"), "a");
    await new Promise((r) => setTimeout(r, 350));
    expect(load).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Search patient"), "i");
    await waitFor(() => expect(load).toHaveBeenCalledWith(1, "ai"));
    expect(
      await screen.findByRole("option", { name: "Aisha" }),
    ).toBeInTheDocument();
  });
  it("never searches when the picker is unauthorized/disabled", async () => {
    const load = vi.fn();
    render(
      <EntityPicker
        label="Patient"
        queryKey={["disabled"]}
        load={load}
        value=""
        onChange={() => {}}
        idOf={(v: { id: string }) => v.id}
        labelOf={(v) => v.id}
        disabled
        minimum={2}
        serverSearch
      />,
      { wrapper },
    );
    expect(screen.getByLabelText("Search patient")).toBeDisabled();
    expect(load).not.toHaveBeenCalled();
  });
  it.each([401, 403, 404, 429, 503])(
    "shows %i error state without claiming success",
    (status) => {
      render(
        <ErrorState
          error={
            new ApiError(
              status,
              { detail: "Request failed" },
              status === 429 ? 30 : 0,
            )
          }
          retry={() => {}}
        />,
      );
      expect(screen.getByRole("alert")).toBeInTheDocument();
      if (status === 429) expect(screen.getByRole("button")).toBeDisabled();
    },
  );
  it.each([
    "PENDING",
    "PAID",
    "FAILED",
    "REFUND_PENDING",
    "REFUND_FAILED",
    "REFUNDED",
    "CANCELLED",
  ] as const)("renders backend payment state %s", (status) => {
    render(<PaymentState status={status} />);
    expect(
      screen.getByText(status.replaceAll("_", " ").toLowerCase()),
    ).toBeInTheDocument();
  });
  it("hides internal notes even if a patient response accidentally contains them", async () => {
    render(<MedicalDetail id={record.id} />, { wrapper });
    expect(
      await screen.findByText("Visit diagnosis", { selector: "h1" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("AUTHOR ONLY")).not.toBeInTheDocument();
    expect(screen.queryByText("Internal notes")).not.toBeInTheDocument();
  });
});
