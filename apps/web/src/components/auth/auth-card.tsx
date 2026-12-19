"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Kicker, Segmented } from "@/components/atlas/atlas-kit";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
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
  "mt-1.5 block w-full border-0 border-b border-border-strong bg-transparent px-0 py-2 text-[15px] text-ink placeholder:text-muted/60 transition-colors focus:border-ink focus:outline-none";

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
        router.push(nextPath(next.role === "admin" ? "/admin" : "/atlas"));
        return;
      }
      const result = await registerWithPassword(email.trim(), password);
      if (result.session) {
        router.push(nextPath("/atlas"));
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
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <section className="flex min-h-dvh flex-col justify-between px-6 pt-24 pb-8 sm:px-12 lg:px-16 xl:px-24">
        <Kicker className="border-b border-ink pb-3 text-ink">
          EgressMap <span className="mx-1.5 text-muted">/</span> Account
        </Kicker>

        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className="w-full max-w-[420px] py-12"
        >
          {session ? (
            <SignedIn email={session.email} role={session.role} />
          ) : (
            <>
              <h1 className="font-serif text-[46px] leading-[1] tracking-[-0.02em] text-ink sm:text-[54px]">
                {mode === "login" ? (
                  <>
                    Welcome <em>back.</em>
                  </>
                ) : (
                  <>
                    Follow the <em>data.</em>
                  </>
                )}
              </h1>
              <p className="mt-4 text-[15px] leading-relaxed text-body">
                {mode === "login"
                  ? "Sign in to trace any site without the free-trial limit and keep reading the Atlas."
                  : "An account lifts the free-trial limit on live scans. It takes an email and a password, nothing else."}
              </p>

              <Segmented
                label="Sign in or register"
                value={mode}
                options={[
                  { value: "login", label: "Sign in" },
                  { value: "register", label: "Create account" },
                ]}
                onChange={switchMode}
                className="mt-8"
              />

              <form onSubmit={handleSubmit} className="mt-6 space-y-6" noValidate={false}>
                <label className="block">
                  <span className="text-[12.5px] text-muted">Email</span>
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
                  <label className="block">
                    <span className="flex items-baseline justify-between text-[12.5px] text-muted">
                      Password
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-pressed={showPassword}
                        className="cursor-pointer text-[12px] text-muted underline-offset-4 hover:text-ink hover:underline"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </span>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={mode === "register" ? 8 : undefined}
                      autoComplete={mode === "login" ? "current-password" : "new-password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputClass}
                    />
                  </label>
                </div>

                {mode === "register" ? (
                  <>
                    <label className="block">
                      <span className="text-[12.5px] text-muted">Repeat the password</span>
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
                    <ul
                      aria-label="Password requirements"
                      className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]"
                    >
                      {checks.map((check) => (
                        <li
                          key={check.label}
                          className={cn(
                            "inline-flex items-center gap-1.5 transition-colors",
                            check.ok ? "text-eu-ink" : "text-muted",
                          )}
                        >
                          <span aria-hidden="true">{check.ok ? "✓" : "·"}</span>
                          {check.label}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}

                {status ? (
                  <p
                    role={status.error ? "alert" : "status"}
                    className={cn(
                      "border-l-2 pl-3 text-[13.5px] leading-relaxed",
                      status.error
                        ? "border-crimson-ink text-crimson-ink"
                        : "border-eu-ink text-eu-ink",
                    )}
                  >
                    {status.text}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={submitting}
                  className="group inline-flex w-full cursor-pointer items-center justify-between bg-ink px-4 py-3 text-[14px] font-medium text-canvas transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
                >
                  {submitting ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}
                  <span
                    aria-hidden="true"
                    className="transition-transform group-hover:translate-x-0.5"
                  >
                    →
                  </span>
                </button>
              </form>
            </>
          )}
        </motion.div>

        <p className="text-[12px] leading-relaxed text-muted">
          Passwords are hashed with Argon2. Sessions use short-lived tokens that rotate.{" "}
          <Link
            href="/atlas"
            className="text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
          >
            Read the Atlas without an account
          </Link>
          .
        </p>
      </section>

      <GlobePanel />
    </main>
  );
}

function SignedIn({ email, role }: { email: string; role: "user" | "admin" }) {
  return (
    <div>
      <h1 className="font-serif text-[46px] leading-[1] tracking-[-0.02em] text-ink">
        You are <em>signed in.</em>
      </h1>
      <dl className="mt-8 grid grid-cols-[5rem_minmax(0,1fr)] gap-y-2 border-y border-border py-4 text-[14px]">
        <dt className="text-muted">Account</dt>
        <dd className="truncate font-mono text-[13px] text-ink">{email}</dd>
        <dt className="text-muted">Role</dt>
        <dd className={cn("capitalize", role === "admin" ? "text-cobalt-ink" : "text-ink")}>
          {role}
        </dd>
      </dl>
      <div className="mt-8 flex flex-wrap items-center gap-5">
        <Link
          href={role === "admin" ? "/admin" : "/atlas"}
          className="bg-ink px-4 py-2.5 text-[13px] font-medium text-canvas transition-opacity hover:opacity-85"
        >
          Continue to {role === "admin" ? "the control room" : "the Atlas"} →
        </Link>
        <Link
          href="/account"
          className="text-[13px] text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
        >
          Account settings
        </Link>
        <button
          type="button"
          onClick={() => void logoutSession()}
          className="cursor-pointer text-[13px] text-muted hover:text-ink"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

/** The globe as a plate, captioned with one live finding from the Atlas. */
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
        <figure className="absolute bottom-8 left-8 z-20 max-w-[400px] border border-border-strong bg-canvas px-5 py-4">
          <figcaption className="text-[13.5px] leading-relaxed text-ink">
            <span className="font-serif text-[22px] leading-none tabular-nums">
              {usOwned} of {scored.length}
            </span>{" "}
            European sites we measured talk to a US-owned company before you click anything.{" "}
            <Link
              href="/atlas"
              className="underline decoration-border-strong underline-offset-4 hover:decoration-ink"
            >
              Read why
            </Link>
          </figcaption>
        </figure>
      ) : null}
    </aside>
  );
}
