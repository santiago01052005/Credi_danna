"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlarmClock,
  HandCoins,
  LayoutDashboard,
  LogOut,
  Package,
  Settings,
  ShoppingCart,
  UserCog,
  Users,
} from "lucide-react";

import { Brand } from "@/components/brand";
import { LoadingBlock } from "@/components/ui";
import { ApiError, apiRequest } from "@/lib/api";
import {
  clearStaffSession,
  getStaffSession,
  saveStaffUser,
  type StaffSession,
} from "@/lib/auth";
import { cn } from "@/lib/cn";
import type { StaffUser } from "@/lib/types";

interface StaffContextValue {
  token: string;
  user: StaffUser;
}

const StaffContext = createContext<StaffContextValue | null>(null);

export function useStaff(): StaffContextValue {
  const value = useContext(StaffContext);
  if (!value) throw new Error("useStaff debe usarse dentro de StaffShell");
  return value;
}

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  ownerOnly?: boolean;
  exact?: boolean;
}

const NAV: NavItem[] = [
  { href: "/caja", label: "Inicio", icon: LayoutDashboard, exact: true },
  { href: "/caja/clientes", label: "Clientes", icon: Users },
  { href: "/caja/credito/nuevo", label: "Vender a crédito", icon: ShoppingCart },
  { href: "/caja/abonos/nuevo", label: "Registrar abono", icon: HandCoins },
  { href: "/caja/vencidos", label: "Vencidos", icon: AlarmClock },
  { href: "/caja/productos", label: "Productos", icon: Package },
  { href: "/caja/equipo", label: "Equipo", icon: UserCog, ownerOnly: true },
  { href: "/caja/configuracion", label: "Configuración", icon: Settings },
];

export function StaffShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<StaffSession | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const stored = getStaffSession();
    if (!stored) {
      router.replace("/caja/login");
      return;
    }
    setSession(stored);
    apiRequest<{ user: StaffUser }>("/auth/staff/me", { token: stored.token })
      .then((data) => {
        if (cancelled) return;
        saveStaffUser(data.user);
        setSession({ token: stored.token, user: data.user });
      })
      .catch((error) => {
        if (cancelled) return;
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          clearStaffSession();
          router.replace("/caja/login");
        }
        // Si no hay conexión se conserva la sesión local; las operaciones avisarán al confirmar.
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router]);

  function logout() {
    clearStaffSession();
    router.replace("/caja/login");
  }

  if (!session || checking) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <LoadingBlock label="Verificando sesión…" />
      </div>
    );
  }

  const isOwner = session.user.role === "owner";
  const items = NAV.filter((item) => !item.ownerOnly || isOwner);

  return (
    <StaffContext.Provider value={{ token: session.token, user: session.user }}>
      <div className="min-h-screen bg-cream-50">
        <header className="no-print sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
            <Link href="/caja" className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600">
              <Brand compact />
            </Link>
            <div className="flex items-center gap-2">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-semibold leading-tight text-stone-800">{session.user.full_name}</p>
                <p className="text-xs text-stone-500">{isOwner ? "Dueño" : "Cajero"}</p>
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
          <nav className="mx-auto max-w-6xl px-2 sm:px-4" aria-label="Secciones de caja">
            <ul className="flex gap-1 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible">
              {items.map((item) => {
                const Icon = item.icon;
                const active = item.exact
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <li key={item.href} className="shrink-0">
                    <Link
                      href={item.href}
                      className={cn(
                        "inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors",
                        active
                          ? "bg-brand-700 text-white shadow-sm"
                          : "text-stone-700 hover:bg-cream-100",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </header>
        <main className="no-print mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </StaffContext.Provider>
  );
}
