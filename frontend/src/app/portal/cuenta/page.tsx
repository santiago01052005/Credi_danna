"use client";

import { useEffect, useState } from "react";
import {
  AlarmClock,
  Clock,
  Info,
  MapPin,
  MessageCircle,
  ReceiptText,
  Store,
  Wallet,
} from "lucide-react";

import { PortalShell, usePortal } from "@/components/portal-shell";
import {
  Alert,
  Badge,
  Card,
  LoadingBlock,
  StatusPill,
} from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import {
  firstName,
  formatDate,
  formatDateTime,
  formatMoney,
  whatsappLink,
} from "@/lib/format";
import type { PortalAccount } from "@/lib/types";

const KIND_LABELS: Record<string, string> = {
  sale: "Compra a crédito",
  opening_balance: "Saldo inicial",
  payment: "Abono",
  sale_adjustment: "Ajuste de crédito",
  sale_void: "Anulación de crédito",
  payment_reversal: "Reverso de abono",
};

function PortalAccountContent() {
  const { token } = usePortal();
  const [data, setData] = useState<PortalAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest<PortalAccount>("/portal/account", { token })
      .then((result) => {
        if (!cancelled) setData(result);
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

  if (loading) return <LoadingBlock label="Cargando tu cuenta…" />;
  if (error || !data) {
    return <Alert tone="error">{error || "No pudimos cargar tu cuenta. Intenta de nuevo."}</Alert>;
  }

  const { customer, account, store, online_payments_enabled } = data;
  const hasCharges = account.charges.length > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-stone-900">
          Hola, {firstName(customer.full_name)}
        </h1>
        <p className="mt-1 text-sm text-stone-600 sm:text-base">
          Así está tu cuenta en {store.store_name}. C.C. {customer.cedula}
        </p>
      </div>

      {/* Saldo */}
      <Card className="overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex items-center gap-2 text-stone-500">
            <Wallet className="h-4 w-4" />
            <p className="text-xs font-semibold uppercase tracking-wide">Tu saldo pendiente</p>
          </div>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
            <p
              className={`font-display text-5xl font-semibold tracking-tight ${
                account.balance_cents === 0
                  ? "text-brand-800"
                  : account.overdue_cents > 0
                    ? "text-red-700"
                    : "text-stone-900"
              }`}
            >
              {formatMoney(account.balance_cents)}
            </p>
            {account.balance_cents === 0 ? (
              <Badge tone="green">No tienes deuda pendiente</Badge>
            ) : (
              <StatusPill status={account.status} />
            )}
          </div>

          {account.overdue_cents > 0 && (
            <Alert tone="error" className="mt-4">
              <span className="inline-flex items-start gap-2">
                <AlarmClock className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Tienes <strong>{formatMoney(account.overdue_cents)}</strong> vencidos. El atraso más antiguo es de{" "}
                  {account.max_overdue_days} {account.max_overdue_days === 1 ? "día" : "días"}. Acércate a la tienda o
                  escríbenos para ponerte al día.
                </span>
              </span>
            </Alert>
          )}

          {online_payments_enabled === false && (
            <p className="mt-4 flex items-start gap-2 rounded-xl bg-cream-100 px-4 py-3 text-sm text-stone-600">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
              <span>
                Por ahora los abonos se registran en la tienda o por transferencia. El pago en línea desde el portal
                todavía no está disponible.
              </span>
            </p>
          )}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          {/* Compras y saldos */}
          <section>
            <h2 className="mb-3 font-display text-xl font-semibold text-stone-900">Tus compras y saldos</h2>
            {!hasCharges ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-5 py-10 text-center text-sm text-stone-600">
                Todavía no tienes compras a crédito registradas en la tienda.
              </div>
            ) : (
              <div className="space-y-3">
                {account.charges.map((charge) => (
                  <Card key={charge.entry_id} className="overflow-hidden">
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 px-4 py-3.5 sm:px-5">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-stone-900">
                            {charge.is_opening_balance ? "Saldo inicial" : `Compra ${charge.sale_number ?? ""}`}
                          </p>
                          <StatusPill status={charge.status} />
                        </div>
                        <p className="mt-1 text-sm text-stone-500">
                          {formatDate(charge.date)} · Vence {formatDate(charge.due_date)}
                        </p>
                        {charge.overdue_days > 0 && (
                          <p className="mt-1 text-sm font-medium text-red-700">
                            {charge.overdue_days} {charge.overdue_days === 1 ? "día" : "días"} de atraso
                          </p>
                        )}
                      </div>
                      <p className="text-right">
                        <span className="block text-xs font-medium uppercase tracking-wide text-stone-500">Pendiente</span>
                        <span
                          className={`font-display text-xl font-semibold ${
                            charge.outstanding_cents === 0
                              ? "text-stone-400"
                              : charge.overdue_days > 0
                                ? "text-red-700"
                                : "text-stone-900"
                          }`}
                        >
                          {formatMoney(charge.outstanding_cents)}
                        </span>
                      </p>
                    </div>
                    <div className="grid grid-cols-3 gap-3 px-4 py-3 text-sm sm:px-5">
                      <div>
                        <p className="text-xs text-stone-500">Total</p>
                        <p className="font-semibold text-stone-800">{formatMoney(charge.total_cents)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-stone-500">Abonado</p>
                        <p className="font-semibold text-stone-800">{formatMoney(charge.paid_cents)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-stone-500">Ajustes</p>
                        <p className="font-semibold text-stone-800">{formatMoney(charge.adjusted_cents)}</p>
                      </div>
                    </div>
                    {charge.items.length > 0 && (
                      <details className="border-t border-stone-100 px-4 py-2.5 text-sm sm:px-5">
                        <summary className="cursor-pointer select-none font-medium text-stone-600 hover:text-stone-900">
                          Ver productos ({charge.items.length})
                        </summary>
                        <ul className="mt-2 space-y-1 pb-1">
                          {charge.items.map((item) => (
                            <li key={item.id} className="flex justify-between gap-3 text-stone-600">
                              <span>
                                {item.quantity} × {item.description}
                              </span>
                              <span className="shrink-0 tabular-nums">{formatMoney(item.line_total_cents)}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Historial */}
          <section>
            <h2 className="mb-3 font-display text-xl font-semibold text-stone-900">Historial de movimientos</h2>
            {account.history.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-5 py-8 text-center text-sm text-stone-600">
                Aquí verás tus compras, abonos y ajustes.
              </div>
            ) : (
              <Card className="overflow-hidden">
                <ul className="divide-y divide-stone-100">
                  {account.history.map((entry) => {
                    const positive = entry.amount_cents > 0;
                    return (
                      <li key={entry.id} className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-stone-900">
                            {KIND_LABELS[entry.kind] ?? entry.kind}
                          </p>
                          <p className="mt-0.5 text-xs text-stone-500">
                            {formatDateTime(entry.occurred_at)}
                            {entry.method === "cash"
                              ? " · Efectivo"
                              : entry.method === "transfer"
                                ? " · Transferencia"
                                : ""}
                            {entry.reference ? ` · Ref.: ${entry.reference}` : ""}
                            {entry.sale_number ? ` · ${entry.sale_number}` : ""}
                          </p>
                        </div>
                        <p
                          className={`shrink-0 text-sm font-bold tabular-nums ${
                            positive ? "text-stone-900" : "text-brand-800"
                          }`}
                        >
                          {positive ? "+" : ""}
                          {formatMoney(entry.amount_cents)}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
          </section>
        </div>

        {/* Cómo pagar y datos de la tienda */}
        <div className="space-y-4 lg:col-span-2">
          <Card className="p-5">
            <div className="flex items-center gap-2">
              <ReceiptText className="h-5 w-5 text-brand-700" />
              <h2 className="font-display text-lg font-semibold text-stone-900">Cómo pagar tu abono</h2>
            </div>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-stone-700">
              {store.payment_instructions}
            </p>
            <a
              href={whatsappLink(
                store.whatsapp_phone,
                `Hola, soy ${customer.full_name}. Quiero registrar un abono a mi cuenta.`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-[15px] font-semibold text-white shadow-sm hover:bg-brand-800"
            >
              <MessageCircle className="h-5 w-5" />
              Escribir a la tienda por WhatsApp
            </a>
            <p className="mt-2 text-center text-xs text-stone-500">
              Tu abono queda registrado cuando la tienda lo recibe y lo anota en caja.
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 text-brand-700" />
              <h2 className="font-display text-lg font-semibold text-stone-900">{store.store_name}</h2>
            </div>
            <ul className="mt-3 space-y-2.5 text-sm text-stone-700">
              <li className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <span>{store.address}</span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <span>{store.hours}</span>
              </li>
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function PortalAccountPage() {
  return (
    <PortalShell>
      <PortalAccountContent />
    </PortalShell>
  );
}
