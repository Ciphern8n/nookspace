import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/Toast";
import { AdminUsersPage } from "@/pages/AdminUsersPage";
import { useAuthStore } from "@/stores/authStore";
import { makeAdminUser, managerUser, swrData } from "@/test/fixtures";

const mocks = vi.hoisted(() => ({
  useAdminUsers: vi.fn(),
  updateAdminUserRequest: vi.fn(),
  sendPasswordResetRequest: vi.fn(),
  refreshManagerCaches: vi.fn(),
}));

vi.mock("@/hooks/useAdmin", () => ({
  useAdminUsers: mocks.useAdminUsers,
  updateAdminUserRequest: mocks.updateAdminUserRequest,
  sendPasswordResetRequest: mocks.sendPasswordResetRequest,
  refreshManagerCaches: mocks.refreshManagerCaches,
}));

const selfAccount = makeAdminUser({
  id: managerUser.id,
  full_name: managerUser.full_name,
  email: managerUser.email,
  role: "MANAGER",
  university_email_verified: false,
  reservation_count: 0,
});

const customerAccount = makeAdminUser({
  id: 24,
  full_name: "Yacine Customer",
  email: "yacine@example.dz",
  role: "CUSTOMER",
  reservation_count: 2,
});

const disabledAccount = makeAdminUser({
  id: 25,
  full_name: "Amira Disabled",
  email: "amira@example.dz",
  role: "CUSTOMER",
  is_active: false,
  university_email_verified: false,
  reservation_count: 0,
});

function renderPage() {
  return render(
    <ToastProvider>
      <AdminUsersPage />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ token: "manager-token", user: managerUser });
  mocks.useAdminUsers.mockReturnValue(
    swrData({
      items: [selfAccount, customerAccount, disabledAccount],
      total: 3,
      page: 1,
      page_size: 10,
    }),
  );
  mocks.updateAdminUserRequest.mockResolvedValue({ ...customerAccount, role: "MANAGER" });
  mocks.sendPasswordResetRequest.mockResolvedValue({
    message: "Password reset email sent.",
    expires_in_minutes: 30,
  });
  mocks.refreshManagerCaches.mockResolvedValue(undefined);
});

afterEach(() => {
  useAuthStore.setState({ token: null, user: null });
});

describe("AdminUsersPage", () => {
  it("lists accounts and locks role and status controls on the manager's own account", () => {
    renderPage();

    expect(screen.getByText(customerAccount.email)).toBeInTheDocument();
    const selfCard = screen.getByText(selfAccount.email).closest("li");
    expect(selfCard).not.toBeNull();
    expect(within(selfCard as HTMLElement).getByText("You")).toBeInTheDocument();
    expect(within(selfCard as HTMLElement).getByLabelText("Role")).toBeDisabled();
    expect(
      within(selfCard as HTMLElement).queryByRole("button", { name: "Disable account" }),
    ).not.toBeInTheDocument();

    const customerCard = screen.getByText(customerAccount.email).closest("li") as HTMLElement;
    expect(within(customerCard).getByLabelText("Role")).toBeEnabled();
    expect(
      within(customerCard).getByRole("button", { name: "Disable account" }),
    ).toBeInTheDocument();
  });

  it("promotes a customer to manager and refreshes manager caches", async () => {
    renderPage();
    const customerCard = screen.getByText(customerAccount.email).closest("li") as HTMLElement;

    fireEvent.change(within(customerCard).getByLabelText("Role"), {
      target: { value: "MANAGER" },
    });

    await waitFor(() => {
      expect(mocks.updateAdminUserRequest).toHaveBeenCalledWith(customerAccount.id, {
        role: "MANAGER",
      });
    });
    expect(mocks.refreshManagerCaches).toHaveBeenCalled();
    expect(await screen.findByText("Role updated")).toBeInTheDocument();
  });

  it("confirms before disabling an account and re-enables disabled accounts directly", async () => {
    renderPage();
    const customerCard = screen.getByText(customerAccount.email).closest("li") as HTMLElement;
    fireEvent.click(within(customerCard).getByRole("button", { name: "Disable account" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Disable Yacine Customer's account?")).toBeInTheDocument();
    mocks.updateAdminUserRequest.mockResolvedValue({ ...customerAccount, is_active: false });
    fireEvent.click(within(dialog).getByRole("button", { name: "Disable account" }));

    await waitFor(() => {
      expect(mocks.updateAdminUserRequest).toHaveBeenCalledWith(customerAccount.id, {
        is_active: false,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    const disabledCard = screen.getByText(disabledAccount.email).closest("li") as HTMLElement;
    mocks.updateAdminUserRequest.mockResolvedValue({ ...disabledAccount, is_active: true });
    fireEvent.click(within(disabledCard).getByRole("button", { name: "Re-enable account" }));

    await waitFor(() => {
      expect(mocks.updateAdminUserRequest).toHaveBeenCalledWith(disabledAccount.id, {
        is_active: true,
      });
    });
    expect(await screen.findByText("Account re-enabled")).toBeInTheDocument();
  });

  it("emails a password reset link for an active account", async () => {
    renderPage();
    const customerCard = screen.getByText(customerAccount.email).closest("li") as HTMLElement;
    fireEvent.click(within(customerCard).getByRole("button", { name: "Send password reset" }));

    await waitFor(() => {
      expect(mocks.sendPasswordResetRequest).toHaveBeenCalledWith(customerAccount.id);
    });
    expect(await screen.findByText("Password reset email sent")).toBeInTheDocument();

    const disabledCard = screen.getByText(disabledAccount.email).closest("li") as HTMLElement;
    expect(
      within(disabledCard).queryByRole("button", { name: "Send password reset" }),
    ).not.toBeInTheDocument();
  });

  it("applies a trimmed search query from the first page", () => {
    renderPage();

    fireEvent.change(screen.getByLabelText("Search accounts"), {
      target: { value: "  yacine  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    expect(mocks.useAdminUsers).toHaveBeenLastCalledWith(1, 10, "yacine");
  });
});
