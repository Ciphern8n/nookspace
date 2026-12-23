import { expect, test, type Page } from "@playwright/test";

const CUSTOMER_EMAIL = "student@nookspace.dz";
const CUSTOMER_PASSWORD = "Student123!";
const MANAGER_EMAIL = "manager@nookspace.dz";
const MANAGER_PASSWORD = "Manager123!";

function isoOffset(days: number): string {
  const value = new Date();
  value.setHours(12, 0, 0, 0);
  value.setDate(value.getDate() + days);
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${value.getFullYear()}-${month}-${day}`;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.locator("#login-password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test("customer signs in, books a room and reschedules the booking", async ({ page }) => {
  await signIn(page, CUSTOMER_EMAIL, CUSTOMER_PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto("/rooms");
  await page.getByRole("link", { name: /The Focus Pod/ }).click();
  await expect(page.getByRole("heading", { name: "The Focus Pod" })).toBeVisible();

  const dateInput = page.locator("#booking-date");
  const confirmButton = page.getByRole("button", { name: "Confirm reservation" });

  let bookedDate = "";
  for (const offset of [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]) {
    await dateInput.fill(isoOffset(offset));
    try {
      await expect(confirmButton).toBeEnabled({ timeout: 3_000 });
      bookedDate = isoOffset(offset);
      break;
    } catch {
      // Holiday or closure: try the next date.
    }
  }
  expect(bookedDate).not.toBe("");

  await confirmButton.click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Upcoming sessions" })).toBeVisible();
  await expect(page.getByRole("link", { name: "The Focus Pod" }).first()).toBeVisible();

  await page.getByRole("button", { name: "Reschedule" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Reschedule reservation" });
  await expect(dialog).toBeVisible();
  const newDate = bookedDate === isoOffset(22) ? isoOffset(23) : isoOffset(22);
  await dialog.getByLabel("New date").fill(newDate);
  await dialog.getByLabel("Start time").fill("13:00");
  await dialog.getByLabel("End time").fill("14:00");
  await dialog.getByRole("button", { name: "Save new time" }).click();

  await expect(page.getByText("Reservation rescheduled")).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/13:00 – 14:00/).first()).toBeVisible();
});

test("manager opens the account management page", async ({ page }) => {
  await signIn(page, MANAGER_EMAIL, MANAGER_PASSWORD);
  await expect(page).toHaveURL(/\/admin$/);

  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Account management" })).toBeVisible();
  await expect(page.getByText(CUSTOMER_EMAIL).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Send password reset" }).first()).toBeVisible();
});
