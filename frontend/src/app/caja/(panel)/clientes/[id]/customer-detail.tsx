"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  AlarmClock,
  ArrowLeft,
  HandCoins,
  KeyRound,
  Pencil,
  Phone,
  Plus,
  ReceiptText,
  RotateCcw,
  Scissors,
  ShoppingCart,
  Wallet,
} from "lucide-react";

import { ActivationBox } from "@/components/activation-box";
import { useStaff } from "@/components/staff-shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LoadingBlock,
  Modal,
  StatusPill,
  Textarea,
} from "@/components/ui";
import { ApiError, apiRequest, getErrorMessage } from "@/lib/api";
import {
  formatDate,
  formatDateTime,
  formatMoney,
  newIdempotencyKey,
  phoneForDisplay,
  todayBogotaISO,
} from "@/lib/format";
import type {
  ActivationInfo,
  AdjustmentReceipt,
  Charge,
  CustomerDetail as CustomerDetailData,
  HistoryEntry,
  OpeningReceipt,
  ReversalReceipt,
  VoidReceipt,
} from "@/lib/types";

type ModalState =
  | { type: "edit" }
  | { type: "activation"; confirm: boolean }
  | { type: "activation-result"; activation: ActivationInfo }
  | { type: "opening" }
  | { type: "adjust"; charge: Charge }
  | { type: "void"; charge: Charge }
  | { type: "reverse"; entry: HistoryEntry }
  | null;

function parsePesosToCents(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  return Number(digits) * 100;
}

const KIND_LABELS: Record<string, string> = {
  sale: "Venta a crédito",
  opening_balance: "Saldo inicial",
  payment: "Abono",
  sale_adjustment: "Ajuste de crédito",
  sale_void: "Anulación de crédito",
  payment_reversal: "Reverso de abono",
};

function HistoryRow({
  entry,
  isOwner,
  onReverse,
}: {
  entry: HistoryEntry;
  isOwner: boolean;
  onReverse: (entry: HistoryEntry) => void;
}) {
  const positive = entry.amount_cents > 0;
  const isPayment = entry.entry_type === "payment";
  const details = [
    entry.method ? (entry.method === "cash" ? "Efectivo" : "Transferencia") : null,
    entry.reference ? `Ref.: ${entry.reference}` : null,
    entry.sale_number ? entry.sale_number : null,
  ].filter(Boolean);

  return (
    <li className="flex flex-col gap-1.5 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-stone-900">{KIND_LABELS[entry.kind] ?? entry.kind}</p>
          {isPayment && entry.reversible_cents === 0 && <Badge tone="stone">Revertido</Badge>}
        </div>
        <p className="mt-0.5 text-xs text-stone-500">
          {formatDateTime(entry.occurred_at)}
          {entry.created_by_name ? ` · ${entry.created_by_name}` : ""}
          {details.length > 0 ? ` · ${details.join(" · ")}` : ""}
        </p>
        {entry.note && <p className="mt-1 text-sm text-stone-600">{entry.note}</p>}
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end">
        <p className={`text-sm font-bold tabular-nums ${positive ? "text-stone-900" : "text-brand-800"}`}>
          {positive ? "+" : ""}
          {formatMoney(entry.amount_cents)}
        </p>
        {isOwner && isPayment && entry.reversible_cents > 0 && (
          <Button variant="secondary" size="sm" onClick={() => onReverse(entry)} className="h-8 px-2.5 text-xs">
            <RotateCcw className="h-3.5 w-3.5" />
            Revertir
          </Button>
        )}
      </div>
    </li>
  );
}

function ChargeCard({
  charge,
  isOwner,
  onAdjust,
  onVoid,
}: {
  charge: Charge;
  isOwner: boolean;
  onAdjust: (charge: Charge) => void;
  onVoid: (charge: Charge) => void;
}) {
  const title = charge.is_opening_balance
    ? "Saldo inicial"
    : `Crédito ${charge.sale_number ?? ""}`.trim();
  const canAdjust = isOwner && !charge.is_opening_balance && charge.max_adjustable_cents > 0 && charge.outstanding_cents > 0;
  const canVoid = isOwner && !charge.is_opening_balance && charge.outstanding_cents > 0;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-100 px-4 py-3.5 sm:px-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-stone-900">{title}</p>
            <StatusPill status={charge.status} />
            {charge.overdue_days > 0 && (
              <Badge tone="red">
                <AlarmClock className="h-3 w-3" />
                {charge.overdue_days} {charge.overdue_days === 1 ? "día" : "días"} de atraso
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-500">
            {charge.is_opening_balance ? `Saldo al ${formatDate(charge.date)}` : formatDate(charge.date)}
            {" · "}Vence {formatDate(charge.due_date)}
            {charge.created_by_name ? ` · Registró ${charge.created_by_name}` : ""}
          </p>
        </div>
        <p className="text-right">
          <span className="block text-xs font-medium uppercase tracking-wide text-stone-500">Pendiente</span>
          <span
            className={`font-display text-xl font-semibold ${
              charge.outstanding_cents > 0 && charge.overdue_days > 0
                ? "text-red-700"
                : charge.outstanding_cents > 0
                  ? "text-stone-900"
                  : "text-stone-400"
            }`}
          >
            {formatMoney(charge.outstanding_cents)}
          </span>
        </p>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-4 py-3.5 text-sm sm:grid-cols-4 sm:px-5">
        <div>
          <p className="text-xs text-stone-500">Total</p>
          <p className="font-semibold text-stone-800">{formatMoney(charge.total_cents)}</p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Abonado</p>
          <p className="font-semibold text-stone-800">{formatMoney(charge.paid_cents)}</p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Ajustado</p>
          <p className="font-semibold text-stone-800">{formatMoney(charge.adjusted_cents)}</p>
        </div>
        <div>
          <p className="text-xs text-stone-500">Saldo</p>
          <p className="font-semibold text-stone-800">{formatMoney(charge.outstanding_cents)}</p>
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

      {charge.note && (
        <p className="border-t border-stone-100 px-4 py-2.5 text-sm text-stone-600 sm:px-5">
          Nota: {charge.note}
        </p>
      )}

      {(canAdjust || canVoid) && (
        <div className="flex flex-wrap gap-2 border-t border-stone-100 bg-cream-50 px-4 py-3 sm:px-5">
          {canAdjust && (
            <Button variant="secondary" size="sm" onClick={() => onAdjust(charge)}>
              <Scissors className="h-4 w-4" />
              Ajustar crédito
            </Button>
          )}
          {canVoid && (
            <Button variant="secondary" size="sm" onClick={() => onVoid(charge)}>
              <ReceiptText className="h-4 w-4" />
              Anular saldo de este crédito
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

function SummaryLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <span className="text-sm text-stone-600">{label}</span>
      <span className={strong ? "font-display text-xl font-semibold text-stone-900" : "text-sm font-semibold text-stone-800"}>
        {value}
      </span>
    </div>
  );
}

function ModalActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">{children}</div>;
}

export function CustomerDetail({ customerId }: { customerId: number }) {
  const { token, user } = useStaff();
  const isOwner = user.role === "owner";

  const [data, setData] = useState<CustomerDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [modal, setModal] = useState<ModalState>(null);
  const [saving, setSaving] = useState(false);

  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");

  const [openingAmount, setOpeningAmount] = useState("");
  const [openingDate, setOpeningDate] = useState(todayBogotaISO());
  const [openingDue, setOpeningDue] = useState("");
  const [openingNote, setOpeningNote] = useState("");
  const [openingKey, setOpeningKey] = useState("");

  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustNote, setAdjustNote] = useState("");
  const [adjustKey, setAdjustKey] = useState("");

  const [voidNote, setVoidNote] = useState("");
  const [voidKey, setVoidKey] = useState("");

  const [reverseNote, setReverseNote] = useState("");
  const [reverseKey, setReverseKey] = useState("");

  const loadDetail = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      try {
        const result = await apiRequest<CustomerDetailData>(`/customers/${customerId}`, { token });
        setData(result);
        setLoadError("");
      } catch (err) {
        if (!silent) setLoadError(getErrorMessage(err));
        else setActionError(getErrorMessage(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [customerId, token],
  );

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const closeModal = () => {
    if (saving) return;
    setModal(null);
    setActionError("");
  };

  function handleApiError(err: unknown, retryKey?: (fresh: string) => void) {
    setActionError(getErrorMessage(err));
    if (retryKey && err instanceof ApiError && err.status !== 0) {
      retryKey(newIdempotencyKey());
    }
  }

  // --- Editar datos ---
  function openEdit() {
    if (!data) return;
    setEditName(data.customer.full_name);
    setEditPhone(data.customer.phone);
    setActionError("");
    setModal({ type: "edit" });
  }

  async function submitEdit(event: FormEvent) {
    event.preventDefault();
    if (!editName.trim() || !editPhone.trim()) {
      setActionError("El nombre y el teléfono no pueden quedar vacíos.");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      await apiRequest(`/customers/${customerId}`, {
        method: "PATCH",
        token,
        body: { full_name: editName.trim(), phone: editPhone.trim() },
      });
      await loadDetail(true);
      setModal(null);
      setNotice("Datos del cliente actualizados.");
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // --- Activación del portal ---
  async function submitActivation() {
    setSaving(true);
    setActionError("");
    try {
      const result = await apiRequest<{ activation: ActivationInfo }>(
        `/customers/${customerId}/activation`,
        { method: "POST", token },
      );
      await loadDetail(true);
      setModal({ type: "activation-result", activation: result.activation });
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  // --- Saldo inicial ---
  function openOpening() {
    setOpeningAmount("");
    setOpeningDate(todayBogotaISO());
    setOpeningDue("");
    setOpeningNote("");
    setOpeningKey(newIdempotencyKey());
    setActionError("");
    setModal({ type: "opening" });
  }

  async function submitOpening(event: FormEvent) {
    event.preventDefault();
    const cents = parsePesosToCents(openingAmount);
    if (cents <= 0) {
      setActionError("Escribe un monto mayor a cero.");
      return;
    }
    if (openingNote.trim().length < 3) {
      setActionError("Escribe una nota que explique de dónde sale este saldo.");
      return;
    }
    if (!openingDate) {
      setActionError("La fecha del saldo es obligatoria.");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      const result = await apiRequest<OpeningReceipt>(`/customers/${customerId}/opening-balance`, {
        method: "POST",
        token,
        body: {
          amount_cents: cents,
          date: openingDate,
          due_date: openingDue || null,
          note: openingNote.trim(),
          idempotency_key: openingKey,
        },
      });
      await loadDetail(true);
      setModal(null);
      setNotice(`Saldo inicial cargado. Nuevo saldo: ${formatMoney(result.new_balance_cents)}.`);
    } catch (err) {
      handleApiError(err, (fresh) => setOpeningKey(fresh));
    } finally {
      setSaving(false);
    }
  }

  // --- Ajuste y anulación ---
  function openAdjust(charge: Charge) {
    setAdjustAmount("");
    setAdjustNote("");
    setAdjustKey(newIdempotencyKey());
    setActionError("");
    setModal({ type: "adjust", charge });
  }

  async function submitAdjust(event: FormEvent, charge: Charge) {
    event.preventDefault();
    const cents = parsePesosToCents(adjustAmount);
    if (cents <= 0) {
      setActionError("Escribe un monto mayor a cero.");
      return;
    }
    if (adjustNote.trim().length < 3) {
      setActionError("Escribe una nota que explique el ajuste.");
      return;
    }
    if (!charge.sale_id) return;
    setSaving(true);
    setActionError("");
    try {
      const result = await apiRequest<AdjustmentReceipt>(`/sales/${charge.sale_id}/adjustments`, {
        method: "POST",
        token,
        body: { amount_cents: cents, note: adjustNote.trim(), idempotency_key: adjustKey },
      });
      await loadDetail(true);
      setModal(null);
      setNotice(`Ajuste registrado. Nuevo saldo del cliente: ${formatMoney(result.new_balance_cents)}.`);
    } catch (err) {
      handleApiError(err, (fresh) => setAdjustKey(fresh));
    } finally {
      setSaving(false);
    }
  }

  function openVoid(charge: Charge) {
    setVoidNote("");
    setVoidKey(newIdempotencyKey());
    setActionError("");
    setModal({ type: "void", charge });
  }

  async function submitVoid(event: FormEvent, charge: Charge) {
    event.preventDefault();
    if (voidNote.trim().length < 3) {
      setActionError("Escribe una nota que explique la anulación.");
      return;
    }
    if (!charge.sale_id) return;
    setSaving(true);
    setActionError("");
    try {
      const result = await apiRequest<VoidReceipt>(`/sales/${charge.sale_id}/void`, {
        method: "POST",
        token,
        body: { note: voidNote.trim(), idempotency_key: voidKey },
      });
      await loadDetail(true);
      setModal(null);
      setNotice(
        `Se anuló el saldo pendiente del crédito ${result.void.sale_number ?? ""} por ${formatMoney(
          result.void.amount_cents,
        )}. Nuevo saldo del cliente: ${formatMoney(result.new_balance_cents)}.`,
      );
    } catch (err) {
      handleApiError(err, (fresh) => setVoidKey(fresh));
    } finally {
      setSaving(false);
    }
  }

  // --- Reverso de abono ---
  function openReverse(entry: HistoryEntry) {
    setReverseNote("");
    setReverseKey(newIdempotencyKey());
    setActionError("");
    setModal({ type: "reverse", entry });
  }

  async function submitReverse(event: FormEvent, entry: HistoryEntry) {
    event.preventDefault();
    if (reverseNote.trim().length < 3) {
      setActionError("Escribe una nota que explique por qué se revierte el abono.");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      const result = await apiRequest<ReversalReceipt>(`/payments/${entry.id}/reverse`, {
        method: "POST",
        token,
        body: { note: reverseNote.trim(), idempotency_key: reverseKey },
      });
      await loadDetail(true);
      setModal(null);
      setNotice(
        `Abono revertido por ${formatMoney(result.reversal.amount_cents)}. Nuevo saldo del cliente: ${formatMoney(
          result.new_balance_cents,
        )}.`,
      );
    } catch (err) {
      handleApiError(err, (fresh) => setReverseKey(fresh));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <LoadingBlock label="Cargando cartera del cliente…" />;

  if (loadError || !data) {
    return (
      <div>
        <Link
          href="/caja/clientes"
          className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver a clientes
        </Link>
        <Alert tone="error">{loadError || "Cliente no encontrado."}</Alert>
      </div>
    );
  }

  const { customer, account } = data;
  const hasDebt = account.balance_cents > 0;
  const openingAlready = account.has_opening_balance;

  return (
    <div>
      <Link
        href="/caja/clientes"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Volver a clientes
      </Link>

      {/* Ficha del cliente */}
      <Card className="mb-5 p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900 sm:text-3xl">
                {customer.full_name}
              </h1>
              {customer.portal_active ? (
                <Badge tone="green">Portal activo</Badge>
              ) : (
                <Badge tone="stone">Portal sin activar</Badge>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600">
              <span>C.C. {customer.cedula}</span>
              <a href={`tel:${customer.phone}`} className="inline-flex items-center gap-1.5 font-medium text-brand-800 hover:underline">
                <Phone className="h-4 w-4" />
                {phoneForDisplay(customer.phone)}
              </a>
              <span className="text-stone-400">Cliente desde {formatDate(customer.created_at)}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={openEdit}>
              <Pencil className="h-4 w-4" />
              Editar datos
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setActionError("");
                setModal({ type: "activation", confirm: true });
              }}
            >
              <KeyRound className="h-4 w-4" />
              {customer.portal_active ? "Restablecer contraseña" : "Enlace del portal"}
            </Button>
          </div>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <Link
            href={`/caja/abonos/nuevo?cliente=${customer.id}`}
            className={`flex h-14 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold shadow-sm transition ${
              hasDebt
                ? "bg-brand-700 text-white hover:bg-brand-800"
                : "pointer-events-none bg-stone-200 text-stone-500"
            }`}
            aria-disabled={!hasDebt}
            tabIndex={hasDebt ? undefined : -1}
          >
            <HandCoins className="h-5 w-5" />
            Registrar abono
          </Link>
          <Link
            href={`/caja/credito/nuevo?cliente=${customer.id}`}
            className="flex h-14 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-[15px] font-semibold text-stone-800 shadow-sm hover:bg-cream-100"
          >
            <ShoppingCart className="h-5 w-5 text-brand-700" />
            Vender a crédito
          </Link>
        </div>
        {!hasDebt && (
          <p className="mt-2 text-xs text-stone-500">
            El cliente no tiene saldo pendiente. Para registrar un abono primero debe tener un crédito o saldo inicial.
          </p>
        )}
      </Card>

      {notice && (
        <Alert tone="success" className="mb-5">
          <div className="flex items-start justify-between gap-3">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")} className="shrink-0 text-xs font-semibold underline">
              Cerrar
            </button>
          </div>
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Resumen de cartera */}
        <div className="space-y-4 lg:col-span-1">
          <Card className="p-5">
            <div className="flex items-center gap-2 text-stone-500">
              <Wallet className="h-4 w-4" />
              <p className="text-xs font-semibold uppercase tracking-wide">Saldo total</p>
            </div>
            <p
              className={`mt-2 font-display text-4xl font-semibold tracking-tight ${
                account.overdue_cents > 0 ? "text-red-700" : "text-stone-900"
              }`}
            >
              {formatMoney(account.balance_cents)}
            </p>
            <div className="mt-2">
              {account.balance_cents === 0 ? (
                <Badge tone="green">Sin deuda</Badge>
              ) : (
                <StatusPill status={account.status} />
              )}
            </div>

            <div className="mt-5 space-y-2.5 border-t border-stone-100 pt-4">
              <SummaryLine label="Saldo vencido" value={formatMoney(account.overdue_cents)} />
              {account.max_overdue_days > 0 && (
                <SummaryLine
                  label="Mayor atraso"
                  value={`${account.max_overdue_days} ${account.max_overdue_days === 1 ? "día" : "días"}`}
                />
              )}
              <SummaryLine label="Créditos y saldos" value={String(account.charges.length)} />
            </div>

            {account.overdue_cents > 0 && (
              <Alert tone="error" className="mt-4">
                <span className="inline-flex items-start gap-2">
                  <AlarmClock className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Tiene {formatMoney(account.overdue_cents)} vencidos. El atraso más antiguo es de{" "}
                    {account.max_overdue_days} {account.max_overdue_days === 1 ? "día" : "días"}.
                  </span>
                </span>
              </Alert>
            )}
          </Card>

          {isOwner && !openingAlready && (
            <Card className="p-5">
              <p className="font-semibold text-stone-900">¿Ya debía de antes?</p>
              <p className="mt-1 text-sm text-stone-600">
                Si el cliente trae un saldo del libro anterior, cárgalo una sola vez. Después solo se abona o se ajusta.
              </p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={openOpening}>
                <Plus className="h-4 w-4" />
                Cargar saldo inicial
              </Button>
            </Card>
          )}

          {!isOwner && (
            <Card className="p-5 text-sm text-stone-600">
              <p className="font-semibold text-stone-800">Permisos de cajero</p>
              <p className="mt-1">
                Puedes registrar clientes, créditos y abonos. Solo la dueña puede ajustar, anular, revertir o cargar saldos iniciales.
              </p>
            </Card>
          )}
        </div>

        {/* Cartera e historial */}
        <div className="space-y-6 lg:col-span-2">
          <section>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-stone-900">Créditos y saldos</h2>
              {refreshing && <span className="text-xs text-stone-500">Actualizando…</span>}
            </div>
            {account.charges.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-5 py-10 text-center text-sm text-stone-600">
                Este cliente todavía no tiene compras a crédito ni saldo inicial.
              </div>
            ) : (
              <div className="space-y-3">
                {account.charges.map((charge) => (
                  <ChargeCard
                    key={charge.entry_id}
                    charge={charge}
                    isOwner={isOwner}
                    onAdjust={openAdjust}
                    onVoid={openVoid}
                  />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 font-display text-xl font-semibold text-stone-900">Movimientos</h2>
            {account.history.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-5 py-8 text-center text-sm text-stone-600">
                Aquí aparecerán los créditos, abonos, ajustes y reversos, del más reciente al más antiguo.
              </div>
            ) : (
              <Card className="overflow-hidden">
                <ul className="divide-y divide-stone-100">
                  {account.history.map((entry) => (
                    <HistoryRow key={entry.id} entry={entry} isOwner={isOwner} onReverse={openReverse} />
                  ))}
                </ul>
              </Card>
            )}
          </section>
        </div>
      </div>

      {/* ---------- Modales ---------- */}

      <Modal open={modal?.type === "edit"} onClose={closeModal} title="Editar datos del cliente">
        <form onSubmit={submitEdit} className="space-y-4" noValidate>
          {actionError && <Alert tone="error">{actionError}</Alert>}
          <Field label="Nombre completo" required>
            <Input value={editName} onChange={(event) => setEditName(event.target.value)} disabled={saving} />
          </Field>
          <Field label="Teléfono / WhatsApp" required>
            <Input value={editPhone} onChange={(event) => setEditPhone(event.target.value)} inputMode="tel" disabled={saving} />
          </Field>
          <p className="text-xs text-stone-500">La cédula no se puede cambiar porque identifica al cliente en el portal.</p>
          <ModalActions>
            <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar cambios"}</Button>
          </ModalActions>
        </form>
      </Modal>

      <Modal
        open={modal?.type === "activation" || modal?.type === "activation-result"}
        onClose={closeModal}
        title={modal?.type === "activation-result" ? "Enlace listo" : "Enlace del portal"}
        description={
          modal?.type === "activation-result"
            ? "Compártelo con el cliente para que cree o restablezca su contraseña."
            : "El enlace sirve una sola vez y vence en 72 horas."
        }
      >
        {modal?.type === "activation" && (
          <div className="space-y-4">
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <Alert tone="info">
              {customer.portal_active
                ? "Se generará un enlace nuevo para restablecer la contraseña del portal. El enlace anterior deja de servir; la contraseña actual seguirá funcionando hasta que el cliente use el nuevo enlace."
                : "Se generará un enlace nuevo para que el cliente active su cuenta del portal. El enlace vence en 72 horas y sirve una sola vez."}
            </Alert>
            <ModalActions>
              <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
              <Button onClick={submitActivation} disabled={saving}>
                {saving ? "Generando…" : "Generar enlace"}
              </Button>
            </ModalActions>
          </div>
        )}
        {modal?.type === "activation-result" && (
          <ActivationBox
            activation={modal.activation}
            customerName={customer.full_name}
            phone={customer.phone}
            title="Enlace de activación"
          />
        )}
      </Modal>

      <Modal
        open={modal?.type === "opening"}
        onClose={closeModal}
        title="Cargar saldo inicial"
        description="Solo se puede cargar una vez por cliente."
      >
        {modal?.type === "opening" && (
          <form onSubmit={submitOpening} className="space-y-4" noValidate>
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <Field label="Monto que debe (COP)" required>
              <Input
                value={openingAmount}
                onChange={(event) => setOpeningAmount(event.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                placeholder="Ej.: 150000"
                autoFocus
                disabled={saving}
              />
              {openingAmount && (
                <span className="mt-1 block text-xs font-medium text-stone-600">
                  Se cargará {formatMoney(parsePesosToCents(openingAmount))}
                </span>
              )}
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Fecha del saldo" required hint="No puede ser futura.">
                <Input
                  type="date"
                  value={openingDate}
                  max={todayBogotaISO()}
                  onChange={(event) => setOpeningDate(event.target.value)}
                  disabled={saving}
                />
              </Field>
              <Field label="Fecha de vencimiento" hint="Si la dejas vacía, vence el mismo día.">
                <Input
                  type="date"
                  value={openingDue}
                  min={openingDate}
                  onChange={(event) => setOpeningDue(event.target.value)}
                  disabled={saving}
                />
              </Field>
            </div>
            <Field label="Nota" required hint="Ej.: Saldo según libro al 30 de noviembre.">
              <Textarea
                value={openingNote}
                onChange={(event) => setOpeningNote(event.target.value)}
                maxLength={300}
                disabled={saving}
              />
            </Field>
            <Alert tone="warning">
              Este saldo queda como un cargo más. Los abonos se aplicarán primero a lo más antiguo.
            </Alert>
            <ModalActions>
              <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
              <Button type="submit" disabled={saving}>{saving ? "Cargando…" : "Cargar saldo inicial"}</Button>
            </ModalActions>
          </form>
        )}
      </Modal>

      <Modal
        open={modal?.type === "adjust"}
        onClose={closeModal}
        title="Ajustar crédito"
        description={modal?.type === "adjust" && modal.charge.sale_number ? `Crédito ${modal.charge.sale_number}` : undefined}
      >
        {modal?.type === "adjust" && (
          <form onSubmit={(event) => submitAdjust(event, modal.charge)} className="space-y-4" noValidate>
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <Alert tone="info">
              El ajuste reduce la deuda de este crédito. Saldo pendiente del crédito:{" "}
              <strong>{formatMoney(modal.charge.outstanding_cents)}</strong>. Máximo que puedes ajustar ahora:{" "}
              <strong>{formatMoney(modal.charge.max_adjustable_cents)}</strong>.
            </Alert>
            <Field label="Monto del ajuste (COP)" required>
              <Input
                value={adjustAmount}
                onChange={(event) => setAdjustAmount(event.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                placeholder="Ej.: 30000"
                autoFocus
                disabled={saving}
              />
              {adjustAmount && (
                <span className="mt-1 block text-xs font-medium text-stone-600">
                  Ajuste de {formatMoney(parsePesosToCents(adjustAmount))}
                </span>
              )}
            </Field>
            <Field label="Motivo del ajuste" required>
              <Textarea
                value={adjustNote}
                onChange={(event) => setAdjustNote(event.target.value)}
                maxLength={300}
                placeholder="Ej.: Reclamo por producto defectuoso."
                disabled={saving}
              />
            </Field>
            <p className="text-xs text-stone-500">
              Un ajuste no devuelve dinero: si el cliente ya pagó, no se puede ajustar. Para eso se necesita un reembolso, que no está en esta etapa.
            </p>
            <ModalActions>
              <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
              <Button type="submit" disabled={saving}>{saving ? "Registrando…" : "Registrar ajuste"}</Button>
            </ModalActions>
          </form>
        )}
      </Modal>

      <Modal
        open={modal?.type === "void"}
        onClose={closeModal}
        title="Anular saldo del crédito"
        description={modal?.type === "void" && modal.charge.sale_number ? `Crédito ${modal.charge.sale_number}` : undefined}
      >
        {modal?.type === "void" && (
          <form onSubmit={(event) => submitVoid(event, modal.charge)} className="space-y-4" noValidate>
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <Alert tone="warning">
              Se anulará todo el saldo pendiente de este crédito hasta por{" "}
              <strong>
                {formatMoney(Math.min(modal.charge.remaining_gross_cents, account.balance_cents))}
              </strong>
              . Si el cliente ya había abonado, ese dinero no se devuelve: queda como abono para sus otros créditos (o como saldo a favor si no debe nada más).
            </Alert>
            <Field label="Motivo de la anulación" required>
              <Textarea
                value={voidNote}
                onChange={(event) => setVoidNote(event.target.value)}
                maxLength={300}
                placeholder="Ej.: La clienta devolvió toda la compra."
                autoFocus
                disabled={saving}
              />
            </Field>
            <ModalActions>
              <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
              <Button variant="danger" type="submit" disabled={saving}>
                {saving ? "Anulando…" : "Anular saldo pendiente"}
              </Button>
            </ModalActions>
          </form>
        )}
      </Modal>

      <Modal
        open={modal?.type === "reverse"}
        onClose={closeModal}
        title="Revertir abono"
        description={modal?.type === "reverse" ? formatDateTime(modal.entry.occurred_at) : undefined}
      >
        {modal?.type === "reverse" && (
          <form onSubmit={(event) => submitReverse(event, modal.entry)} className="space-y-4" noValidate>
            {actionError && <Alert tone="error">{actionError}</Alert>}
            <Alert tone="warning">
              Se revertirá el abono completo por <strong>{formatMoney(modal.entry.reversible_cents)}</strong> y el saldo del cliente volverá a subir. No se puede revertir solo una parte ni deshacer el reverso.
            </Alert>
            <Field label="Motivo del reverso" required>
              <Textarea
                value={reverseNote}
                onChange={(event) => setReverseNote(event.target.value)}
                maxLength={300}
                placeholder="Ej.: Transferencia rechazada por el banco."
                autoFocus
                disabled={saving}
              />
            </Field>
            <ModalActions>
              <Button variant="secondary" onClick={closeModal} disabled={saving}>Cancelar</Button>
              <Button variant="danger" type="submit" disabled={saving}>
                {saving ? "Revirtiendo…" : "Revertir abono completo"}
              </Button>
            </ModalActions>
          </form>
        )}
      </Modal>
    </div>
  );
}
