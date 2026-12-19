"use client";

import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Search, UserPlus, Users } from "lucide-react";

import { ActivationBox } from "@/components/activation-box";
import { useStaff } from "@/components/staff-shell";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  StatusPill,
} from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { formatMoney, phoneForDisplay } from "@/lib/format";
import type { ActivationInfo, Customer, CustomerOverview } from "@/lib/types";

function ClientesContent() {
  const { token } = useStaff();
  const searchParams = useSearchParams();
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [newOpen, setNewOpen] = useState(false);
  const [cedula, setCedula] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [created, setCreated] = useState<{
    customer: Customer;
    activation: ActivationInfo;
  } | null>(null);

  const loadCustomers = useCallback(
    async (q: string, signal?: AbortSignal) => {
      try {
        const params = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
        const data = await apiRequest<CustomerOverview[]>(`/customers${params}`, { token, signal });
        setCustomers(data);
        setError("");
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(getErrorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [token],
  );

  useEffect(() => {
    if (searchParams.get("nuevo") === "1") setNewOpen(true);
  }, [searchParams]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      void loadCustomers(query, controller.signal);
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, loadCustomers]);

  function openNewModal() {
    setCedula("");
    setFullName("");
    setPhone("");
    setFormError("");
    setCreated(null);
    setNewOpen(true);
  }

  function closeNewModal() {
    setNewOpen(false);
    if (created) {
      setCreated(null);
      setLoading(true);
      void loadCustomers(query);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!cedula.trim() || !fullName.trim() || !phone.trim()) {
      setFormError("Completa la cédula, el nombre y el teléfono.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const data = await apiRequest<{ customer: Customer; activation: ActivationInfo }>("/customers", {
        method: "POST",
        token,
        body: { cedula: cedula.trim(), full_name: fullName.trim(), phone: phone.trim() },
      });
      setCreated(data);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Clientes"
        subtitle="Busca por nombre, cédula o teléfono. Toca un cliente para ver su cartera."
        actions={
          <Button size="md" onClick={openNewModal}>
            <UserPlus className="h-5 w-5" />
            Nuevo cliente
          </Button>
        }
      />

      <div className="relative mb-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar por nombre, cédula o teléfono…"
          className="h-13 pl-11 text-base"
          inputMode="search"
          aria-label="Buscar clientes"
        />
      </div>

      {error && <Alert tone="error" className="mb-5">{error}</Alert>}

      {loading && customers.length === 0 ? (
        <LoadingBlock label="Cargando clientes…" />
      ) : customers.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={query.trim() ? "No encontramos clientes con esa búsqueda" : "Todavía no hay clientes"}
          description={
            query.trim()
              ? "Prueba con otra parte del nombre, la cédula sin puntos o el teléfono."
              : "Registra al primer cliente para empezar a llevar su cartera."
          }
          action={
            !query.trim() ? (
              <Button onClick={openNewModal}>
                <UserPlus className="h-5 w-5" />
                Nuevo cliente
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="divide-y divide-stone-200 overflow-hidden">
          {customers.map((customer) => (
            <Link
              key={customer.id}
              href={`/caja/clientes/${customer.id}`}
              className="flex items-center justify-between gap-3 px-4 py-4 transition hover:bg-cream-50 sm:px-5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-semibold text-stone-900">{customer.full_name}</p>
                  {customer.portal_active && (
                    <span className="rounded-full bg-cream-100 px-2 py-0.5 text-[11px] font-semibold text-stone-600">
                      Portal activo
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-sm text-stone-500">
                  C.C. {customer.cedula} · {phoneForDisplay(customer.phone)}
                </p>
                {customer.overdue_cents > 0 && (
                  <p className="mt-1 text-sm font-medium text-red-700">
                    Vencido {formatMoney(customer.overdue_cents)} ({customer.max_overdue_days}{" "}
                    {customer.max_overdue_days === 1 ? "día" : "días"})
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <div className="text-right">
                  <p className="font-display text-lg font-semibold text-stone-900">
                    {formatMoney(customer.balance_cents)}
                  </p>
                  <div className="mt-0.5 flex justify-end">
                    {customer.balance_cents > 0 ? (
                      <StatusPill status={customer.status} />
                    ) : (
                      <span className="text-xs font-medium text-stone-400">Sin saldo</span>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-stone-400" />
              </div>
            </Link>
          ))}
        </Card>
      )}

      <Modal
        open={newOpen}
        onClose={closeNewModal}
        title={created ? "Cliente registrado" : "Nuevo cliente"}
        description={
          created
            ? "Guarda o envía el enlace para que active su cuenta del portal."
            : "Solo necesitamos estos tres datos."
        }
      >
        {created ? (
          <div className="space-y-5">
            <Alert tone="success">
              <strong>{created.customer.full_name}</strong> quedó registrado con la cédula{" "}
              {created.customer.cedula}.
            </Alert>
            <ActivationBox
              activation={created.activation}
              customerName={created.customer.full_name}
              phone={created.customer.phone}
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeNewModal}>
                Listo
              </Button>
              <Link href={`/caja/clientes/${created.customer.id}`}>
                <Button className="w-full sm:w-auto">Ver cartera del cliente</Button>
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4" noValidate>
            {formError && <Alert tone="error">{formError}</Alert>}
            <Field label="Cédula" required hint="Con o sin puntos; se guarda sin puntos.">
              <Input
                value={cedula}
                onChange={(event) => setCedula(event.target.value)}
                inputMode="numeric"
                autoFocus
                placeholder="Ej.: 1.020.304.050"
                disabled={saving}
              />
            </Field>
            <Field label="Nombre completo" required>
              <Input
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                placeholder="Ej.: Ana María Pérez"
                autoComplete="off"
                disabled={saving}
              />
            </Field>
            <Field label="Teléfono / WhatsApp" required hint="Celular de 10 dígitos preferiblemente.">
              <Input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                inputMode="tel"
                placeholder="Ej.: 300 123 4567"
                disabled={saving}
              />
            </Field>
            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={closeNewModal} disabled={saving}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Guardando…" : "Registrar cliente"}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export default function ClientesPage() {
  return (
    <Suspense fallback={<LoadingBlock label="Cargando clientes…" />}>
      <ClientesContent />
    </Suspense>
  );
}
