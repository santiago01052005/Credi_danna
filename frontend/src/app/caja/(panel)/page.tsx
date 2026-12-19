"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlarmClock,
  ArrowRight,
  HandCoins,
  ShoppingCart,
  UserPlus,
  Wallet,
} from "lucide-react";

import {
  Alert,
  Button,
  Card,
  EmptyState,
  LoadingBlock,
  PageHeader,
  Stat,
} from "@/components/ui";
import { useStaff } from "@/components/staff-shell";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { firstName, formatDateLong, formatMoney } from "@/lib/format";
import type { DashboardSummary, OverdueItem } from "@/lib/types";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Buenos días";
  if (hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

export default function DashboardPage() {
  const { token, user } = useStaff();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [overdue, setOverdue] = useState<OverdueItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiRequest<DashboardSummary>("/dashboard", { token }),
      apiRequest<OverdueItem[]>("/overdue", { token }),
    ])
      .then(([summaryData, overdueData]) => {
        if (cancelled) return;
        setSummary(summaryData);
        setOverdue(overdueData);
        setError("");
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div>
      <PageHeader
        title={`${greeting()}, ${firstName(user.full_name)}`}
        subtitle={
          summary
            ? `${formatDateLong(summary.date)} · Esto es lo que hay hoy en la cartera.`
            : "Resumen de la cartera de la tienda."
        }
      />

      {error && <Alert tone="error" className="mb-5">{error}</Alert>}

      {loading && !summary ? (
        <LoadingBlock label="Cargando el resumen…" />
      ) : summary ? (
        <>
          <div className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <Link
              href="/caja/credito/nuevo"
              className="flex h-14 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-[15px] font-semibold text-white shadow-sm hover:bg-brand-800"
            >
              <ShoppingCart className="h-5 w-5" />
              Vender a crédito
            </Link>
            <Link
              href="/caja/abonos/nuevo"
              className="flex h-14 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-[15px] font-semibold text-stone-800 shadow-sm hover:bg-cream-100"
            >
              <HandCoins className="h-5 w-5 text-brand-700" />
              Registrar abono
            </Link>
            <Link
              href="/caja/clientes?nuevo=1"
              className="flex h-14 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-[15px] font-semibold text-stone-800 shadow-sm hover:bg-cream-100"
            >
              <UserPlus className="h-5 w-5 text-brand-700" />
              Nuevo cliente
            </Link>
            <Link
              href="/caja/vencidos"
              className="flex h-14 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-[15px] font-semibold text-stone-800 shadow-sm hover:bg-cream-100"
            >
              <AlarmClock className="h-5 w-5 text-brand-700" />
              Ver vencidos
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Stat
              label="Créditos de hoy"
              value={formatMoney(summary.credits_today_cents)}
              hint={`${summary.credits_today_count} ${summary.credits_today_count === 1 ? "venta a crédito registrada" : "ventas a crédito registradas"}`}
              icon={<ShoppingCart className="h-5 w-5" />}
            />
            <Stat
              label="Abonos de hoy"
              value={formatMoney(summary.payments_today_cents)}
              hint={`${summary.payments_today_count} ${summary.payments_today_count === 1 ? "abono recibido" : "abonos recibidos"}`}
              icon={<HandCoins className="h-5 w-5" />}
              tone="success"
            />
            <Stat
              label="Clientes vencidos"
              value={String(summary.overdue_customers)}
              hint="Con al menos una cuota vencida"
              icon={<AlarmClock className="h-5 w-5" />}
              tone={summary.overdue_customers > 0 ? "danger" : "default"}
            />
            <Stat
              label="Saldo vencido"
              value={formatMoney(summary.overdue_cents)}
              hint="Total pendiente con fecha de pago pasada"
              icon={<Wallet className="h-5 w-5" />}
              tone={summary.overdue_cents > 0 ? "danger" : "default"}
            />
          </div>

          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-stone-900">Vencidos para gestionar</h2>
              <Link
                href="/caja/vencidos"
                className="inline-flex items-center gap-1 text-sm font-semibold text-brand-800 hover:underline"
              >
                Ver todos <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            {overdue.length === 0 ? (
              <EmptyState
                icon={<AlarmClock className="h-5 w-5" />}
                title="No hay clientes vencidos"
                description="Cuando una compra pase su fecha de pago y siga pendiente, aparecerá aquí."
              />
            ) : (
              <Card className="divide-y divide-stone-200">
                {overdue.slice(0, 5).map((item) => (
                  <Link
                    key={item.customer.id}
                    href={`/caja/clientes/${item.customer.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-cream-50 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-stone-900">{item.customer.full_name}</p>
                      <p className="text-sm text-stone-500">
                        {item.customer.phone} · {item.max_overdue_days}{" "}
                        {item.max_overdue_days === 1 ? "día" : "días"} de atraso
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-semibold text-red-700">{formatMoney(item.overdue_cents)}</p>
                      <p className="text-xs text-stone-500">Saldo {formatMoney(item.balance_cents)}</p>
                    </div>
                  </Link>
                ))}
              </Card>
            )}
          </section>

          <div className="mt-8 flex flex-wrap gap-2">
            <Link href="/caja/clientes">
              <Button variant="secondary" size="sm">Ver todos los clientes</Button>
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
