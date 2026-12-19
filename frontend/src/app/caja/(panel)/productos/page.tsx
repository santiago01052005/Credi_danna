"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Package, Pencil, Plus, Search } from "lucide-react";

import { useStaff } from "@/components/staff-shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
} from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { Product, ProductsResponse } from "@/lib/types";

type Editing = { mode: "new" } | { mode: "edit"; product: Product } | null;

function moneyToCents(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  return Number(digits) * 100;
}

export default function ProductsPage() {
  const { token, user } = useStaff();
  const isOwner = user.role === "owner";

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");

  const [editing, setEditing] = useState<Editing>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [barcode, setBarcode] = useState("");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await apiRequest<Product[]>("/products", { token });
      setProducts(data);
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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (product) =>
        product.name.toLowerCase().includes(q) || (product.barcode ?? "").toLowerCase().includes(q),
    );
  }, [products, query]);

  function openNew() {
    setName("");
    setPrice("");
    setBarcode("");
    setActive(true);
    setFormError("");
    setEditing({ mode: "new" });
  }

  function openEdit(product: Product) {
    setName(product.name);
    setPrice(String(Math.round(product.price_cents / 100)));
    setBarcode(product.barcode ?? "");
    setActive(product.active);
    setFormError("");
    setEditing({ mode: "edit", product });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (name.trim().length < 2) {
      setFormError("El nombre debe tener al menos 2 caracteres.");
      return;
    }
    const cents = moneyToCents(price);
    if (cents <= 0) {
      setFormError("Escribe un precio mayor a cero.");
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      const body = {
        name: name.trim(),
        price_cents: cents,
        barcode: barcode.trim() || null,
        active,
      };
      if (editing.mode === "new") {
        await apiRequest<ProductsResponse>("/products", { method: "POST", token, body });
        setNotice(`Producto “${name.trim()}” creado.`);
      } else {
        await apiRequest<ProductsResponse>(`/products/${editing.product.id}`, {
          method: "PATCH",
          token,
          body,
        });
        setNotice(`Producto “${name.trim()}” actualizado.`);
      }
      setEditing(null);
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Productos"
        subtitle="Catálogo para vender a crédito con escáner. Los precios se toman del catálogo al confirmar cada crédito."
        actions={
          isOwner ? (
            <Button onClick={openNew}>
              <Plus className="h-5 w-5" />
              Nuevo producto
            </Button>
          ) : undefined
        }
      />

      {!isOwner && (
        <Alert tone="info" className="mb-5">
          Solo la dueña puede crear, editar o desactivar productos. Puedes consultar el catálogo y sus precios.
        </Alert>
      )}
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
      {loadError && <Alert tone="error" className="mb-5">{loadError}</Alert>}

      <div className="relative mb-5">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar producto por nombre o código de barras…"
          className="pl-11"
          aria-label="Buscar productos"
        />
      </div>

      {loading ? (
        <LoadingBlock label="Cargando catálogo…" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title={products.length === 0 ? "El catálogo está vacío" : "Sin resultados"}
          description={
            products.length === 0
              ? isOwner
                ? "Crea los productos que más vendes a crédito para escanearlos en segundos."
                : "La dueña todavía no ha cargado productos."
              : "Prueba con otra palabra o con el código de barras."
          }
          action={
            isOwner && products.length === 0 ? (
              <Button onClick={openNew}>
                <Plus className="h-5 w-5" />
                Nuevo producto
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="divide-y divide-stone-200 overflow-hidden">
          {filtered.map((product) => (
            <div
              key={product.id}
              className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className={`font-semibold ${product.active ? "text-stone-900" : "text-stone-500 line-through"}`}>
                    {product.name}
                  </p>
                  {!product.active && <Badge tone="stone">Inactivo</Badge>}
                </div>
                <p className="mt-0.5 text-sm text-stone-500">
                  {product.barcode ? `Código ${product.barcode}` : "Sin código de barras"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <p className="font-display text-lg font-semibold text-stone-900">
                  {formatMoney(product.price_cents)}
                </p>
                {isOwner && (
                  <Button variant="secondary" size="sm" onClick={() => openEdit(product)} className="px-3">
                    <Pencil className="h-4 w-4" />
                    <span className="hidden sm:inline">Editar</span>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={editing !== null}
        onClose={() => {
          if (!saving) setEditing(null);
        }}
        title={editing?.mode === "edit" ? "Editar producto" : "Nuevo producto"}
        description={
          editing?.mode === "edit"
            ? "Los créditos ya registrados conservan el precio con el que se vendieron."
            : "Con el código de barras podrás escanearlo al vender a crédito."
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label="Nombre del producto" required>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={160}
              placeholder="Ej.: Arroz 500 g"
              autoFocus
              disabled={saving}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Precio de venta (COP)" required>
              <Input
                value={price}
                onChange={(event) => setPrice(event.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                placeholder="Ej.: 2500"
                disabled={saving}
              />
              {price && (
                <span className="mt-1 block text-xs font-medium text-stone-600">
                  Se venderá en {formatMoney(moneyToCents(price))}
                </span>
              )}
            </Field>
            <Field label="Código de barras" hint="Opcional. Escanéalo aquí para no digitar el número.">
              <Input
                value={barcode}
                onChange={(event) => setBarcode(event.target.value)}
                maxLength={64}
                placeholder="Ej.: 7701234567890"
                autoComplete="off"
                disabled={saving}
              />
            </Field>
          </div>
          <label className="flex items-center gap-3 rounded-xl border border-stone-200 bg-cream-50 px-4 py-3">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              disabled={saving}
              className="h-5 w-5 accent-[#1f6b3b]"
            />
            <span>
              <span className="block text-sm font-semibold text-stone-800">Producto activo</span>
              <span className="block text-xs text-stone-500">
                Si lo desactivas, no se podrá vender en nuevos créditos; los ya registrados no cambian.
              </span>
            </span>
          </label>
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando…" : editing?.mode === "edit" ? "Guardar cambios" : "Crear producto"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
