import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-card";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in or register for EgressMap analytics and administration.",
};

export default function LoginPage() {
  return <AuthCard />;
}
