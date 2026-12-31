"use client";
// Consultas REST (TanStack Query). Los valores en vivo vienen del store; esto es historial y fichas.
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { conPrevio } from "./previo";
import type { Alerta, EventoApi, FichaPersona, Insight, PlanCfg, Tendencia } from "./tipos";

export const useFicha = (pid: string, pulso?: number) =>
  useQuery({ ...conPrevio(["ficha", pid, pulso]), queryFn: () => api<FichaPersona>(`personas/${pid}`), staleTime: 5000 });

export const useTendencia = (pid: string, metrica: Tendencia["metrica"], rango: Tendencia["rango"], activo = true) =>
  useQuery({
    ...conPrevio(["tendencia", pid, metrica, rango], 3),
    queryFn: () => api<Tendencia>(`personas/${pid}/tendencias?metrica=${metrica}&rango=${rango}`),
    refetchInterval: 60_000,
    enabled: activo,
  });

export const useInsights = (pid: string) =>
  useQuery({ queryKey: ["insights", pid], queryFn: () => api<Insight[]>(`personas/${pid}/insights`), refetchInterval: 60_000 });

export const useEventos = (pid: string, limite = 40) =>
  useQuery({
    ...conPrevio(["eventos", pid, limite]),
    queryFn: () => api<EventoApi[]>(`personas/${pid}/eventos?limite=${limite}`),
    refetchInterval: 30_000,
  });

/** `version` cambia la clave (p. ej. el pulso del WebSocket) sin ensuciar la URL. */
export const useAlertasOrg = (slug: string, params = "", version = 0) =>
  useQuery({
    ...conPrevio(["alertas", slug, params, version]),
    queryFn: () => api<Alerta[]>(`orgs/${slug}/alertas${params ? `?${params.replace(/^\?/, "")}` : ""}`),
    refetchInterval: 30_000,
  });

export const usePlanes = () => useQuery({ queryKey: ["planes"], queryFn: () => api<Record<string, PlanCfg>>("planes"), staleTime: Infinity });
