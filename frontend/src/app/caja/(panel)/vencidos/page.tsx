"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlarmClock, Phone } from "lucide-react";

import { useStaff } from "@/components/staff-shell";
import { Alert, Card, EmptyState, LoadingBlock, PageHeader, StatusPill } from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { formatMoney, phoneForDisplay, whatsappLink } from "@/lib/format";
import type { OverdueItem } from "@/lib/types";

export default function OverduePage() {
  const { token } = useStaff();
  const [items, setItems] = useState<OverdueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest<OverdueItem[]>("/overdue", { token })
      .then((data) => {
        if (!cancelled) setItems(data);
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

  const totalOverdue = items.reduce((sum, item) => sum + item.overdue_cents, 0);

  return (
    <div>
      <PageHeader
        title="Clientes vencidos"
        subtitle="Ordenados por días de atraso. Toca un cliente para ver el detalle o registrar un abono."
      />

      {error && <Alert tone="error" className="mb-5">{error}</Alert>}

      {loading ? (
        <LoadingBlock label="Buscando vencidos…" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<AlarmClock className="h-5 w-5" />}
          title="Todo al día"
          description="Ningún cliente tiene saldo pendiente con fecha de pago vencida."
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-1 rounded-2xl border border-red-200 bg-red-50 px-5 py-4">
            <p className="text-sm font-medium text-red-900">
              <span className="font-display text-2xl font-semibold">{items.length}</span>{" "}
              {items.length === 1 ? "cliente vencido" : "clientes vencidos"}
            </p>
            <p className="text-sm font-medium text-red-900">
              Saldo vencido total:{" "}
              <span className="font-display text-2xl font-semibold">{formatMoney(totalOverdue)}</span>
            </p>
          </div>

          <div className="space-y-3">
            {items.map((item) => {
              const message = `Hola ${item.customer.full_name.split(" ")[0]}, te saludamos de Tienda Danna. Tienes un saldo pendiente de ${formatMoney(item.overdue_cents)} con ${item.max_overdue_days} ${item.max_overdue_days === 1 ? "día" : "días"} de atraso. Puedes acercarte a la tienda para ponerte al día. ¡Gracias!`;
              return (
                <Card key={item.customer.id} className="p-4 sm:p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/caja/clientes/${item.customer.id}`}
                          className="font-display text-lg font-semibold text-stone-900 hover:text-brand-800 hover:underline"
                        >
                          {item.customer.full_name}
                        </Link>
                        <StatusPill status="overdue" />
                      </div>
                      <p className="mt-1 text-sm text-stone-600">
                        Cédula {item.customer.cedula} · {phoneForDisplay(item.customer.phone)}
                      </p>
                      <p className="mt-1 text-sm font-medium text-red-700">
                        {item.max_overdue_days} {item.max_overdue_days === 1 ? "día" : "días"} de atraso · Saldo total {formatMoney(item.balance_cents)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
                      <p className="font-display text-2xl font-semibold text-red-700">
                        {formatMoney(item.overdue_cents)}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href={whatsappLink(item.customer.phone, message)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-700 hover:bg-cream-100"
                        >
                          <Phone className="h-4 w-4" />
                          Recordar por WhatsApp
                        </a>
                        <Link
                          href={`/caja/abonos/nuevo?cliente=${item.customer.id}`}
                          className="inline-flex h-10 items-center rounded-lg bg-brand-700 px-3 text-sm font-semibold text-white hover:bg-brand-800"
                        >
                          Registrar abono
                        </Link>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
