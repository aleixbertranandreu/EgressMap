"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { useTheme } from "@/components/providers/theme-provider";
import { Segmented } from "@/components/ui/segmented";
import {
  refreshCurrentSession,
  softDeleteCurrentAccount,
  updateCurrentProfile,
} from "@/lib/api/auth";
import { logoutSession } from "@/lib/api/client";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

export function AccountView() {
  const router = useRouter();
  const session = useAuthSession();
  const { theme, setTheme } = useTheme();

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; isError: boolean } | null>(null);

  useEffect(() => {
    if (session?.email) {
      setEmail(session.email);
    }
  }, [session?.email]);

  async function handleUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await updateCurrentProfile({
        email: email.trim(),
        ...(newPassword.trim() ? { password: newPassword.trim() } : {}),
      });
      setNewPassword("");
      setFeedback({ text: "Profile updated.", isError: false });
    } catch {
      setFeedback({ text: "Could not update profile.", isError: true });
    } finally {
      setSaving(false);
    }
  }

  async function handleRefreshToken() {
    setRefreshing(true);
    setFeedback(null);
    try {
      const next = await refreshCurrentSession();
      if (next) {
        setFeedback({ text: "Session token rotated.", isError: false });
      } else {
        setFeedback({ text: "Session expired — please sign in again.", isError: true });
      }
    } catch {
      setFeedback({ text: "Token refresh failed.", isError: true });
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSignOut() {
    await logoutSession();
    router.push("/");
  }

  async function handleDelete() {
    setDeleting(true);
    setFeedback(null);
    try {
      await softDeleteCurrentAccount();
      router.push("/");
    } catch {
      setFeedback({ text: "Could not delete account.", isError: true });
      setDeleting(false);
    }
  }

  const field =
    "mt-1.5 block w-full rounded-[8px] border border-border bg-subtle px-3 py-2.5 text-[13px] text-ink placeholder:text-muted focus:border-border-strong focus:outline-none";
  const secondaryButton =
    "cursor-pointer rounded-[8px] border border-border-strong px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40";

  if (!session) {
    return (
      <main className="min-h-dvh bg-canvas">
        <div className="mx-auto max-w-[560px] px-5 pt-32 pb-24 sm:px-8">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">
            No one is signed in
          </h1>
          <p className="mt-2 text-[14px] text-muted">
            Sign in to manage your email, password and session.
          </p>
          <Link
            href="/login?next=/account"
            className="mt-6 inline-flex rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas hover:opacity-90"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-canvas pb-24">
      <div className="mx-auto max-w-[880px] px-5 pt-20 sm:px-8">
        <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 pb-6">
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">Account</h1>
            <p className="mt-1 truncate font-mono text-[13px] text-body">{session.email}</p>
          </div>
          <dl className="grid grid-cols-[auto_auto] gap-x-4 gap-y-1 text-[12px]">
            <dt className="text-muted">Role</dt>
            <dd
              className={cn(
                "capitalize",
                session.role === "admin" ? "text-cobalt-ink" : "text-ink",
              )}
            >
              {session.role}
            </dd>
            <dt className="text-muted">Token valid until</dt>
            <dd className="font-mono text-ink tabular-nums">
              {new Date(session.expiresAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </dd>
          </dl>
        </header>

        <Row title="Profile" text="The email you sign in with, and an optional new password.">
          <form onSubmit={handleUpdate} className="max-w-[420px] space-y-4">
            <label className="block">
              <span className="text-xs font-medium text-body">Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-body">New password</span>
              <input
                type="password"
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to keep the current one"
                className={field}
              />
            </label>
            {feedback ? (
              <p
                role={feedback.isError ? "alert" : "status"}
                className={cn("text-xs", feedback.isError ? "text-crimson-ink" : "text-eu-ink")}
              >
                {feedback.text}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
            >
              {saving ? "Saving" : "Save changes"}
            </button>
          </form>
        </Row>

        <Row title="Appearance" text="Also switches the globe between daylight and city lights.">
          <Segmented
            label="Theme"
            value={theme}
            options={[
              { value: "light", label: "Day" },
              { value: "dark", label: "Night" },
            ]}
            onChange={setTheme}
          />
        </Row>

        <Row title="Session" text="Rotate the refresh token now, or sign out of this browser.">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshToken}
              className={secondaryButton}
            >
              {refreshing ? "Rotating" : "Rotate token"}
            </button>
            <button type="button" onClick={handleSignOut} className={secondaryButton}>
              Sign out
            </button>
          </div>
        </Row>

        <Row
          title="Close account"
          text="Deactivates the account and revokes every session at once."
          danger
        >
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="mr-2 text-crimson-ink">Close this account?</span>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="cursor-pointer rounded-[8px] bg-crimson-ink px-3.5 py-2 font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? "Closing" : "Yes, close it"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="cursor-pointer rounded-[8px] px-3 py-2 text-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="cursor-pointer rounded-[8px] border border-crimson-border px-3.5 py-2 text-xs font-medium text-crimson-ink transition-colors hover:border-crimson-ink"
            >
              Close account
            </button>
          )}
        </Row>
      </div>
    </main>
  );
}

function Row({
  title,
  text,
  danger = false,
  children,
}: {
  title: string;
  text: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t border-border py-7 md:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <h2 className={cn("text-sm font-semibold", danger ? "text-crimson-ink" : "text-ink")}>
          {title}
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">{text}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}
