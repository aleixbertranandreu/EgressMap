"use client";

import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { BrandMark } from "@/components/ui/brand-logo";
import {
  AuthError,
  enterPreviewSession,
  loginWithPassword,
  registerWithPassword,
} from "@/lib/api/auth";
import { logoutSession } from "@/lib/api/client";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

export function AuthCard() {
  const router = useRouter();
  const session = useAuthSession();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [apiOffline, setApiOffline] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  function switchMode(nextMode: "login" | "register") {
    setMode(nextMode);
    setStatusMessage(null);
    setIsError(false);
    setApiOffline(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setIsError(false);
    setApiOffline(false);

    if (mode === "register") {
      if (!hasMinLength) {
        setIsError(true);
        setStatusMessage("Password must be at least 8 characters long.");
        return;
      }
      if (!passwordsMatch) {
        setIsError(true);
        setStatusMessage("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        const nextSession = await loginWithPassword(email.trim(), password);
        router.push(nextSession.role === "admin" ? "/admin" : "/dashboard");
        return;
      }

      const result = await registerWithPassword(email.trim(), password);
      if (result.session) {
        router.push("/dashboard");
        return;
      }

      setMode("login");
      setPassword("");
      setConfirmPassword("");
      setStatusMessage("Account created. Sign in to continue.");
    } catch (err) {
      setIsError(true);
      if (err instanceof AuthError) {
        setStatusMessage(err.message);
      } else {
        setApiOffline(true);
        setStatusMessage("Backend API is currently unreachable on port 8000.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handlePreviewEntry(role: "user" | "admin") {
    enterPreviewSession(role);
    router.push(role === "admin" ? "/admin" : "/dashboard");
  }

  return (
    <main className="relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-canvas px-6 pt-20 pb-12">
      {/* Hypnotic slowly orbiting Earth in deep space */}
      <OrbitalGlobeDynamic
        initialCenter={[14, 28]}
        initialZoom={1.72}
        autoRotate
        orbitSpeedDegPerSec={0.45}
        interactive={false}
        showAttribution={false}
        className="pointer-events-none absolute inset-0 size-full"
      />

      {/* Serene atmospheric vignette so the form floats effortlessly over Earth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(circle_at_50%_48%,rgba(3,6,12,0.48)_0%,rgba(3,6,12,0.78)_62%,rgba(3,6,12,0.92)_100%)]"
      />

      {/* Minimalist floating auth surface */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="relative z-20 w-full max-w-[400px] rounded-2xl border border-white/12 bg-[#040812]/70 px-8 py-8 backdrop-blur-xl"
      >
        {session ? (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
                Active Session
              </p>
              <h1 className="text-2xl font-medium tracking-[-0.03em] text-ink">{session.email}</h1>
              <p className="font-mono text-xs text-muted">
                Role:{" "}
                <span className={session.role === "admin" ? "text-cobalt-ink" : "text-eu-ink"}>
                  {session.role}
                </span>
                {session.isPreview ? " · preview mode" : ""}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <Link
                href={session.role === "admin" ? "/admin" : "/dashboard"}
                className="inline-flex items-center justify-center gap-2 rounded-full bg-ink py-2.5 text-[13px] font-medium text-[#03060c] transition-opacity hover:opacity-90"
              >
                Continue to {session.role === "admin" ? "Admin" : "Analytics"}
                <ArrowRight className="size-3.5" />
              </Link>
              <Link
                href="/account"
                className="inline-flex items-center justify-center rounded-full border border-white/15 py-2.5 text-[13px] font-medium text-ink transition-colors hover:border-white/35"
              >
                Account settings
              </Link>
              <button
                type="button"
                onClick={() => {
                  void logoutSession();
                }}
                className="mt-1 cursor-pointer text-center font-mono text-xs text-muted transition-colors hover:text-ink"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <>
            <header className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <BrandMark className="size-5" />
                  <p className="font-mono text-[10.5px] tracking-[0.16em] text-muted uppercase">
                    EgressMap Access
                  </p>
                </div>
                <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.03em] text-ink">
                  {mode === "login" ? "Welcome back" : "Create account"}
                </h1>
              </div>

              <div
                role="tablist"
                aria-label="Authentication mode"
                className="flex gap-6 border-b border-white/10"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={mode === "login"}
                  onClick={() => switchMode("login")}
                  className={cn(
                    "-mb-px cursor-pointer border-b-2 pb-2.5 text-sm font-medium transition-colors",
                    mode === "login"
                      ? "border-ink text-ink"
                      : "border-transparent text-muted hover:text-body",
                  )}
                >
                  Sign in
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={mode === "register"}
                  onClick={() => switchMode("register")}
                  className={cn(
                    "-mb-px cursor-pointer border-b-2 pb-2.5 text-sm font-medium transition-colors",
                    mode === "register"
                      ? "border-ink text-ink"
                      : "border-transparent text-muted hover:text-body",
                  )}
                >
                  Register
                </button>
              </div>
            </header>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email"
                  className="block font-mono text-[11px] tracking-[0.06em] text-muted uppercase"
                >
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@domain.eu"
                  className="w-full rounded-lg border border-white/12 bg-black/35 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 transition-colors focus:border-white/40 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block font-mono text-[11px] tracking-[0.06em] text-muted uppercase"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={8}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-lg border border-white/12 bg-black/35 py-2.5 pr-10 pl-3.5 text-sm text-ink placeholder:text-muted/60 transition-colors focus:border-white/40 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-muted transition-colors hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {mode === "register" ? (
                <>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="auth-confirm-password"
                      className="block font-mono text-[11px] tracking-[0.06em] text-muted uppercase"
                    >
                      Confirm password
                    </label>
                    <input
                      id="auth-confirm-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full rounded-lg border border-white/12 bg-black/35 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/60 transition-colors focus:border-white/40 focus:outline-none"
                    />
                  </div>

                  <ul className="space-y-1 pt-0.5 font-mono text-[11px]">
                    <li
                      className={cn(
                        "flex items-center gap-2 transition-colors",
                        hasMinLength ? "text-eu-ink" : "text-muted/75",
                      )}
                    >
                      <Check className="size-3" />
                      At least 8 characters
                    </li>
                    <li
                      className={cn(
                        "flex items-center gap-2 transition-colors",
                        hasNumber ? "text-eu-ink" : "text-muted/75",
                      )}
                    >
                      <Check className="size-3" />
                      Includes a number
                    </li>
                    <li
                      className={cn(
                        "flex items-center gap-2 transition-colors",
                        passwordsMatch ? "text-eu-ink" : "text-muted/75",
                      )}
                    >
                      <Check className="size-3" />
                      Passwords match
                    </li>
                  </ul>
                </>
              ) : null}

              {statusMessage ? (
                <p
                  role={isError ? "alert" : "status"}
                  className={cn("font-mono text-xs", isError ? "text-crimson-ink" : "text-eu-ink")}
                >
                  {statusMessage}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-ink py-2.5 text-[13px] font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? "Authenticating…" : mode === "login" ? "Sign in" : "Create account"}
                {!submitting ? <ArrowRight className="size-3.5" /> : null}
              </button>
            </form>

            {/* Quiet preview entry for testing auth/RBAC before FastAPI is running */}
            <div className="mt-6 border-t border-white/8 pt-4 text-center">
              <p className="font-mono text-[10.5px] text-muted/80">
                {apiOffline ? "Try offline preview session:" : "Preview without backend:"}
              </p>
              <div className="mt-2 flex items-center justify-center gap-4 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => handlePreviewEntry("user")}
                  className="cursor-pointer text-body transition-colors hover:text-ink"
                >
                  Enter as User
                </button>
                <span aria-hidden="true" className="text-white/15">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => handlePreviewEntry("admin")}
                  className="cursor-pointer text-cobalt-ink transition-opacity hover:opacity-80"
                >
                  Enter as Admin
                </button>
              </div>
            </div>
          </>
        )}
      </motion.section>
    </main>
  );
}
