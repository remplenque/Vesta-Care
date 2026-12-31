"use client";
// Puerta de entrada del gemelo: carga three.js aparte y, si el equipo no puede dibujar en 3D o el dibujo falla, muestra
// el plano simple. El plano ayuda a ubicarse; que falle no puede llevarse las alertas del turno.
import dynamic from "next/dynamic";
import { Component, type ReactNode } from "react";
import { useWebGL } from "@/lib/webgl";
import { PlanoSimple } from "./plano-simple";
import type { PropsGemelo } from "./tipos";

const Gemelo3D = dynamic(() => import("./gemelo"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 animate-pulse rounded-xl bg-surface-2/60" aria-hidden />,
});

class Resguardo extends Component<{ respaldo: ReactNode; children: ReactNode }, { fallo: boolean }> {
  state = { fallo: false };
  static getDerivedStateFromError() {
    return { fallo: true };
  }
  render() {
    return this.state.fallo ? this.props.respaldo : this.props.children;
  }
}

export function Gemelo(props: PropsGemelo) {
  const webgl = useWebGL();
  const simple = <PlanoSimple {...props} />;
  return webgl ? (
    <Resguardo respaldo={simple}>
      <Gemelo3D {...props} />
    </Resguardo>
  ) : (
    simple
  );
}
