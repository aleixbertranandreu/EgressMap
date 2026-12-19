"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { Kicker, Segmented } from "@/components/atlas/atlas-kit";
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

  const field =
    "mt-1.5 block w-full border-0 border-b border-border-strong bg-transparent px-0 py-2 text-[15px] text-ink placeholder:text-muted/60 focus:border-ink focus:outline-none";
  const linkButton =
    "cursor-pointer text-[13px] text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-40";

  if (!session) {
    return (
      <main className="min-h-dvh bg-canvas">
        <div className="mx-auto max-w-[720px] px-5 pt-32 pb-24 sm:px-8">
          <Kicker className="border-b border-ink pb-3 text-ink">EgressMap / Account</Kicker>
          <h1 className="mt-8 font-serif text-[44px] leading-[1.02] text-ink">
            Nobody is signed in.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-body">
            Sign in to manage your email, password and session.
          </p>
          <Link
            href="/login?next=/account"
            className="mt-8 inline-flex bg-ink px-4 py-2.5 text-[13px] font-medium text-canvas hover:opacity-85"
          >
            Sign in →
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-canvas pb-24">
      <div className="mx-auto max-w-[1080px] px-5 pt-20 sm:px-8 lg:pt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-ink pb-3">
          <Kicker className="text-ink">
            EgressMap <span className="mx-1.5 text-muted">/</span> Account
          </Kicker>
          <Link href="/atlas" className="text-[12.5px] text-muted hover:text-ink">
            ← Back to the Atlas
          </Link>
        </div>

        <header className="grid gap-x-14 gap-y-6 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:items-end">
          <div className="min-w-0">
            <h1 className="font-serif text-[44px] leading-[1] tracking-[-0.02em] text-ink sm:text-[56px]">
              Your account
            </h1>
            <p className="mt-3 truncate font-mono text-[14px] text-body">{session.email}</p>
          </div>
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-1.5 border-t border-border pt-3 text-[13px]">
            <dt className="text-muted">Role</dt>
            <dd
              className={cn(
                "capitalize",
                session.role === "admin" ? "text-cobalt-ink" : "text-ink",
              )}
            >
              {session.role}
            </dd>
            <dt className="text-muted">Access token</dt>
            <dd className="font-mono text-[12px] text-ink tabular-nums">
              valid until{" "}
              {new Date(session.expiresAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </dd>
            <dt className="text-muted">User ID</dt>
            <dd className="truncate font-mono text-[11.5px] text-muted" title={session.userId}>
              {session.userId}
            </dd>
          </dl>
        </header>

        <Row
          number="01"
          title="Profile"
          text="Change the email you sign in with, or set a new password."
        >
          <form onSubmit={handleUpdate} className="max-w-[460px] space-y-6">
            <label className="block">
              <span className="text-[12.5px] text-muted">Email</span>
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
              <span className="text-[12.5px] text-muted">
                New password · leave blank to keep it
              </span>
              <input
                type="password"
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={field}
              />
            </label>
            {feedback ? (
              <p
                role={feedback.isError ? "alert" : "status"}
                className={cn(
                  "border-l-2 pl-3 text-[13.5px]",
                  feedback.isError
                    ? "border-crimson-ink text-crimson-ink"
                    : "border-eu-ink text-eu-ink",
                )}
              >
                {feedback.text}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={saving}
              className="cursor-pointer bg-ink px-4 py-2.5 text-[13px] font-medium text-canvas transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
          </form>
        </Row>

        <Row
          number="02"
          title="Appearance"
          text="Day or night. It also switches the globe between sunlight and city lights."
        >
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

        <Row
          number="03"
          title="Session"
          text="Rotate your refresh token now, or sign out of this browser."
        >
          <div className="flex flex-wrap items-center gap-6">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefreshToken}
              className={linkButton}
            >
              {refreshing ? "Rotating…" : "Rotate session token"}
            </button>
            <button type="button" onClick={handleSignOut} className={linkButton}>
              Sign out
            </button>
          </div>
        </Row>

        <Row
          number="04"
          title="Close account"
          text="Deactivates the account and revokes every session at once. Your scans stay in the Atlas."
          danger
        >
          {confirmDelete ? (
            <div className="flex flex-wrap items-center gap-5 text-[13px]">
              <span className="text-crimson-ink">This cannot be undone from here.</span>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="cursor-pointer bg-crimson-ink px-3.5 py-2 font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? "Closing…" : "Close my account"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="cursor-pointer text-muted hover:text-ink"
              >
                Keep it
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="cursor-pointer text-[13px] text-crimson-ink underline decoration-crimson-ink/40 underline-offset-4 hover:decoration-crimson-ink"
            >
              Close account…
            </button>
          )}
        </Row>
      </div>
    </main>
  );
}

function Row({
  number,
  title,
  text,
  danger = false,
  children,
}: {
  number: string;
  title: string;
  text: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-x-14 gap-y-5 border-t border-border py-9 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)]">
      <div>
        <div className="flex items-baseline gap-3">
          <span className="font-serif text-[22px] leading-none text-ink/25 tabular-nums italic">
            {number}
          </span>
          <h2
            className={cn(
              "font-serif text-[26px] leading-tight",
              danger ? "text-crimson-ink" : "text-ink",
            )}
          >
            {title}
          </h2>
        </div>
        <p className="mt-2 text-[13.5px] leading-relaxed text-muted">{text}</p>
      </div>
      <div className="md:pt-1.5">{children}</div>
    </section>
  );
}
