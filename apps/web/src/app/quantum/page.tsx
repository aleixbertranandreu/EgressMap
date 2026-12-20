import type { Metadata } from "next";
import { QuantumWorkbench } from "@/components/quantum/quantum-workbench";

export const metadata: Metadata = {
  title: "Quantum QAOA Diversification",
  description:
    "Module F QAOA Max-Cut infrastructure diversification workbench powered by Qiskit 2.6 local simulator with exact classical optimum verification.",
};

export default function QuantumPage() {
  return <QuantumWorkbench />;
}
