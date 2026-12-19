"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";

import { Brand } from "@/components/brand";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { ApiError, apiRequest, getErrorMessage } from "@/lib/api";
import { getStaffSession, saveStaffSession } from "@/lib/auth";
import type { StaffUser } from "@/lib/types";

export default function StaffLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (getStaffSession()) router.replace("/caja");
  }, [router]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!username.trim() || !password) {
      setError("Escribe tu usuario y tu contraseña.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await apiRequest<{ access_token: string; user: StaffUser }>("/auth/staff/login", {
        method: "POST",
        body: { username: username.trim(), password },
      });
      saveStaffSession(data.access_token, data.user);
      router.replace("/caja");
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setError(err.message);
      } else {
        setError(getErrorMessage(err));
      }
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
          <h1 className="font-display text-3xl font-semibold tracking-tight text-stone-900">
            Caja de la tienda
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Entra con el usuario que te entregó la dueña.
          </p>
        </div>

        <Card className="p-5 sm:p-7">
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {error && <Alert tone="error">{error}</Alert>}
            <Field label="Usuario" required>
              <Input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                autoCapitalize="none"
                autoFocus
                placeholder="Ej.: danna"
                disabled={loading}
              />
            </Field>
            <Field label="Contraseña" required>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  placeholder="Tu contraseña"
                  disabled={loading}
                  className="pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-cream-100 hover:text-stone-800"
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </div>
            </Field>
            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? "Entrando…" : "Entrar"}
            </Button>
          </form>
        </Card>

        <p className="mt-6 text-center text-sm text-stone-600">
          ¿Eres cliente?{" "}
          <Link href="/portal" className="font-semibold text-brand-800 underline underline-offset-2">
            Consulta tu cuenta aquí
          </Link>
        </p>
      </main>
    </div>
  );
}
