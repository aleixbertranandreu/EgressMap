"use client";

import { ArrowLeft, LogOut, Moon, RefreshCw, Sun, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { useTheme } from "@/components/providers/theme-provider";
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

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto max-w-[820px] px-6 pt-10 pb-24">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          Back to analytics
        </Link>

        {!session ? (
          <section className="mt-8 space-y-4 border-y border-border py-12">
            <h1 className="text-xl font-semibold tracking-[-0.03em] text-ink">No active session</h1>
            <p className="text-sm text-muted">
              Sign in to manage your profile, rotate JWT session tokens, or access role-protected
              controls.
            </p>
            <div className="pt-1">
              <Link
                href="/login"
                className="inline-flex rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
              >
                Go to sign in
              </Link>
            </div>
          </section>
        ) : (
          <div className="mt-6 space-y-10">
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">Account</h1>
                <p className="text-xs text-muted">
                  <span className="font-mono text-ink">{session.email}</span> ·{" "}
                  <span
                    className={cn(
                      "font-medium capitalize",
                      session.role === "admin" ? "text-cobalt-ink" : "text-eu-ink",
                    )}
                  >
                    {session.role}
                  </span>{" "}
                  · ID <span className="font-mono text-body">{session.userId}</span> · Expires{" "}
                  <span className="font-mono text-body tabular-nums">
                    {new Date(session.expiresAt).toLocaleTimeString()}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={handleRefreshToken}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-border-strong px-3 py-1.5 text-xs text-body transition-colors hover:border-ink hover:text-ink disabled:opacity-40"
                >
                  <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
                  Rotate token
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-border-strong px-3 py-1.5 text-xs text-muted transition-colors hover:border-ink hover:text-ink"
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </button>
              </div>
            </header>

            {/* Appearance (Day / Night) */}
            <section className="grid gap-8 border-b border-border pb-10 md:grid-cols-[240px_1fr]">
              <div>
                <h2 className="text-sm font-semibold text-ink">Appearance</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Switches both the interface theme and the orbital Earth between sunlit day and
                  NASA night lights.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-[4px] border px-3.5 py-2 text-xs font-medium transition-colors",
                    theme === "light"
                      ? "border-ink bg-ink text-canvas"
                      : "border-border-strong text-body hover:border-ink hover:text-ink",
                  )}
                >
                  <Sun className="size-3.5" />
                  Day mode
                </button>
                <button
                  type="button"
                  onClick={() => setTheme("dark")}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-[4px] border px-3.5 py-2 text-xs font-medium transition-colors",
                    theme === "dark"
                      ? "border-ink bg-ink text-canvas"
                      : "border-border-strong text-body hover:border-ink hover:text-ink",
                  )}
                >
                  <Moon className="size-3.5" />
                  Night mode
                </button>
              </div>
            </section>

            {/* Credentials */}
            <section className="grid gap-8 border-b border-border pb-10 md:grid-cols-[240px_1fr]">
              <div>
                <h2 className="text-sm font-semibold text-ink">Profile &amp; credentials</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Update your email or change your password via{" "}
                  <code className="font-mono text-[11px] text-ink">
                    PUT /users/{session.userId}
                  </code>
                  .
                </p>
              </div>

              <form onSubmit={handleUpdate} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="profile-email" className="block text-xs font-medium text-ink">
                    Email address
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-[4px] border border-border-strong bg-surface-solid px-3 py-2 text-xs text-ink focus:border-ink focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-password" className="block text-xs font-medium text-ink">
                    New password (optional)
                  </label>
                  <input
                    id="profile-password"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className="w-full rounded-[4px] border border-border-strong bg-surface-solid px-3 py-2 text-xs text-ink placeholder:text-muted/75 focus:border-ink focus:outline-none"
                  />
                </div>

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
                  className="cursor-pointer rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </form>
            </section>

            {/* Deactivate */}
            <section className="grid gap-8 md:grid-cols-[240px_1fr]">
              <div>
                <h2 className="text-sm font-semibold text-ink">Deactivate account</h2>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Soft-deletes your user record (
                  <code className="font-mono text-[11px] text-ink">
                    DELETE /users/{session.userId}
                  </code>
                  ) and revokes active sessions.
                </p>
              </div>

              <div>
                {confirmDelete ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="text-crimson-ink">Confirm account deactivation?</span>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      className="cursor-pointer rounded-[4px] border border-crimson-ink px-3 py-1.5 font-medium text-crimson-ink transition-colors hover:bg-crimson-bg disabled:opacity-50"
                    >
                      {deleting ? "Deactivating…" : "Yes, deactivate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="cursor-pointer px-2 py-1.5 text-muted hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-crimson-border px-3.5 py-1.5 text-xs font-medium text-crimson-ink transition-colors hover:border-crimson-ink"
                  >
                    <Trash2 className="size-3.5" />
                    Deactivate account
                  </button>
                )}
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
