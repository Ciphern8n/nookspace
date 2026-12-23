import { useState, type FormEvent } from "react";
import { KeyRound, RefreshCw, Search, SearchX, UserCheck, UserX } from "lucide-react";

import { getApiError } from "@/api/client";
import { Pagination } from "@/components/manager/Pagination";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input, Select } from "@/components/ui/FormControls";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import {
  refreshManagerCaches,
  sendPasswordResetRequest,
  updateAdminUserRequest,
  useAdminUsers,
} from "@/hooks/useAdmin";
import { formatDateTime, getInitials, pluralize } from "@/lib/format";
import { useAuthStore } from "@/stores/authStore";
import type { AdminUser, AdminUserUpdatePayload, Role } from "@/types/api";

const PAGE_SIZE = 10;

export function AdminUsersPage() {
  const { pushToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);

  const [searchValue, setSearchValue] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [resetBusyId, setResetBusyId] = useState<number | null>(null);
  const [disableTarget, setDisableTarget] = useState<AdminUser | null>(null);
  const [disableBusy, setDisableBusy] = useState(false);
  const [disableError, setDisableError] = useState<string | null>(null);
  const usersQuery = useAdminUsers(page, PAGE_SIZE, appliedSearch);

  const pageData = usersQuery.data;
  const isBusy = busyId !== null || resetBusyId !== null || disableBusy;

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedSearch(searchValue.trim());
  }

  function handleClearSearch() {
    setSearchValue("");
    setAppliedSearch("");
    setPage(1);
  }

  async function updateAccount(
    user: AdminUser,
    payload: AdminUserUpdatePayload,
    successTitle: string,
    successDescription: string,
  ): Promise<{ ok: boolean; message?: string }> {
    setBusyId(user.id);
    try {
      await updateAdminUserRequest(user.id, payload);
      await refreshManagerCaches();
      pushToast({ variant: "success", title: successTitle, description: successDescription });
      return { ok: true };
    } catch (error) {
      const message = getApiError(error, "We couldn't update that account.").message;
      pushToast({
        variant: "error",
        title: "Could not update the account",
        description: message,
      });
      return { ok: false, message };
    } finally {
      setBusyId(null);
    }
  }

  async function handleRoleChange(user: AdminUser, role: Role) {
    if (role === user.role) return;
    await updateAccount(
      user,
      { role },
      "Role updated",
      `${user.full_name} is now ${role === "MANAGER" ? "a manager" : "a customer"}. Their existing sessions were signed out.`,
    );
  }

  function openDisableDialog(user: AdminUser) {
    setDisableError(null);
    setDisableTarget(user);
  }

  async function handleConfirmDisable() {
    if (!disableTarget || disableBusy) return;
    setDisableBusy(true);
    setDisableError(null);
    const result = await updateAccount(
      disableTarget,
      { is_active: false },
      "Account disabled",
      `${disableTarget.full_name} was signed out and can no longer sign in.`,
    );
    setDisableBusy(false);
    if (result.ok) {
      setDisableTarget(null);
    } else {
      setDisableError(result.message ?? "We couldn't disable that account.");
    }
  }

  async function handleEnable(user: AdminUser) {
    await updateAccount(
      user,
      { is_active: true },
      "Account re-enabled",
      `${user.full_name} can sign in again.`,
    );
  }

  async function handleSendPasswordReset(user: AdminUser) {
    if (resetBusyId !== null) return;
    setResetBusyId(user.id);
    try {
      const result = await sendPasswordResetRequest(user.id);
      pushToast({
        variant: "success",
        title: "Password reset email sent",
        description: `${user.full_name} can choose a new password through the link sent to ${user.email}. It expires in ${result.expires_in_minutes} minutes.`,
      });
    } catch (error) {
      pushToast({
        variant: "error",
        title: "Could not send the reset email",
        description: getApiError(error, "We couldn't send that password reset email.").message,
      });
    } finally {
      setResetBusyId(null);
    }
  }

  return (
    <section className="shell flex flex-col gap-6 py-10">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground">
          {pageData
            ? `${pluralize(pageData.total, "account")}${
                appliedSearch ? ` matching “${appliedSearch}”` : " · roles and sign-in access"
              }`
            : "Manage account roles and sign-in access."}
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void usersQuery.mutate()}
          disabled={usersQuery.isValidating}
        >
          <RefreshCw
            className={usersQuery.isValidating ? "size-4 animate-spin" : "size-4"}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      <form
        role="search"
        onSubmit={handleSearch}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <Input
          label="Search accounts"
          value={searchValue}
          onChange={(event) => setSearchValue(event.target.value)}
          placeholder="Name or email"
          containerClassName="sm:max-w-sm sm:flex-1"
        />
        <div className="flex items-center gap-2">
          <Button type="submit" variant="dark">
            <Search className="size-4" aria-hidden="true" />
            Search
          </Button>
          {appliedSearch ? (
            <Button variant="ghost" onClick={handleClearSearch}>
              Clear
            </Button>
          ) : null}
        </div>
      </form>

      {usersQuery.error && !pageData ? (
        <ErrorState
          title="We couldn't load accounts"
          message={getApiError(usersQuery.error, "Please try again.").message}
          onRetry={() => void usersQuery.mutate()}
        />
      ) : usersQuery.isLoading && !pageData ? (
        <div className="grid gap-4 lg:grid-cols-2" aria-label="Loading accounts">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="rounded-3xl border border-border bg-background p-5">
              <div className="flex items-center gap-3">
                <Skeleton className="size-11 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
              <Skeleton className="mt-4 h-10 w-full" />
            </div>
          ))}
        </div>
      ) : pageData && pageData.items.length === 0 ? (
        <EmptyState
          icon={<SearchX className="size-5" aria-hidden="true" />}
          title={appliedSearch ? "No accounts match that search" : "No accounts yet"}
          description={
            appliedSearch
              ? "Try a different name or email address."
              : "Customer accounts will appear here as soon as people register."
          }
          action={
            appliedSearch ? (
              <Button variant="outline" onClick={handleClearSearch}>
                Clear search
              </Button>
            ) : undefined
          }
        />
      ) : pageData ? (
        <>
          <ul aria-label="Accounts" className="grid gap-4 lg:grid-cols-2">
            {pageData.items.map((user) => {
              const isSelf = currentUser?.id === user.id;
              const rowBusy = busyId === user.id;
              return (
                <li
                  key={user.id}
                  aria-busy={rowBusy || undefined}
                  className="flex flex-col gap-4 rounded-3xl border border-border bg-background p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface text-sm font-semibold text-foreground"
                      >
                        {getInitials(user.full_name)}
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                          {user.full_name}
                          {isSelf ? <Badge tone="accent">You</Badge> : null}
                        </p>
                        <p className="truncate text-sm text-muted-foreground">{user.email}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={user.is_active ? "accent" : "muted"}>
                        {user.is_active ? "Active" : "Disabled"}
                      </Badge>
                      {user.university_email_verified ? (
                        <Badge tone="outline">University verified</Badge>
                      ) : null}
                    </div>
                  </div>

                  <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
                    <div>
                      <dt className="text-muted-foreground">Reservations</dt>
                      <dd className="font-semibold text-foreground">{user.reservation_count}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">Joined</dt>
                      <dd className="font-semibold text-foreground">
                        {formatDateTime(user.created_at)}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-start sm:justify-between">
                    <Select
                      label="Role"
                      value={user.role}
                      onChange={(event) => void handleRoleChange(user, event.target.value as Role)}
                      disabled={isSelf || isBusy}
                      hint={isSelf ? "You can't change your own role." : undefined}
                      containerClassName="sm:w-44"
                    >
                      <option value="CUSTOMER">Customer</option>
                      <option value="MANAGER">Manager</option>
                    </Select>
                    <div className="flex flex-wrap items-center gap-2 sm:pt-6">
                      {user.is_active ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleSendPasswordReset(user)}
                          disabled={isBusy}
                        >
                          <KeyRound className="size-4" aria-hidden="true" />
                          {resetBusyId === user.id ? "Sending…" : "Send password reset"}
                        </Button>
                      ) : null}
                      {isSelf ? (
                        <span className="text-sm text-muted-foreground">
                          Managed by another manager.
                        </span>
                      ) : user.is_active ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openDisableDialog(user)}
                          disabled={isBusy}
                        >
                          <UserX className="size-4" aria-hidden="true" />
                          Disable account
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void handleEnable(user)}
                          disabled={isBusy}
                        >
                          <UserCheck className="size-4" aria-hidden="true" />
                          Re-enable account
                        </Button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination
            page={pageData.page}
            pageSize={pageData.page_size}
            total={pageData.total}
            onPageChange={setPage}
          />
        </>
      ) : null}

      <ConfirmDialog
        open={disableTarget !== null}
        title={disableTarget ? `Disable ${disableTarget.full_name}'s account?` : "Disable account?"}
        description="They'll be signed out immediately and won't be able to sign in again until you re-enable the account. Their reservation history stays intact."
        confirmLabel="Disable account"
        cancelLabel="Keep active"
        busyLabel="Disabling…"
        busy={disableBusy}
        error={disableError}
        onConfirm={() => void handleConfirmDisable()}
        onClose={() => {
          if (disableBusy) return;
          setDisableTarget(null);
          setDisableError(null);
        }}
      />
    </section>
  );
}
