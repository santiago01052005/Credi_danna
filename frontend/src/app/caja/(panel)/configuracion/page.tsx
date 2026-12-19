"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Check, Copy, Info, Save, Store } from "lucide-react";

import { useStaff } from "@/components/staff-shell";
import {
  Alert,
  Button,
  Card,
  Field,
  Input,
  LoadingBlock,
  PageHeader,
  Textarea,
} from "@/components/ui";
import { ApiError, apiRequest, getErrorMessage } from "@/lib/api";
import { absoluteUrl, copyText } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import type { SettingsResponse, StoreSettings } from "@/lib/types";

export default function SettingsPage() {
  const { token, user } = useStaff();
  const isOwner = user.role === "owner";

  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [hours, setHours] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDays, setDueDays] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);

  const applySettings = (settings: StoreSettings) => {
    setStoreName(settings.store_name);
    setAddress(settings.address);
    setHours(settings.hours);
    setWhatsapp(settings.whatsapp_phone);
    setInstructions(settings.payment_instructions);
    setDueDays(String(settings.default_due_days));
    setUpdatedAt(settings.updated_at);
  };

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<SettingsResponse>("/settings", { token });
      applySettings(data.settings);
      setLoadError("");
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!isOwner) return;
    const days = Number.parseInt(dueDays, 10);
    if (storeName.trim().length < 2 || address.trim().length < 2 || hours.trim().length < 2) {
      setError("Completa el nombre de la tienda, la dirección y el horario.");
      return;
    }
    const phoneDigits = whatsapp.replace(/\D/g, "");
    if (phoneDigits.length < 7) {
      setError("Escribe un número de WhatsApp válido (mínimo 7 dígitos).");
      return;
    }
    if (instructions.trim().length < 2) {
      setError("Escribe las indicaciones de pago que verán los clientes.");
      return;
    }
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      setError("Los días de vencimiento deben estar entre 1 y 365.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<SettingsResponse>("/settings", {
        method: "PUT",
        token,
        body: {
          store_name: storeName.trim(),
          address: address.trim(),
          hours: hours.trim(),
          whatsapp_phone: stopDigits(whatsapp),
          payment_instructions: instructions.trim(),
          default_due_days: days,
        },
      });
      applySettings(result.settings);
      setNotice("Configuración guardada. Los clientes ya ven los datos actualizados en su portal.");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyPortal() {
    const ok = await copyText(absoluteUrl("/portal"));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  }

  if (loading) return <LoadingBlock label="Cargando configuración…" />;

  return (
    <div>
      <PageHeader
        title="Configuración"
        subtitle="Datos de la tienda que ven los clientes en su portal y reglas generales de la cartera."
      />

      {loadError && <Alert tone="error" className="mb-5">{loadError}</Alert>}
      {!isOwner && (
        <Alert tone="info" className="mb-5">
          Solo la dueña puede cambiar la configuración. Aquí puedes consultar los datos que ven los clientes.
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2 sm:p-6">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {notice && <Alert tone="success">{notice}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}

            <div className="flex items-center gap-2">
              <Store className="h-5 w-5 text-brand-700" />
              <h2 className="font-display text-lg font-semibold text-stone-900">Datos de la tienda</h2>
            </div>

            <Field label="Nombre de la tienda" required>
              <Input
                value={storeName}
                onChange={(event) => setStoreName(event.target.value)}
                maxLength={100}
                disabled={!isOwner || saving}
              />
            </Field>
            <Field label="Dirección" required>
              <Input
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                maxLength={200}
                disabled={!isOwner || saving}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Horario de atención" required>
                <Input
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                  maxLength={200}
                  disabled={!isOwner || saving}
                />
              </Field>
              <Field label="WhatsApp de la tienda" required hint="Se usa en el portal y en los recordatorios de pago.">
                <Input
                  value={whatsapp}
                  onChange={(event) => setWhatsapp(event.target.value)}
                  inputMode="tel"
                  maxLength={30}
                  disabled={!isOwner || saving}
                />
              </Field>
            </div>

            <Field label="Indicaciones de pago" required hint="Se muestran en el portal del cliente: cómo y dónde pagar su abono.">
              <Textarea
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                maxLength={1000}
                rows={4}
                disabled={!isOwner || saving}
              />
            </Field>

            <Field
              label="Días de vencimiento por defecto"
              required
              hint="Se propone esta fecha al vender a crédito. Entre 1 y 365 días. Cada crédito puede cambiarla al momento de la venta."
            >
              <Input
                type="number"
                min={1}
                max={365}
                value={dueDays}
                onChange={(event) => setDueDays(event.target.value)}
                disabled={!isOwner || saving}
                className="max-w-36"
              />
            </Field>

            {isOwner ? (
              <div className="flex items-center justify-between gap-3 border-t border-stone-100 pt-4">
                <p className="text-xs text-stone-500">
                  Última actualización: {updatedAt ? formatDateTime(updatedAt) : "—"}
                </p>
                <Button type="submit" disabled={saving}>
                  <Save className="h-4 w-4" />
                  {saving ? "Guardando…" : "Guardar configuración"}
                </Button>
              </div>
            ) : (
              <p className="border-t border-stone-100 pt-4 text-xs text-stone-500">
                Última actualización: {updatedAt ? formatDateTime(updatedAt) : "—"}
              </p>
            )}
          </form>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-display text-lg font-semibold text-stone-900">Portal del cliente</h2>
            <p className="mt-1 text-sm text-stone-600">
              Tus clientes entran aquí para ver su saldo y sus abonos. Cada uno recibe un enlace de activación desde su ficha.
            </p>
            <div className="mt-3 rounded-xl bg-cream-100 px-3 py-2 font-mono text-xs break-all text-stone-700">
              {absoluteUrl("/portal")}
            </div>
            <Button variant="secondary" size="sm" className="mt-3" onClick={handleCopyPortal}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Enlace copiado" : "Copiar enlace"}
            </Button>
          </Card>

          <Card className="p-5">
            <div className="flex items-start gap-2.5">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-brand-700" />
              <div className="text-sm text-stone-600">
                <p className="font-semibold text-stone-800">Pagos en línea: no disponibles</p>
                <p className="mt-1">
                  En esta etapa los abonos se registran manualmente en caja (efectivo o transferencia). La pasarela de pago en línea (Wompi) queda para una siguiente fase.
                </p>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function stopDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}
