import type { Metadata } from "next";
import { AccountView } from "@/components/auth/account-view";

export const metadata: Metadata = {
  title: "Account",
  description: "Manage your EgressMap profile, JWT session tokens, and account status.",
};

export default function AccountPage() {
  return <AccountView />;
}
