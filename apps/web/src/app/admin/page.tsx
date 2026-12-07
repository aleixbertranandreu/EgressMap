import type { Metadata } from "next";
import { AdminControlPlane } from "@/components/admin/admin-control-plane";

export const metadata: Metadata = {
  title: "Admin Control Plane (C2)",
  description:
    "System health, gRPC ETL triggers with live WatchRun SSE streaming, RBAC user management, raw RIPEstat/GLEIF payloads, and Quantum QAOA Max-Cut jobs.",
};

export default function AdminPage() {
  return <AdminControlPlane />;
}
