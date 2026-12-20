"use client";

import { type FormEvent, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useUsersList } from "@/lib/api/hooks";
import type { UserRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const JOINED = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function message(err: unknown, fallback: string): string {
  return err instanceof ApiRequestError ? err.message : fallback;
}

export function AdminUsers({ currentUserId }: { currentUserId: string }) {
  const users = useUsersList();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  async function changeRole(user: UserRecord) {
    setError(null);
    try {
      await fetchApiJson(`/users/${user.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: user.role === "admin" ? "user" : "admin" }),
      });
      users.refetch();
    } catch (err) {
      setError(message(err, "Could not change the role."));
    }
  }

  async function remove(user: UserRecord) {
    setError(null);
    setConfirming(null);
    try {
      await fetchApiJson(`/users/${user.id}`, { method: "DELETE" });
      users.refetch();
    } catch (err) {
      setError(message(err, "Could not remove the account."));
    }
  }

  const list = users.data ?? [];
  const admins = list.filter((u) => u.role === "admin" && u.active).length;

  return (
    <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <div>
        <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Users</h2>
        <p className="mt-2 text-[14px] leading-relaxed text-body">
          Create accounts, promote or demote operators, and remove accounts. Removing is a soft
          delete: the account stops working and every session is revoked at once.
        </p>
        <CreateUser onCreated={() => users.refetch()} />
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-2.5">
          <h3 className="text-sm font-semibold text-ink">Accounts</h3>
          <span className="font-mono text-[11px] text-muted tabular-nums">
            {list.length} account{list.length === 1 ? "" : "s"} · {admins} admin
            {admins === 1 ? "" : "s"}
          </span>
        </div>
        {error ? (
          <p role="alert" className="mt-3 text-[13px] text-crimson-ink">
            {error}
          </p>
        ) : null}
        {users.isLoading ? <p className="py-8 text-[13px] text-muted">Loading accounts…</p> : null}
        <ul>
          {list.map((user) => {
            const isSelf = user.id === currentUserId;
            return (
              <li
                key={user.id}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-b border-border py-3.5 sm:grid-cols-[minmax(0,1fr)_5rem_6rem_auto]",
                  !user.active && "opacity-50",
                )}
              >
                <div className="min-w-0">
                  <span className="block truncate font-mono text-[13px] text-ink">
                    {user.email}
                    {isSelf ? (
                      <span className="ml-2 font-sans text-[11px] text-muted">you</span>
                    ) : null}
                  </span>
                  <span className="block text-[11.5px] text-muted">
                    Joined {JOINED.format(new Date(user.createdAt))}
                    {!user.active ? " · removed" : ""}
                  </span>
                </div>
                <span
                  className={cn(
                    "text-[12.5px] capitalize",
                    user.role === "admin" ? "text-cobalt-ink" : "text-body",
                  )}
                >
                  {user.role}
                </span>
                <span className="hidden text-right font-mono text-[11.5px] text-muted tabular-nums sm:block">
                  {user.requestsLast24h} req/24h
                </span>
                <div className="col-span-full flex items-center gap-4 sm:col-span-1 sm:justify-end">
                  {isSelf || !user.active ? null : (
                    <>
                      <button
                        type="button"
                        onClick={() => changeRole(user)}
                        className="cursor-pointer text-[12.5px] text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-ink"
                      >
                        Make {user.role === "admin" ? "user" : "admin"}
                      </button>
                      {confirming === user.id ? (
                        <span className="inline-flex items-center gap-3 text-[12.5px]">
                          <button
                            type="button"
                            onClick={() => remove(user)}
                            className="cursor-pointer font-medium text-crimson-ink focus-visible:outline-2 focus-visible:outline-ink"
                          >
                            Confirm remove
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirming(null)}
                            className="cursor-pointer text-muted hover:text-ink"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Remove ${user.email}`}
                          onClick={() => setConfirming(user.id)}
                          className="cursor-pointer text-[12.5px] text-muted hover:text-crimson-ink focus-visible:outline-2 focus-visible:outline-ink"
                        >
                          Remove
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function CreateUser({ onCreated }: { onCreated: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"user" | "admin">("user");
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      await fetchApiJson("/users", {
        method: "POST",
        body: JSON.stringify({ email, password, role }),
      });
      setStatus({ kind: "ok", text: `${email} can now sign in.` });
      setEmail("");
      setPassword("");
      setRole("user");
      onCreated();
    } catch (err) {
      setStatus({ kind: "error", text: message(err, "Could not create the account.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 border-t border-border pt-6">
      <h3 className="text-sm font-semibold text-ink">New account</h3>
      <label className="mt-4 block">
        <span className="text-[12px] text-muted">Email</span>
        <input
          type="email"
          required
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1.5 block w-full rounded-[8px] border border-border bg-subtle px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-border-strong focus:outline-none"
        />
      </label>
      <label className="mt-4 block">
        <span className="text-[12px] text-muted">Temporary password · 8 characters or more</span>
        <input
          type="password"
          required
          minLength={8}
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1.5 block w-full rounded-[8px] border border-border bg-subtle px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-border-strong focus:outline-none"
        />
      </label>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
        <Segmented
          label="Role"
          value={role}
          options={[
            { value: "user", label: "User" },
            { value: "admin", label: "Admin" },
          ]}
          onChange={setRole}
        />
        <button
          type="submit"
          disabled={busy}
          className="cursor-pointer rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40"
        >
          {busy ? "Creating…" : "Create account"}
        </button>
      </div>
      {status ? (
        <p
          role={status.kind === "error" ? "alert" : "status"}
          className={cn(
            "mt-3 text-[13px]",
            status.kind === "ok" ? "text-eu-ink" : "text-crimson-ink",
          )}
        >
          {status.text}
        </p>
      ) : null}
    </form>
  );
}
