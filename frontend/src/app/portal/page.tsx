"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, UserRound } from "lucide-react";

import { Brand } from "@/components/brand";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { getPortalSession, savePortalSession } from "@/lib/auth";
import type { Customer } from "@/lib/types";

export default function PortalLoginPage() {
  const router = useRouter();
  const [cedula, setCedula] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (getPortalSession()) router.replace("/portal/cuenta");
  }, [router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!cedula.trim() || !password) {
      setError("Escribe tu cédula y tu contraseña.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<{ access_token: string; customer: Customer }>("/auth/portal/login", {
        method: "POST",
        body: { cedula: cedula.trim(), password },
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
          href="/"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-stone-600 hover:bg-cream-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Inicio
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-16">
        <div className="mb-5">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-800">
            <UserRound className="h-6 w-6" />
          </div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-stone-900">
            Portal del cliente
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Consulta tu saldo, tus compras a crédito y el historial de abonos de Tienda Danna.
          </p>
        </div>

        <Card className="p-5 sm:p-7">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Cédula" required>
              <Input
                value={cedula}
                onChange={(event) => setCedula(event.target.value)}
                inputMode="numeric"
                autoComplete="username"
                placeholder="Ej.: 1020304050"
                autoFocus
                disabled={loading}
              />
            </Field>
            <Field label="Contraseña" required>
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                placeholder="Tu contraseña"
                disabled={loading}
              />
            </Field>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? "Entrando…" : "Ver mi cuenta"}
            </Button>
          </form>
        </Card>

        <div className="mt-5 rounded-2xl border border-stone-200 bg-white/70 px-5 py-4 text-center">
          <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full bg-cream-100 text-stone-600">
            <KeyRound className="h-4 w-4" />
          </div>
          <p className="mt-2 text-sm font-semibold text-stone-800">¿Primera vez en el portal?</p>
          <p className="mt-1 text-sm text-stone-600">
            Pide en la tienda tu enlace de activación y crea tu contraseña.
          </p>
          <Link href="/portal/activar" className="mt-3 inline-block">
            <Button variant="secondary" size="sm">Ya tengo mi enlace</Button>
          </Link>
        </div>

        <p className="mt-6 text-center text-xs text-stone-500">
          ¿Eres de la tienda?{" "}
          <Link href="/caja/login" className="font-semibold text-brand-800 underline underline-offset-2">
            Entrar a caja
          </Link>
        </p>
      </main>
    </div>
  );
}
