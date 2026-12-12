"use client";

import { ArrowLeft, LogOut, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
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
    <main className="min-h-[calc(100dvh-56px)] bg-canvas">
      <div className="mx-auto max-w-[620px] px-6 pt-10 pb-24">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          Back to analytics
        </Link>

        {!session ? (
          <section className="mt-8 space-y-4 border-t border-white/10 pt-8">
            <h1 className="text-2xl font-medium tracking-[-0.03em] text-ink">No active session</h1>
            <p className="text-sm leading-relaxed text-muted">
              Sign in to manage your profile, rotate JWT session tokens, or access role-protected
              controls.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90"
              >
                Go to sign in
              </Link>
            </div>
          </section>
        ) : (
          <div className="mt-6 space-y-10">
            {/* Identity Header */}
            <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
              <div className="space-y-1.5">
                <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.03em] text-ink">
                  Account
                </h1>
                <p className="font-mono text-xs text-body">{session.email}</p>
                <p className="text-xs text-muted">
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

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={handleRefreshToken}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 px-3 py-1.5 text-xs text-body transition-colors hover:border-white/25 hover:text-ink disabled:opacity-40"
                >
                  <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
                  Rotate token
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 px-3 py-1.5 text-xs text-muted transition-colors hover:border-white/25 hover:text-ink"
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </button>
              </div>
            </header>

            {/* Update Profile Form */}
            <section className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Profile &amp; credentials</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Update your email or change your password via{" "}
                  <code className="font-mono text-[11px] text-body">
                    PUT /users/{session.userId}
                  </code>
                  .
                </p>
              </div>

              <form onSubmit={handleUpdate} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="profile-email" className="block text-xs font-medium text-body">
                    Email address
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-white/12 bg-surface-solid px-3 py-2 text-sm text-ink focus:border-white/35 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="profile-password" className="block text-xs font-medium text-body">
                    New password (optional)
                  </label>
                  <input
                    id="profile-password"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className="w-full rounded-md border border-white/12 bg-surface-solid px-3 py-2 text-sm text-ink placeholder:text-muted/60 focus:border-white/35 focus:outline-none"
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
                  className="cursor-pointer rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </form>
            </section>

            {/* Soft Delete Account */}
            <section className="space-y-3 border-t border-white/10 pt-8">
              <h2 className="text-base font-medium text-ink">Deactivate account</h2>
              <p className="text-xs leading-relaxed text-muted">
                Soft-deletes your user record (
                <code className="font-mono text-[11px] text-body">
                  DELETE /users/{session.userId}
                </code>
                ) and revokes active sessions.
              </p>

              {confirmDelete ? (
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                  <span className="text-crimson-ink">Confirm account deactivation?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="cursor-pointer rounded-md border border-crimson-ink/40 px-3 py-1.5 font-medium text-crimson-ink transition-colors hover:border-crimson-ink disabled:opacity-50"
                  >
                    {deleting ? "Deactivating…" : "Yes, deactivate"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="cursor-pointer px-2 py-1.5 text-muted transition-colors hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 pt-1 text-xs font-medium text-crimson-ink transition-opacity hover:opacity-80"
                >
                  <Trash2 className="size-3.5" />
                  Deactivate account
                </button>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
