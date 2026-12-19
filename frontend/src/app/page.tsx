import Link from "next/link";
import { ArrowRight, HandCoins, ShieldCheck, Store, UserRound } from "lucide-react";

import { Brand } from "@/components/brand";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-cream-50">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Brand />
        <Link
          href="/portal"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-stone-700 hover:bg-cream-100"
        >
          <UserRound className="h-4 w-4" />
          Portal de clientes
        </Link>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
        <section className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-700">
            Tienda Danna
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-tight tracking-tight text-stone-900 sm:text-5xl">
            La cartera de la tienda, clara y al día.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-stone-600 sm:text-lg">
            Registra ventas a crédito, abonos y saldos pendientes en un solo lugar.
            Lo que antes estaba en el libro, ahora se consulta en segundos.
          </p>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2">
          <Link
            href="/caja/login"
            className="group flex flex-col justify-between rounded-3xl border border-brand-200 bg-brand-800 p-6 text-white shadow-md transition hover:bg-brand-900 sm:p-8"
          >
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15">
                <Store className="h-6 w-6" />
              </div>
              <h2 className="mt-5 font-display text-2xl font-semibold">Caja de la tienda</h2>
              <p className="mt-2 text-sm leading-relaxed text-brand-100">
                Para la dueña y los cajeros: clientes, créditos, abonos y vencidos.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-white">
              Entrar a caja <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </span>
          </Link>

          <Link
            href="/portal"
            className="group flex flex-col justify-between rounded-3xl border border-stone-200 bg-white p-6 shadow-sm transition hover:border-brand-200 hover:shadow-md sm:p-8"
          >
            <div>
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-100 text-brand-800">
                <UserRound className="h-6 w-6" />
              </div>
              <h2 className="mt-5 font-display text-2xl font-semibold text-stone-900">Portal del cliente</h2>
              <p className="mt-2 text-sm leading-relaxed text-stone-600">
                Consulta tu saldo, tus compras a crédito y el historial de abonos.
              </p>
            </div>
            <span className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-brand-800">
              Consultar mi cuenta <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </span>
          </Link>
        </section>

        <section className="mt-10 grid gap-3 border-t border-stone-200 pt-8 text-sm text-stone-600 sm:grid-cols-3">
          <div className="flex items-start gap-2.5">
            <HandCoins className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <p>Abonos en efectivo o transferencia, aplicados al saldo más antiguo.</p>
          </div>
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <p>Los movimientos no se borran: cada ajuste queda registrado.</p>
          </div>
          <div className="flex items-start gap-2.5">
            <Store className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
            <p>Pensado para usarse en el mostrador, con teclado y escáner.</p>
          </div>
        </section>
      </main>
    </div>
  );
}
