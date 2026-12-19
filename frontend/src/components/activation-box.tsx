"use client";

import { useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";

import { Alert, Button } from "@/components/ui";
import { absoluteUrl, copyText } from "@/lib/auth";
import { formatDateTime, whatsappLink } from "@/lib/format";
import type { ActivationInfo } from "@/lib/types";

export function ActivationBox({
  activation,
  customerName,
  phone,
  title = "Enlace de activación del portal",
}: {
  activation: ActivationInfo;
  customerName: string;
  phone: string;
  title?: string;
}) {
  const [copied, setCopied] = useState(false);
  const url = absoluteUrl(activation.path);
  const first = customerName.split(" ")[0] || customerName;
  const message = `Hola ${first}, te saludamos de Tienda Danna. Para consultar tu saldo y tus abonos en el portal de clientes, entra a este enlace y crea tu contraseña: ${url} (el enlace vence en 72 horas y sirve una sola vez).`;

  async function handleCopy() {
    const ok = await copyText(url);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-stone-800">{title}</p>
      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-cream-50 px-3 py-2.5">
          <p className="break-all font-mono text-xs leading-relaxed text-stone-700">{url}</p>
        </div>
        <Button variant="secondary" size="md" onClick={handleCopy} className="shrink-0 px-3.5">
          {copied ? <Check className="h-5 w-5 text-brand-700" /> : <Copy className="h-5 w-5" />}
          <span className="hidden sm:inline">{copied ? "Copiado" : "Copiar"}</span>
        </Button>
      </div>
      <Alert tone="warning">
        Copia o envía este enlace ahora. Por seguridad no se puede volver a mostrar: si se pierde, genera uno nuevo.
        Vence el {formatDateTime(activation.expires_at)} y sirve una sola vez.
      </Alert>
      <div className="flex flex-wrap gap-2">
        <a
          href={whatsappLink(phone, message)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 text-sm font-semibold text-white hover:bg-brand-800"
        >
          <MessageCircle className="h-4 w-4" />
          Enviar por WhatsApp
        </a>
        <Button variant="secondary" size="sm" onClick={handleCopy}>
          <Copy className="h-4 w-4" />
          {copied ? "Enlace copiado" : "Copiar enlace"}
        </Button>
      </div>
    </div>
  );
}
