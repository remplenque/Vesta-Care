"use client";
import { keepPreviousData, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Avisos } from "@/components/vesta/avisos";
import { useBrillo } from "@/lib/brillo";

export function Providers({ children }: { children: ReactNode }) {
  useBrillo();
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, refetchOnWindowFocus: false, retry: 1, placeholderData: keepPreviousData },
        },
      }),
  );
  return (
    <QueryClientProvider client={qc}>
      <TooltipProvider delayDuration={200}>
        {children}
        <Avisos />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
