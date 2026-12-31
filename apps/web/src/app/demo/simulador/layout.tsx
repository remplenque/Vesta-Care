import type { Metadata } from "next";

export const metadata: Metadata = { title: "Simulador · Vesta Care" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
