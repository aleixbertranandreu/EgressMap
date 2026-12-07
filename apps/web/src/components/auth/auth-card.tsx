"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Starfield } from "@/components/globe/starfield";
import { fetchApiJson, setStoredTokens } from "@/lib/api/client";
import { cn } from "@/lib/utils";

export function AuthCard() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setStatusMessage(null);
    setIsError(false);

    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const payload = await fetchApiJson<{ access_token?: string; refresh_token?: string }>(
        endpoint,
        {
          method: "POST",
          body: JSON.stringify({ email, password }),
        },
      );

      if (payload.access_token) {
        setStoredTokens(payload.access_token, payload.refresh_token, email);
        router.push("/dashboard");
        return;
      }

      setStatusMessage("Account created. You can now sign in.");
      setMode("login");
    } catch {
      setIsError(true);
      setStatusMessage(
        mode === "login"
          ? "Invalid credentials or FastAPI auth service offline (POST /auth/login)."
          : "Could not register — ensure FastAPI backend is running on port 8000.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-[calc(100dvh-68px)] items-center justify-center overflow-hidden px-6 py-12">
      <Starfield density={180} />

      <div className="relative z-10 w-full max-w-md rounded-2xl border border-border-strong bg-surface p-7 backdrop-blur-md">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-4">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              Module B1 · JWT Access + Refresh
            </p>
            <h1 className="mt-1 font-serif text-3xl font-normal text-ink">
              {mode === "login" ? "Welcome back" : "Create an account"}
            </h1>
          </div>

          <div className="inline-flex rounded-full border border-border-strong bg-canvas/80 p-1">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 font-mono text-[11px]",
                mode === "login" ? "bg-white/15 text-ink" : "text-muted hover:text-ink",
              )}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 font-mono text-[11px]",
                mode === "register" ? "bg-white/15 text-ink" : "text-muted hover:text-ink",
              )}
            >
              Register
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="auth-email"
              className="block font-mono text-[11px] tracking-[0.08em] text-muted uppercase"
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
              placeholder="bru@egressmap.local"
              className="w-full rounded-lg border border-border-strong bg-canvas/75 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-white/40 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="auth-password"
              className="block font-mono text-[11px] tracking-[0.08em] text-muted uppercase"
            >
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              required
              minLength={8}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-lg border border-border-strong bg-canvas/75 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-white/40 focus:outline-none"
            />
          </div>

          {statusMessage ? (
            <p
              role={isError ? "alert" : "status"}
              className={cn(
                "rounded-lg border px-3 py-2 font-mono text-xs",
                isError
                  ? "border-crimson-ink/30 bg-crimson-bg text-crimson-ink"
                  : "border-eu-ink/30 bg-eu-bg text-eu-ink",
              )}
            >
              {statusMessage}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="w-full cursor-pointer rounded-full bg-ink py-2.5 text-[13px] font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {submitting
              ? "Authenticating…"
              : mode === "login"
                ? "Sign in to EgressMap"
                : "Register account"}
          </button>
        </form>
      </div>
    </main>
  );
}
