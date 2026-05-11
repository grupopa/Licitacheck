"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { AiLabOpportunityContext, AiLabPageType } from "@/types/ai-lab-context";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AiLabRadarSummary = {
  totalVisible: number;
  activeQuery?: string;
  topItems: Array<{
    object: string;
    agency: string;
    uf?: string;
    estimatedValue?: string;
    disputeDate?: string;
    modality?: string;
  }>;
};

export type AiLabRegisteredPageContext = {
  pageType?: AiLabPageType;
  opportunity?: AiLabOpportunityContext | null;
  radarSummary?: AiLabRadarSummary | null;
};

type AiLabContextValue = {
  registered: AiLabRegisteredPageContext;
  register: (ctx: AiLabRegisteredPageContext) => void;
  unregister: () => void;
};

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

const AiLabRegistryContext = createContext<AiLabContextValue>({
  registered: {},
  register: () => undefined,
  unregister: () => undefined,
});

export function AiLabContextProvider({ children }: { children: ReactNode }) {
  const [registered, setRegistered] = useState<AiLabRegisteredPageContext>({});

  const register = useCallback((ctx: AiLabRegisteredPageContext) => {
    setRegistered(ctx);
  }, []);

  const unregister = useCallback(() => {
    setRegistered({});
  }, []);

  const value = useMemo(
    () => ({ registered, register, unregister }),
    [registered, register, unregister]
  );

  return (
    <AiLabRegistryContext.Provider value={value}>
      {children}
    </AiLabRegistryContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

export function useAiLabRegisteredContext(): AiLabRegisteredPageContext {
  return useContext(AiLabRegistryContext).registered;
}

/**
 * Call this hook in a page/component that has rich data.
 * Registers the context on mount, updates on changes, clears on unmount.
 */
export function useRegisterAiLabContext(ctx: AiLabRegisteredPageContext) {
  const { register, unregister } = useContext(AiLabRegistryContext);

  // Stable serialized key so we only re-register when data actually changes.
  const serialized = JSON.stringify(ctx);
  const serializedRef = useRef(serialized);

  useEffect(() => {
    if (serializedRef.current !== serialized) {
      serializedRef.current = serialized;
    }
    register(ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serialized, register]);

  useEffect(() => {
    return () => {
      unregister();
    };
  }, [unregister]);
}
