"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { Segmented } from "@/components/ui/segmented";
import { AuthError, loginWithPassword, registerWithPassword } from "@/lib/api/auth";
import { logoutSession } from "@/lib/api/client";
import { useAnalyticsDomains } from "@/lib/api/hooks";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

const LOGIN_CENTER: [number, number] = [10, 44];
type Mode = "login" | "register";

/** Only same-site relative paths are honoured as a post-login destination. */
function nextPath(fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const next = new URLSearchParams(window.location.search).get("next");
  return next?.startsWith("/") && !next.startsWith("//") ? next : fallback;
}

const inputClass =
  "mt-1.5 block w-full rounded-[8px] border border-border bg-subtle px-3 py-2.5 text-[13px] text-ink placeholder:text-muted focus:border-border-strong focus:outline-none";

export function AuthCard() {
  const router = useRouter();
  const session = useAuthSession();

  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<{ error: boolean; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const checks = [
    { ok: password.length >= 8, label: "8 characters or more" },
    { ok: /\d/.test(password), label: "a number" },
    { ok: password.length > 0 && password === confirmPassword, label: "both passwords match" },
  ];

  function switchMode(next: Mode) {
    setMode(next);
    setStatus(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    if (mode === "register") {
      if (password.length < 8) {
        setStatus({ error: true, text: "The password needs at least 8 characters." });
        return;
      }
      if (password !== confirmPassword) {
        setStatus({ error: true, text: "The two passwords do not match." });
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        const next = await loginWithPassword(email.trim(), password);
        router.push(nextPath(next.role === "admin" ? "/admin" : "/ranking"));
        return;
      }
      const result = await registerWithPassword(email.trim(), password);
      if (result.session) {
        router.push(nextPath("/ranking"));
        return;
      }
      setMode("login");
      setPassword("");
      setConfirmPassword("");
      setStatus({ error: false, text: "Account created. Sign in to continue." });
    } catch (err) {
      setStatus({
        error: true,
        text:
          err instanceof AuthError
            ? err.message
            : "The EgressMap API is unreachable. Try again in a moment.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <section className="flex min-h-dvh flex-col px-6 pt-12 sm:px-12 lg:px-16">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="my-auto w-full max-w-[380px] self-center py-16"
        >
          {session ? (
            <SignedIn email={session.email} role={session.role} />
          ) : (
            <>
              <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">
                {mode === "login" ? "Sign in to EgressMap" : "Create an account"}
              </h1>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
                {mode === "login"
                  ? "Trace any site without the free-trial limit."
                  : "An account lifts the free-trial limit on live scans. Only an email and a password are needed."}
              </p>

              <Segmented
                label="Sign in or create an account"
                value={mode}
                options={[
                  { value: "login", label: "Sign in" },
                  { value: "register", label: "Create account" },
                ]}
                onChange={switchMode}
                className="mt-6"
              />

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <label className="block">
                  <span className="text-xs font-medium text-body">Email</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@domain.eu"
                    className={inputClass}
                  />
                </label>

                <div>
                  <div className="flex items-baseline justify-between">
                    <label htmlFor="auth-password" className="text-xs font-medium text-body">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-pressed={showPassword}
                      className="cursor-pointer text-[11px] font-medium text-muted hover:text-ink"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "register" ? 8 : undefined}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>

                {mode === "register" ? (
                  <>
                    <label className="block">
                      <span className="text-xs font-medium text-body">Repeat the password</span>
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        className={inputClass}
                      />
                    </label>
                    <ul aria-label="Password requirements" className="space-y-1 text-[11.5px]">
                      {checks.map((check) => (
                        <li
                          key={check.label}
                          className={cn(
                            "flex items-center gap-2 transition-colors",
                            check.ok ? "text-eu-ink" : "text-muted",
                          )}
                        >
                          <span
                            aria-hidden="true"
                            className={cn(
                              "size-1.5 rounded-full transition-colors",
                              check.ok ? "bg-eu-ink" : "bg-border-strong",
                            )}
                          />
                          {check.label}
                          <span className="sr-only">{check.ok ? "(met)" : "(not met)"}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}

                {status ? (
                  <p
                    role={status.error ? "alert" : "status"}
                    className={cn(
                      "text-xs leading-relaxed",
                      status.error ? "text-crimson-ink" : "text-eu-ink",
                    )}
                  >
                    {status.text}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full cursor-pointer rounded-[8px] bg-ink py-2.5 text-[13px] font-medium text-canvas transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
                >
                  {submitting ? "One moment" : mode === "login" ? "Sign in" : "Create account"}
                </button>
              </form>

              <p className="mt-6 text-[11.5px] leading-relaxed text-muted">
                Passwords are hashed with Argon2 and sessions use short-lived rotating tokens. The{" "}
                <Link
                  href="/ranking"
                  className="text-body underline underline-offset-4 hover:text-ink"
                >
                  ranking
                </Link>{" "}
                and Orbit work without an account.
              </p>
            </>
          )}
        </motion.div>
      </section>

      <GlobePanel />
    </main>
  );
}

function SignedIn({ email, role }: { email: string; role: "user" | "admin" }) {
  return (
    <div>
      <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">You are signed in</h1>
      <p className="mt-1.5 truncate font-mono text-[13px] text-body">{email}</p>
      <p
        className={cn(
          "mt-0.5 text-xs capitalize",
          role === "admin" ? "text-cobalt-ink" : "text-muted",
        )}
      >
        {role}
      </p>
      <div className="mt-6 flex flex-col gap-2">
        <Link
          href={role === "admin" ? "/admin" : "/ranking"}
          className="rounded-[8px] bg-ink py-2.5 text-center text-[13px] font-medium text-canvas transition-opacity hover:opacity-90"
        >
          {role === "admin" ? "Open Admin" : "Open the ranking"}
        </Link>
        <Link
          href="/account"
          className="rounded-[8px] border border-border-strong py-2.5 text-center text-[13px] font-medium text-ink transition-colors hover:bg-subtle"
        >
          Account settings
        </Link>
        <button
          type="button"
          onClick={() => void logoutSession()}
          className="mt-1 cursor-pointer text-xs text-muted hover:text-ink"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

/** The globe, captioned with one live figure from the ranking. */
function GlobePanel() {
  const domains = useAnalyticsDomains(100);
  const scored = (domains.data ?? []).filter((r) => r.score !== null);
  const usOwned = scored.filter((r) => r.cloudActExposed).length;

  return (
    <aside className="relative hidden overflow-hidden border-l border-border lg:block">
      <OrbitalGlobeDynamic
        initialCenter={LOGIN_CENTER}
        initialZoom={1.9}
        autoRotate
        orbitSpeedDegPerSec={0.4}
        interactive={false}
        showAttribution={false}
        showCelestialBody
        interactiveCelestial
        className="absolute inset-0 size-full"
      />
      {scored.length > 0 ? (
        <Link
          href="/ranking"
          className="absolute bottom-6 left-6 z-20 block max-w-[340px] rounded-[8px] border border-border-strong bg-canvas/95 px-4 py-3 transition-colors hover:border-ink/40"
        >
          <span className="block font-mono text-[18px] font-medium text-ink tabular-nums">
            {usOwned} / {scored.length}
          </span>
          <span className="mt-0.5 block text-xs leading-relaxed text-muted">
            European sites we measured contact a US-owned company before the visitor consents.
          </span>
        </Link>
      ) : null}
    </aside>
  );
}
