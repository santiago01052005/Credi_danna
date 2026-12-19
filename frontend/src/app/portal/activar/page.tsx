"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";

import { Brand } from "@/components/brand";
import { Alert, Button, Card, Field, Input, LoadingBlock } from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { savePortalSession } from "@/lib/auth";
import type { Customer } from "@/lib/types";

function extractToken(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  try {
    if (value.includes("token=")) {
      const url = new URL(value, window.location.origin);
      return (url.searchParams.get("token") ?? "").trim();
    }
  } catch {
    // Si no es una URL, se usa tal cual.
  }
  return value;
}

function ActivateForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialToken = searchParams.get("token") ?? "";
  const [tokenInput, setTokenInput] = useState(initialToken);
  const [cedula, setCedula] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const token = extractToken(tokenInput);
    if (!token) {
      setError("Falta el enlace o código de activación. Ábrelo desde el mensaje que te envió la tienda o pégalo aquí.");
      return;
    }
    if (!cedula.trim()) {
      setError("Escribe tu número de cédula.");
      return;
    }
    if (password.length < 8) {
      setError("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("Las dos contraseñas no coinciden.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<{ access_token: string; customer: Customer }>("/auth/portal/activate", {
        method: "POST",
        body: { token, cedula: cedula.trim(), password },
      });
      savePortalSession(data.access_token, data.customer);
      router.replace("/portal/cuenta");
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-cream-50">
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 py-5">
        <Brand compact />
        <Link
          href="/portal"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-stone-600 hover:bg-cream-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Volver
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16">
        <div className="mb-5">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-800">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-stone-900">
            Activa tu cuenta
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Crea tu contraseña para consultar tu cartera en Tienda Danna. El enlace sirve una sola vez y vence en 72 horas.
          </p>
        </div>

        <Card className="p-5 sm:p-7">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <Field
              label="Enlace o código de activación"
              required
              hint="Se llena solo al abrir el enlace que te compartió la tienda. También puedes pegar el enlace completo aquí."
            >
              <Input
                value={tokenInput}
                onChange={(event) => setTokenInput(event.target.value)}
                placeholder="Pega aquí el enlace o código"
                autoComplete="off"
                disabled={loading}
              />
            </Field>
            <Field label="Tu cédula" required hint="La misma con la que estás registrado en la tienda.">
              <Input
                value={cedula}
                onChange={(event) => setCedula(event.target.value)}
                inputMode="numeric"
                autoComplete="username"
                placeholder="Ej.: 1020304050"
                disabled={loading}
              />
            </Field>
            <Field label="Crea tu contraseña" required hint="Mínimo 8 caracteres. No uses una contraseña fácil de adivinar.">
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                disabled={loading}
              />
            </Field>
            <Field label="Repite tu contraseña" required>
              <Input
                type="password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                autoComplete="new-password"
                disabled={loading}
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? "Activando…" : "Activar mi cuenta"}
            </Button>
          </form>
        </Card>

        <p className="mt-5 text-center text-xs text-stone-500">
          ¿El enlace ya venció o no lo tienes? Pide uno nuevo en la tienda.
        </p>
      </main>
    </div>
  );
}

export default function ActivatePage() {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><LoadingBlock /></div>}>
      <ActivateForm />
    </Suspense>
  );
}
