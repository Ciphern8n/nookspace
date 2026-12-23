import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@/api/client";
import { ResetPasswordPage } from "@/pages/ResetPasswordPage";
import { useAuthStore } from "@/stores/authStore";

function renderPage(path = "/reset-password?reset_token=reset-token-123") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ResetPasswordPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useAuthStore.setState({ token: "existing-token", user: null });
});

afterEach(() => {
  vi.restoreAllMocks();
  useAuthStore.setState({ token: null, user: null });
});

describe("ResetPasswordPage", () => {
  it("explains when the reset link has no token", () => {
    renderPage("/reset-password");
    expect(screen.getByText("This reset link is incomplete")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to sign in" })).toBeInTheDocument();
  });

  it("validates the new password before submitting", async () => {
    const post = vi.spyOn(api, "post");
    renderPage();

    fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: "short" } });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), {
      target: { value: "different" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));

    expect(await screen.findByText("Use at least 8 characters.")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it("submits the token and new password, clears the session and confirms success", async () => {
    const post = vi.spyOn(api, "post").mockResolvedValue({
      data: { message: "Password updated. Sign in with your new password." },
    });
    renderPage();

    fireEvent.change(screen.getByLabelText(/^New password/), {
      target: { value: "NewStrongPass1!" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), {
      target: { value: "NewStrongPass1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith("/api/auth/reset-password", {
        token: "reset-token-123",
        new_password: "NewStrongPass1!",
      });
    });
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(useAuthStore.getState().token).toBeNull();
  });

  it("shows the server error when the link is expired or already used", async () => {
    vi.spyOn(api, "post").mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          error: {
            code: "RESET_TOKEN_EXPIRED",
            message: "This password reset link has expired. Ask a manager for a new one.",
            fields: [],
          },
        },
        headers: {},
      },
    });
    renderPage();

    fireEvent.change(screen.getByLabelText(/^New password/), {
      target: { value: "NewStrongPass1!" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirm new password/), {
      target: { value: "NewStrongPass1!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save new password" }));

    expect(
      await screen.findByText("This password reset link has expired. Ask a manager for a new one."),
    ).toBeInTheDocument();
  });
});
