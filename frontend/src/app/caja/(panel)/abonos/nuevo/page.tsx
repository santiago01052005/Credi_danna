"use client";

import {
  Suspense,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, HandCoins, Search, Wallet, X } from "lucide-react";

import { useStaff } from "@/components/staff-shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Textarea,
} from "@/components/ui";
import { ApiError, apiRequest, getErrorMessage } from "@/lib/api";
import {
  formatDateTime,
  formatMoney,
  methodLabel,
  newIdempotencyKey,
  phoneForDisplay,
} from "@/lib/format";
import type {
  Customer,
  CustomerDetail,
  CustomerOverview,
  PaymentReceipt,
} from "@/lib/types";

interface SelectedCustomer {
  customer: Customer;
  balance_cents: number;
  overdue_cents: number;
}

function moneyToCents(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  return Number(digits) * 100;
}

function PaymentForm() {
  const { token } = useStaff();
  const searchParams = useSearchParams();
  const preselectedId = searchParams.get("cliente");

  const [selected, setSelected] = useState<SelectedCustomer | null>(null);
  const [loadingCustomer, setLoadingCustomer] = useState(false);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerResults, setCustomerResults] = useState<CustomerOverview[]>([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<"cash" | "transfer">("cash");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [idemKey, setIdemKey] = useState(() => newIdempotencyKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<PaymentReceipt | null>(null);

  useEffect(() => {
    if (!preselectedId) return;
    const id = Number(preselectedId);
    if (!Number.isInteger(id) || id <= 0) return;
    let cancelled = false;
    setLoadingCustomer(true);
    apiRequest<CustomerDetail>(`/customers/${id}`, { token })
      .then((data) => {
        if (cancelled) return;
        setSelected({
          customer: data.customer,
          balance_cents: data.account.balance_cents,
          overdue_cents: data.account.overdue_cents,
        });
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingCustomer(false);
      });
    return () => {
      cancelled = true;
    };
  }, [preselectedId, token]);

  useEffect(() => {
    if (selected) return;
    const q = customerQuery.trim();
    if (q.length < 2) {
      setCustomerResults([]);
      setSearchingCustomers(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchingCustomers(true);
      apiRequest<CustomerOverview[]>(`/customers?q=${encodeURIComponent(q)}`, {
        token,
        signal: controller.signal,
      })
        .then((data) => setCustomerResults(data.filter((c) => c.balance_cents > 0).slice(0, 8)))
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setCustomerResults([]);
        })
        .finally(() => setSearchingCustomers(false));
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [customerQuery, selected, token]);

  const amountCents = useMemo(() => moneyToCents(amount), [amount]);
  const balance = selected?.balance_cents ?? 0;
  const overpay = amountCents > balance;
  const canSubmit = Boolean(selected) && amountCents > 0 && !overpay && !saving;

  function resetForm() {
    setAmount("");
    setReference("");
    setNote("");
    setError("");
    setIdemKey(newIdempotencyKey());
  }

  async function submitPayment(event: FormEvent) {
    event.preventDefault();
    if (!selected) {
      setError("Primero selecciona el cliente.");
      return;
    }
    if (amountCents <= 0) {
      setError("Escribe el monto del abono.");
      return;
    }
    if (amountCents > balance) {
      setError(`El abono supera el saldo pendiente (${formatMoney(balance)}).`);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<PaymentReceipt>("/payments", {
        method: "POST",
        token,
        body: {
          customer_id: selected.customer.id,
          amount_cents: amountCents,
          method,
          reference: reference.trim() || null,
          note: note.trim() || null,
          idempotency_key: idemKey,
        },
      });
      setReceipt(result);
      setSelected((current) =>
        current ? { ...current, balance_cents: result.new_balance_cents } : current,
      );
      resetForm();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(getErrorMessage(err));
      if (!(err instanceof ApiError) || err.status !== 0) {
        setIdemKey(newIdempotencyKey());
      }
    } finally {
      setSaving(false);
    }
  }

  // -------------------- Comprobante --------------------
  if (receipt) {
    const payment = receipt.payment;
    return (
      <div className="mx-auto max-w-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-800">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold text-stone-900 sm:text-3xl">Abono registrado</h1>
            <p className="text-sm text-stone-600">
              Comprobante {payment.number} · {formatDateTime(payment.occurred_at)}
            </p>
          </div>
        </div>

        <Card className="overflow-hidden">
          <div className="px-5 py-6 text-center sm:px-6">
            <p className="text-sm font-medium text-stone-600">Recibimos de {payment.customer_name}</p>
            <p className="mt-2 font-display text-5xl font-semibold tracking-tight text-brand-800">
              {formatMoney(payment.amount_cents)}
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <Badge tone="green">{methodLabel(payment.method)}</Badge>
              {payment.reference && <Badge tone="stone">Ref.: {payment.reference}</Badge>}
            </div>
            {payment.note && <p className="mt-3 text-sm text-stone-600">{payment.note}</p>}
          </div>
          <div className="flex items-baseline justify-between border-t border-stone-200 bg-cream-50 px-5 py-4 sm:px-6">
            <span className="text-sm font-medium text-stone-700">Nuevo saldo del cliente</span>
            <span className="font-display text-2xl font-semibold text-stone-900">
              {formatMoney(receipt.new_balance_cents)}
            </span>
          </div>
        </Card>

        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <Link href={`/caja/clientes/${payment.customer_id}`}>
            <Button className="w-full">Ver cartera del cliente</Button>
          </Link>
          {receipt.new_balance_cents > 0 ? (
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setReceipt(null);
                setAmount("");
                window.scrollTo({ top: 0 });
              }}
            >
              Registrar otro abono
            </Button>
          ) : (
            <Link href={`/caja/credito/nuevo?cliente=${payment.customer_id}`}>
              <Button variant="secondary" className="w-full">Vender a crédito</Button>
            </Link>
          )}
          <Link href="/caja">
            <Button variant="secondary" className="w-full">Volver al inicio</Button>
          </Link>
        </div>
        {payment.created_by_name && (
          <p className="mt-3 text-center text-xs text-stone-500">Registró: {payment.created_by_name}</p>
        )}
      </div>
    );
  }

  // -------------------- Formulario --------------------
  return (
    <div>
      <PageHeader
        title="Registrar abono"
        subtitle="Efectivo o transferencia. El abono se aplica primero a la deuda más antigua del cliente."
      />

      {error && <Alert tone="error" className="mb-5">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Cliente */}
        <div className="lg:col-span-2">
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">1</span>
              <h2 className="font-display text-lg font-semibold text-stone-900">Cliente</h2>
            </div>

            {selected ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-brand-200 bg-brand-50 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-stone-900">{selected.customer.full_name}</p>
                      <p className="text-sm text-stone-600">
                        C.C. {selected.customer.cedula} · {phoneForDisplay(selected.customer.phone)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        setCustomerQuery("");
                        setCustomerResults([]);
                        resetForm();
                      }}
                      className="shrink-0 rounded-lg p-1.5 text-stone-500 hover:bg-white hover:text-stone-800"
                      aria-label="Cambiar cliente"
                      title="Cambiar cliente"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Saldo total</p>
                      <p className={`font-display text-2xl font-semibold ${balance > 0 ? "text-stone-900" : "text-brand-800"}`}>
                        {formatMoney(balance)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Vencido</p>
                      <p className={`font-display text-2xl font-semibold ${selected.overdue_cents > 0 ? "text-red-700" : "text-stone-400"}`}>
                        {formatMoney(selected.overdue_cents)}
                      </p>
                    </div>
                  </div>
                </div>
                <Link
                  href={`/caja/clientes/${selected.customer.id}`}
                  className="inline-block text-sm font-semibold text-brand-800 underline underline-offset-2"
                >
                  Ver cartera completa
                </Link>
              </div>
            ) : loadingCustomer ? (
              <p className="text-sm text-stone-500">Cargando cliente…</p>
            ) : (
              <div>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
                  <Input
                    value={customerQuery}
                    onChange={(event) => setCustomerQuery(event.target.value)}
                    placeholder="Nombre, cédula o teléfono…"
                    className="pl-11"
                    autoComplete="off"
                    autoFocus
                  />
                </div>
                {customerQuery.trim().length >= 2 && (
                  <div className="mt-2 overflow-hidden rounded-xl border border-stone-200 bg-white">
                    {searchingCustomers ? (
                      <p className="px-4 py-3 text-sm text-stone-500">Buscando…</p>
                    ) : customerResults.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-stone-600">
                        No hay clientes con saldo pendiente para esa búsqueda.
                      </p>
                    ) : (
                      <ul className="divide-y divide-stone-100">
                        {customerResults.map((customer) => (
                          <li key={customer.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelected({
                                  customer,
                                  balance_cents: customer.balance_cents,
                                  overdue_cents: customer.overdue_cents,
                                });
                                setCustomerQuery("");
                                setCustomerResults([]);
                                resetForm();
                              }}
                              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-cream-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-stone-900">{customer.full_name}</span>
                                <span className="block text-sm text-stone-500">C.C. {customer.cedula}</span>
                              </span>
                              <span className="shrink-0 text-right text-sm">
                                <span className="block font-semibold text-stone-800">{formatMoney(customer.balance_cents)}</span>
                                {customer.overdue_cents > 0 && <Badge tone="red">Vencido</Badge>}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                <p className="mt-2 text-xs text-stone-500">
                  Solo aparecen clientes con saldo pendiente. ¿No tiene deuda?{" "}
                  <Link href="/caja/credito/nuevo" className="font-semibold text-brand-800 underline">
                    Véndele a crédito
                  </Link>
                  .
                </p>
              </div>
            )}
          </Card>
        </div>

        {/* Datos del abono */}
        <div className="lg:col-span-3">
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">2</span>
              <h2 className="font-display text-lg font-semibold text-stone-900">Datos del abono</h2>
            </div>

            {selected && balance <= 0 ? (
              <div className="rounded-xl border border-brand-200 bg-brand-50 p-5 text-center">
                <Wallet className="mx-auto h-8 w-8 text-brand-700" />
                <p className="mt-2 font-display text-lg font-semibold text-stone-900">
                  {selected.customer.full_name.split(" ")[0]} no tiene saldo pendiente
                </p>
                <p className="mt-1 text-sm text-stone-600">
                  No se puede registrar un abono sin deuda. Puedes venderle un nuevo crédito o revisar su cartera.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Link href={`/caja/credito/nuevo?cliente=${selected.customer.id}`}>
                    <Button size="sm">Vender a crédito</Button>
                  </Link>
                  <Link href={`/caja/clientes/${selected.customer.id}`}>
                    <Button variant="secondary" size="sm">Ver cartera</Button>
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={submitPayment} className="space-y-4" noValidate>
                <Field label="Monto recibido (COP)" required>
                  <Input
                    value={amount}
                    onChange={(event) => {
                      setAmount(event.target.value.replace(/[^\d]/g, ""));
                      if (amount !== "") setIdemKey(newIdempotencyKey());
                    }}
                    inputMode="numeric"
                    placeholder="Ej.: 50000"
                    autoFocus
                    disabled={saving || !selected}
                    className="h-14 text-2xl font-semibold"
                  />
                  {amount && (
                    <span className={`mt-1.5 block text-sm font-medium ${overpay ? "text-red-700" : "text-stone-600"}`}>
                      {overpay
                        ? `Supera el saldo pendiente (${formatMoney(balance)}).`
                        : `Se abonarán ${formatMoney(amountCents)}${selected && !overpay ? ` · Nuevo saldo: ${formatMoney(balance - amountCents)}` : ""}`}
                    </span>
                  )}
                </Field>

                {selected && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAmount(String(Math.floor(balance / 100)));
                        setIdemKey(newIdempotencyKey());
                      }}
                      disabled={saving}
                      className="rounded-full border border-brand-300 bg-brand-50 px-3.5 py-1.5 text-sm font-semibold text-brand-800 hover:bg-brand-100"
                    >
                      Todo el saldo ({formatMoney(balance)})
                    </button>
                  </div>
                )}

                <div>
                  <p className="mb-1.5 text-sm font-semibold text-stone-800">
                    Medio de pago <span className="text-red-600">*</span>
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["cash", "transfer"] as const).map((value) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={method === value}
                        onClick={() => {
                          setMethod(value);
                          setIdemKey(newIdempotencyKey());
                        }}
                        disabled={saving}
                        className={`h-14 rounded-xl border-2 text-[15px] font-semibold transition ${
                          method === value
                            ? "border-brand-700 bg-brand-50 text-brand-900"
                            : "border-stone-200 bg-white text-stone-600 hover:bg-cream-100"
                        }`}
                      >
                        {value === "cash" ? "Efectivo" : "Transferencia"}
                      </button>
                    ))}
                  </div>
                </div>

                <Field
                  label={method === "transfer" ? "Referencia de la transferencia" : "Referencia o recibo de caja"}
                  hint="Opcional. Ej.: recibo de caja, número de comprobante, Nequi, Daviplata."
                >
                  <Input
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    maxLength={80}
                    placeholder={method === "transfer" ? "Ej.: Nequi 987654" : "Ej.: Recibo de caja 12"}
                    disabled={saving}
                  />
                </Field>

                <Field label="Nota" hint="Opcional. Ej.: abonó la hija, acordó pagar el resto el viernes.">
                  <Textarea
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={300}
                    disabled={saving}
                  />
                </Field>

                <Button type="submit" size="lg" className="w-full" disabled={!canSubmit}>
                  <HandCoins className="h-5 w-5" />
                  {saving ? "Registrando abono…" : amountCents > 0 && !overpay ? `Confirmar abono de ${formatMoney(amountCents)}` : "Confirmar abono"}
                </Button>
                <p className="text-center text-xs text-stone-500">
                  El abono queda registrado a nombre de quien inicia sesión y no se puede borrar; si hay un error, la dueña puede revertirlo.
                </p>
              </form>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function NewPaymentPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Preparando el abono…" />}>
      <PaymentForm />
    </Suspense>
  );
}
