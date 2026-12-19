"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { Brand } from "@/components/brand";
import { LoadingBlock } from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api";
import {
  clearPortalSession,
  getPortalSession,
  savePortalSession,
  type PortalSession,
} from "@/lib/auth";
import type { Customer } from "@/lib/types";

interface PortalContextValue {
  token: string;
  customer: Customer;
}

const PortalContext = createContext<PortalContextValue | null>(null);

export function usePortal(): PortalContextValue {
  const value = useContext(PortalContext);
  if (!value) throw new Error("usePortal debe usarse dentro de PortalShell");
  return value;
}

export function PortalShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<PortalSession | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const stored = getPortalSession();
    if (!stored) {
      router.replace("/portal");
      return;
    }
    setSession(stored);
    apiRequest<{ customer: Customer }>("/auth/portal/me", { token: stored.token })
      .then((data) => {
        if (cancelled) return;
        savePortalSession(stored.token, data.customer);
        setSession({ token: stored.token, customer: data.customer });
      })
      .catch((error) => {
        if (cancelled) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearPortalSession();
          router.replace("/portal");
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  function logout() {
    clearPortalSession();
    router.replace("/portal");
  }

  if (!session || checking) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Cargando tu cuenta…" />
      </div>
    );
  }

  return (
    <PortalContext.Provider value={{ token: session.token, customer: session.customer }}>
      <div className="min-h-screen bg-cream-50">
        <header className="no-print border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <Link href="/portal/cuenta" className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600">
              <Brand compact />
            </Link>
            <div className="flex items-center gap-2">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold leading-tight text-stone-800">{session.customer.full_name}</p>
                <p className="text-xs text-stone-500">Portal de clientes</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-700 hover:bg-cream-100"
              >
                <LogOut className="h-4 w-4" />
                Salir
              </button>
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </PortalContext.Provider>
  );
}
