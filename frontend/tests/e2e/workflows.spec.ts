import { test, expect } from "@playwright/test";
import { mockApi, mockStripe } from "./mock-api";
import { ids } from "../fixtures";
test("public registration and activation handling", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/register");
  for (const [label, value] of [
    ["First name *", "Aisha"],
    ["Last name *", "Khan"],
    ["Username *", "aisha"],
    ["Email address *", "aisha@example.test"],
    ["Password *", "test-password"],
    ["Confirm password *", "test-password"],
  ])
    await page.getByLabel(label, { exact: true }).fill(value);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText("Check your inbox for the activation link."),
  ).toBeVisible();
  const registration = api.calls.find((c) => c.path === "/auth/users/");
  expect(registration?.body).not.toHaveProperty("re_password");
  expect(registration?.body).not.toHaveProperty("confirm_password");
  await page.goto("/activate/test-uid/test-token");
  await page.getByRole("button", { name: "Activate account" }).click();
  await expect(page).toHaveURL(/account-action-complete/);
  expect(api.calls.find((c) => c.path.endsWith("/activation/"))?.body).toEqual({
    uid: "test-uid",
    token: "test-token",
  });
});
test("login and logout", async ({ page }) => {
  const api = await mockApi(page);
  await page.goto("/login");
  await page.getByLabel("Email address *").fill("aisha@example.test");
  await page.getByLabel("Password *", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Good to see you/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(
    api.calls.some((c) => c.path === "/session" && c.method === "DELETE"),
  ).toBe(true);
});
test("unauthenticated dashboard redirects to login", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login$/);
});
test("patient booking uses discovery, exact slots, Elements and backend confirmation", async ({
  page,
}) => {
  const api = await mockApi(page);
  await mockStripe(page);
  await page.goto("/book");
  await page
    .getByLabel("Choose clinic", { exact: true })
    .selectOption(ids.clinic);
  await page
    .getByLabel("Choose doctor", { exact: true })
    .selectOption(ids.doctor);
  await page.getByRole("button", { name: "Choose a time" }).click();
  await page.getByLabel("Appointment date").fill("2030-10-07");
  await expect(
    page.getByRole("button", { name: /09:30 – 10:00/ }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "09:00 – 09:30", exact: true })
    .click();
  await page.getByRole("button", { name: "Review appointment" }).click();
  await page
    .getByRole("button", { name: "Continue to secure payment" })
    .click();
  await expect(page.getByText("Stripe test payment element")).toBeVisible();
  await page.getByRole("button", { name: "Pay $75.50" }).click();
  await expect(
    page.getByText(
      "Payment is awaiting confirmation. Your appointment is not confirmed yet.",
    ),
  ).toBeVisible();
  api.markPaid();
  await expect(
    page.getByText(
      "Payment received. Check your appointment below for its current status.",
    ),
  ).toBeVisible();
  const booking = api.calls.filter(
    (c) => c.path === "/appointments/create-payment/",
  );
  expect(booking).toHaveLength(1);
  expect(booking[0]?.body).toMatchObject({
    clinic: ids.clinic,
    doctor: ids.doctor,
    start_time: "09:00",
    end_time: "09:30",
  });
  expect(booking[0]?.body).not.toHaveProperty("patient");
});
test("clinic admin invites a doctor using policy roles", async ({ page }) => {
  const api = await mockApi(page, "CLINIC_ADMIN");
  await page.goto("/invitations");
  await page.getByRole("button", { name: "Invite staff" }).click();
  await page.getByLabel("Staff email *").fill("doctor@example.test");
  await page.getByLabel("Role *", { exact: true }).selectOption("DOCTOR");
  await expect(
    page
      .getByLabel("Role *", { exact: true })
      .getByRole("option", { name: "CLINIC ADMIN" }),
  ).toHaveCount(0);
  await page.getByLabel("Doctor consultation fee", { exact: true }).fill("90");
  await page.getByRole("button", { name: "Send invitation" }).click();
  await expect(
    page.getByRole("button", { name: "Invite staff" }),
  ).toBeVisible();
  expect(
    api.calls.find(
      (c) => c.path.endsWith("/staff-invitations/") && c.method === "POST",
    )?.body,
  ).toEqual({
    email: "doctor@example.test",
    role: "DOCTOR",
    consultation_fee: "90",
  });
});
test("doctor creates own weekly schedule without choosing another doctor", async ({
  page,
}) => {
  const api = await mockApi(page, "DOCTOR");
  await page.goto("/schedules/new");
  await page.getByLabel("Weekday *").selectOption("0");
  await page.getByLabel("Start time *").fill("09:00");
  await page.getByLabel("End time *").fill("12:00");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/schedules$/);
  const body = api.calls.find(
    (c) => c.path === "/schedules/" && c.method === "POST",
  )?.body;
  expect(body).toMatchObject({
    day_of_week: 0,
    start_time: "09:00:00",
    end_time: "12:00:00",
    slot_duration_mins: 30,
  });
  expect(body).not.toHaveProperty("doctor");
});
test("doctor authors record and structured prescription from related objects", async ({
  page,
}) => {
  const api = await mockApi(page, "DOCTOR");
  await page.goto("/medical-records/new");
  await page
    .getByLabel("Choose appointment", { exact: true })
    .selectOption(ids.appointment);
  await page.getByLabel("Diagnosis *").fill("Visit diagnosis");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(new RegExp(`/medical-records/${ids.record}$`));
  const recordBody = api.calls.find(
    (c) => c.path === "/medical/records/" && c.method === "POST",
  )?.body;
  expect(recordBody).toHaveProperty("appointment", ids.appointment);
  expect(recordBody).not.toHaveProperty("patient");
  expect(recordBody).not.toHaveProperty("clinic");
  await page.getByRole("link", { name: "Create prescription" }).click();
  await page
    .getByLabel("medication name", { exact: true })
    .fill("Test medication");
  await page.getByLabel("dosage", { exact: true }).fill("1 tablet");
  await page.getByLabel("frequency", { exact: true }).fill("Daily");
  await page.getByLabel("duration", { exact: true }).fill("7 days");
  await page.getByRole("button", { name: "Create prescription" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/prescriptions/${ids.prescription}$`),
  );
  expect(
    api.calls.find(
      (c) => c.path === "/medical/prescriptions/" && c.method === "POST",
    )?.body,
  ).toMatchObject({
    medical_record: ids.record,
    items: [
      {
        medication_name: "Test medication",
        dosage: "1 tablet",
        frequency: "Daily",
        duration: "7 days",
        instructions: "",
      },
    ],
  });
});
test("patient cancellation requires confirmation and uses dedicated endpoint", async ({
  page,
}) => {
  const api = await mockApi(page);
  await page.goto(`/appointments/${ids.appointment}`);
  await page
    .getByRole("button", { name: "Cancel appointment", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Cancellation reason").fill("Unable to attend");
  await page.getByRole("button", { name: "Confirm cancellation" }).click();
  await expect(
    page.getByRole("heading", { name: "Cancellation result" }),
  ).toBeVisible();
  expect(api.calls.find((c) => c.path.endsWith("/cancel/"))?.body).toEqual({
    reason: "Unable to attend",
  });
  expect(api.calls.some((c) => c.path.endsWith("/update-status/"))).toBe(false);
});
test("mobile landing has usable navigation and no horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Get started" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/landing-mobile.png",
    fullPage: true,
  });
});

test("mobile workspace menu traps focus and closes with Escape", async ({
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Open sidebar" }).click();
  const dialog = page.getByRole("dialog", { name: "Workspace menu" });
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 15; i++) await page.keyboard.press("Tab");
  expect(
    await dialog.evaluate((el) => el.contains(document.activeElement)),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});
