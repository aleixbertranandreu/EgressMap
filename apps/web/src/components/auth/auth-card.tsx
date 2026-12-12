"use client";

import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { BrandMark } from "@/components/ui/brand-logo";
import { AuthError, loginWithPassword, registerWithPassword } from "@/lib/api/auth";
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
  const [submitting, setSubmitting] = useState(false);

  const hasMinLength = password.length >= 8;
  const hasNumber = /\d/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  function switchMode(nextMode: "login" | "register") {
    setMode(nextMode);
    setStatusMessage(null);
    setIsError(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatusMessage(null);
    setIsError(false);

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
        setStatusMessage("The EgressMap API is unreachable. Try again in a moment.");
      }
    } finally {
      setSubmitting(false);
    }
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

      {/* Atmospheric vignette keeping contrast crisp over Earth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(circle_at_50%_48%,rgba(5,7,12,0.52)_0%,rgba(5,7,12,0.8)_62%,rgba(5,7,12,0.94)_100%)]"
      />

      {/* Architectural Auth Panel */}
      <motion.section
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
        className="relative z-20 w-full max-w-[392px] rounded-lg border border-white/12 bg-[#060911]/86 px-7 py-7 backdrop-blur-md"
      >
        {session ? (
          <div className="space-y-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-xs text-muted">
                <BrandMark className="size-4" />
                <span>Signed in</span>
              </div>
              <h1 className="truncate font-mono text-base font-medium text-ink">{session.email}</h1>
              <p className="text-xs text-muted">
                Role{" "}
                <span
                  className={cn(
                    "font-medium capitalize",
                    session.role === "admin" ? "text-cobalt-ink" : "text-eu-ink",
                  )}
                >
                  {session.role}
                </span>
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Link
                href={session.role === "admin" ? "/admin" : "/dashboard"}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-ink py-2.5 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90"
              >
                Continue to {session.role === "admin" ? "Admin" : "Analytics"}
                <ArrowRight className="size-3.5" />
              </Link>
              <Link
                href="/account"
                className="inline-flex items-center justify-center rounded-md border border-white/14 py-2.5 text-xs font-medium text-ink transition-colors hover:border-white/30"
              >
                Account settings
              </Link>
              <button
                type="button"
                onClick={() => {
                  void logoutSession();
                }}
                className="mt-1 cursor-pointer text-center text-xs text-muted transition-colors hover:text-ink"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <>
            <header className="space-y-5">
              <div className="space-y-2">
                <BrandMark className="size-5" />
                <h1 className="text-[1.6rem] leading-tight font-medium tracking-[-0.03em] text-ink">
                  {mode === "login" ? "Sign in to EgressMap" : "Create your account"}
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
                    "-mb-px cursor-pointer border-b-2 pb-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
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
                    "-mb-px cursor-pointer border-b-2 pb-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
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
                <label htmlFor="auth-email" className="block text-xs font-medium text-body">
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
                  className="w-full rounded-md border border-white/12 bg-[#05070c]/85 px-3 py-2 text-sm text-ink placeholder:text-muted/60 transition-colors focus:border-white/35 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="auth-password" className="block text-xs font-medium text-body">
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
                    className="w-full rounded-md border border-white/12 bg-[#05070c]/85 py-2 pr-10 pl-3 text-sm text-ink placeholder:text-muted/60 transition-colors focus:border-white/35 focus:outline-none"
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
                      className="block text-xs font-medium text-body"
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
                      className="w-full rounded-md border border-white/12 bg-[#05070c]/85 px-3 py-2 text-sm text-ink placeholder:text-muted/60 transition-colors focus:border-white/35 focus:outline-none"
                    />
                  </div>

                  <ul className="space-y-1 pt-0.5 text-xs">
                    <li
                      className={cn(
                        "flex items-center gap-2 transition-colors",
                        hasMinLength ? "text-eu-ink" : "text-muted/80",
                      )}
                    >
                      <Check className="size-3.5" />
                      At least 8 characters
                    </li>
                    <li
                      className={cn(
                        "flex items-center gap-2 transition-colors",
                        hasNumber ? "text-eu-ink" : "text-muted/80",
                      )}
                    >
                      <Check className="size-3.5" />
                      Includes a number
                    </li>
                    <li
                      className={cn(
                        "flex items-center gap-2 transition-colors",
                        passwordsMatch ? "text-eu-ink" : "text-muted/80",
                      )}
                    >
                      <Check className="size-3.5" />
                      Passwords match
                    </li>
                  </ul>
                </>
              ) : null}

              {statusMessage ? (
                <p
                  role={isError ? "alert" : "status"}
                  className={cn(
                    "text-xs leading-relaxed",
                    isError ? "text-crimson-ink" : "text-eu-ink",
                  )}
                >
                  {statusMessage}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-ink py-2.5 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Authenticating…" : mode === "login" ? "Sign in" : "Create account"}
                {!submitting ? <ArrowRight className="size-3.5" /> : null}
              </button>
            </form>
          </>
        )}
      </motion.section>
    </main>
  );
}
