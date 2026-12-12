"use client";

import { ArrowLeft, LogOut, RefreshCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Starfield } from "@/components/globe/starfield";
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
    <main className="relative min-h-[calc(100dvh-68px)] overflow-hidden bg-canvas">
      <Starfield density={120} className="opacity-45" />

      <div className="relative z-10 mx-auto max-w-[640px] px-6 pt-10 pb-24">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 font-mono text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          Back to analytics
        </Link>

        {!session ? (
          <section className="mt-10 space-y-4 border-t border-white/10 pt-8">
            <h1 className="text-2xl font-medium tracking-[-0.03em] text-ink">No active session</h1>
            <p className="text-sm text-muted">
              Sign in to manage your profile, rotate JWT session tokens, or access role-protected
              controls.
            </p>
            <div className="pt-2">
              <Link
                href="/login"
                className="inline-flex rounded-full bg-ink px-5 py-2.5 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90"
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
                <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                  Account · {session.userId}
                  {session.isPreview ? " · preview" : ""}
                </p>
                <h1 className="text-[1.9rem] leading-tight font-medium tracking-[-0.03em] text-ink">
                  {session.email}
                </h1>
                <p className="font-mono text-xs text-muted">
                  Role:{" "}
                  <span
                    className={cn(
                      "uppercase",
                      session.role === "admin" ? "text-cobalt-ink" : "text-eu-ink",
                    )}
                  >
                    {session.role}
                  </span>{" "}
                  · Expires {new Date(session.expiresAt).toLocaleTimeString()}
                </p>
              </div>

              <div className="flex items-center gap-4 font-mono text-xs">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={handleRefreshToken}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-body transition-colors hover:text-ink disabled:opacity-40"
                >
                  <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
                  Rotate token
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-muted transition-colors hover:text-ink"
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </button>
              </div>
            </header>

            {/* Update Profile Form (PUT /users/{user_id}) */}
            <section className="space-y-5">
              <div>
                <h2 className="text-base font-medium text-ink">Profile &amp; Credentials</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Update your email or rotate your password via{" "}
                  <code className="font-mono">PUT /users/{session.userId}</code>.
                </p>
              </div>

              <form onSubmit={handleUpdate} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-email"
                    className="block font-mono text-[11px] tracking-[0.06em] text-muted uppercase"
                  >
                    Email address
                  </label>
                  <input
                    id="profile-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-white/12 bg-black/35 px-3.5 py-2.5 text-sm text-ink focus:border-white/40 focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-password"
                    className="block font-mono text-[11px] tracking-[0.06em] text-muted uppercase"
                  >
                    New password (optional)
                  </label>
                  <input
                    id="profile-password"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave blank to keep current password"
                    className="w-full rounded-lg border border-white/12 bg-black/35 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 focus:border-white/40 focus:outline-none"
                  />
                </div>

                {feedback ? (
                  <p
                    role={feedback.isError ? "alert" : "status"}
                    className={cn(
                      "font-mono text-xs",
                      feedback.isError ? "text-crimson-ink" : "text-eu-ink",
                    )}
                  >
                    {feedback.text}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={saving}
                  className="cursor-pointer rounded-full bg-ink px-5 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  {saving ? "Saving…" : "Save changes"}
                </button>
              </form>
            </section>

            {/* Soft Delete Account (DELETE /users/{user_id}) */}
            <section className="space-y-3 border-t border-white/10 pt-8">
              <h2 className="text-base font-medium text-ink">Deactivate account</h2>
              <p className="text-xs text-muted">
                Soft-deletes your user record (
                <code className="font-mono">DELETE /users/{session.userId}</code>) and revokes
                active sessions.
              </p>

              {confirmDelete ? (
                <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-xs">
                  <span className="text-crimson-ink">Confirm account deactivation?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="cursor-pointer font-semibold text-crimson-ink hover:underline disabled:opacity-50"
                  >
                    {deleting ? "Deactivating…" : "Yes, deactivate"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="cursor-pointer text-muted hover:text-ink"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 pt-1 font-mono text-xs text-crimson-ink transition-opacity hover:opacity-80"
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
