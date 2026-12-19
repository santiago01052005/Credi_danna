"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Barcode,
  CalendarDays,
  CheckCircle2,
  Minus,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from "lucide-react";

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
  PageHeader,
} from "@/components/ui";
import { ApiError, apiRequest, getErrorMessage } from "@/lib/api";
import {
  addDaysISO,
  formatDate,
  formatMoney,
  newIdempotencyKey,
  todayBogotaISO,
} from "@/lib/format";
import type {
  Customer,
  CustomerDetail,
  CustomerOverview,
  Product,
  SaleCreateResponse,
  SettingsResponse,
} from "@/lib/types";

interface CartLine {
  key: string;
  product_id: number | null;
  description: string;
  barcode: string | null;
  unit_price_cents: number;
  quantity: number;
}

interface SelectedCustomer {
  customer: Customer;
  balance_cents: number;
}

function moneyToCents(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return 0;
  return Number(digits) * 100;
}

function lineKey(): string {
  return newIdempotencyKey();
}

function maxQty(current: number, delta: number): number {
  return Math.min(999, Math.max(1, current + delta));
}

function SaleBuilder() {
  const { token } = useStaff();
  const searchParams = useSearchParams();
  const scanRef = useRef<HTMLInputElement>(null);

  // Cliente
  const [selected, setSelected] = useState<SelectedCustomer | null>(null);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerResults, setCustomerResults] = useState<CustomerOverview[]>([]);
  const [searchingCustomers, setSearchingCustomers] = useState(false);
  const [loadingCustomer, setLoadingCustomer] = useState(false);
  const preselectedId = searchParams.get("cliente");

  // Productos / escáner
  const [code, setCode] = useState("");
  const [productResults, setProductResults] = useState<Product[]>([]);
  const [searchingProducts, setSearchingProducts] = useState(false);
  const [scanError, setScanError] = useState("");
  const [scanInfo, setScanInfo] = useState("");

  // Línea manual
  const [manualOpen, setManualOpen] = useState(false);
  const [manualDesc, setManualDesc] = useState("");
  const [manualPrice, setManualPrice] = useState("");
  const [manualQty, setManualQty] = useState("1");
  const [manualError, setManualError] = useState("");

  // Carrito
  const [cart, setCart] = useState<CartLine[]>([]);
  const [idemKey, setIdemKey] = useState(() => newIdempotencyKey());
  const [dueDate, setDueDate] = useState("");
  const [defaultDueDays, setDefaultDueDays] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<SaleCreateResponse | null>(null);

  // Configuración: vencimiento por defecto
  useEffect(() => {
    let cancelled = false;
    apiRequest<SettingsResponse>("/settings", { token })
      .then((data) => {
        if (cancelled) return;
        setDefaultDueDays(data.settings.default_due_days);
        setDueDate((current) => current || addDaysISO(todayBogotaISO(), data.settings.default_due_days));
      })
      .catch(() => {
        // Si falla, el usuario puede elegir la fecha manualmente.
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Cliente preseleccionado desde la cartera (?cliente=ID)
  useEffect(() => {
    if (!preselectedId) return;
    const id = Number(preselectedId);
    if (!Number.isInteger(id) || id <= 0) return;
    let cancelled = false;
    setLoadingCustomer(true);
    apiRequest<CustomerDetail>(`/customers/${id}`, { token })
      .then((data) => {
        if (cancelled) return;
        setSelected({ customer: data.customer, balance_cents: data.account.balance_cents });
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

  // Búsqueda de clientes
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
        .then((data) => setCustomerResults(data.slice(0, 8)))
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

  // Búsqueda de productos mientras se escribe
  useEffect(() => {
    const q = code.trim();
    if (!q) {
      setProductResults([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearchingProducts(true);
      apiRequest<Product[]>(`/products?q=${encodeURIComponent(q)}`, {
        token,
        signal: controller.signal,
      })
        .then((data) => setProductResults(data.filter((product) => product.active).slice(0, 6)))
        .catch((err) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setProductResults([]);
        })
        .finally(() => setSearchingProducts(false));
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [code, token]);

  function touchDraft() {
    setIdemKey(newIdempotencyKey());
    setError("");
  }

  const addProductToCart = useCallback((product: Product) => {
    touchDraft();
    setCart((prev) => {
      const existing = prev.find((line) => line.product_id === product.id);
      if (existing) {
        return prev.map((line) =>
          line.product_id === product.id
            ? { ...line, quantity: Math.min(999, line.quantity + 1) }
            : line,
        );
      }
      return [
        ...prev,
        {
          key: lineKey(),
          product_id: product.id,
          description: product.name,
          barcode: product.barcode,
          unit_price_cents: product.price_cents,
          quantity: 1,
        },
      ];
    });
    setCode("");
    setProductResults([]);
    setScanError("");
    setScanInfo(`${product.name} agregado al crédito.`);
    window.setTimeout(() => scanRef.current?.focus(), 0);
  }, []);

  async function handleScan() {
    const raw = code.trim();
    if (!raw) {
      scanRef.current?.focus();
      return;
    }
    setScanError("");
    setScanInfo("");
    try {
      const results = await apiRequest<Product[]>(`/products?q=${encodeURIComponent(raw)}`, { token });
      const exact = results.find((product) => product.barcode === raw);
      if (exact) {
        if (!exact.active) {
          setScanError(`“${exact.name}” está inactivo en el catálogo. Actívalo en Productos o agrégalo como línea manual.`);
          return;
        }
        addProductToCart(exact);
        return;
      }
      setScanError(`No encontramos “${raw}” en el catálogo. Revisa el código o agrégalo como línea manual.`);
    } catch (err) {
      setScanError(getErrorMessage(err));
    }
  }

  function changeQuantity(key: string, delta: number) {
    touchDraft();
    setCart((prev) =>
      prev.map((line) => (line.key === key ? { ...line, quantity: maxQty(line.quantity, delta) } : line)),
    );
  }

  function removeLine(key: string) {
    touchDraft();
    setCart((prev) => prev.filter((line) => line.key !== key));
  }

  function addManualLine(event: FormEvent) {
    event.preventDefault();
    setManualError("");
    const description = manualDesc.trim();
    const unit = moneyToCents(manualPrice);
    const quantity = Math.min(999, Math.max(1, Number.parseInt(manualQty, 10) || 0));
    if (description.length < 2) {
      setManualError("Escribe la descripción del producto (mínimo 2 caracteres).");
      return;
    }
    if (unit <= 0) {
      setManualError("Escribe un precio mayor a cero.");
      return;
    }
    if (!Number.isFinite(quantity) || quantity < 1) {
      setManualError("La cantidad debe ser al menos 1.");
      return;
    }
    touchDraft();
    setCart((prev) => [
      ...prev,
      {
        key: lineKey(),
        product_id: null,
        description,
        barcode: null,
        unit_price_cents: unit,
        quantity,
      },
    ]);
    setManualDesc("");
    setManualPrice("");
    setManualQty("1");
    setManualOpen(false);
  }

  const totalCents = useMemo(
    () => cart.reduce((sum, line) => sum + line.unit_price_cents * line.quantity, 0),
    [cart],
  );

  const today = todayBogotaISO();

  function resetForNextSale() {
    setReceipt(null);
    setCart([]);
    setCode("");
    setProductResults([]);
    setManualOpen(false);
    setManualDesc("");
    setManualPrice("");
    setManualQty("1");
    setScanError("");
    setScanInfo("");
    setError("");
    setIdemKey(newIdempotencyKey());
    setDueDate(
      defaultDueDays ? addDaysISO(todayBogotaISO(), defaultDueDays) : addDaysISO(todayBogotaISO(), 30),
    );
    window.setTimeout(() => scanRef.current?.focus(), 0);
  }

  async function confirmSale() {
    if (!selected) {
      setError("Primero selecciona el cliente.");
      return;
    }
    if (cart.length === 0) {
      setError("Agrega al menos un producto al crédito.");
      return;
    }
    if (!dueDate) {
      setError("Elige la fecha de vencimiento.");
      return;
    }
    if (dueDate < today) {
      setError("La fecha de vencimiento no puede ser anterior a hoy.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest<SaleCreateResponse>("/sales", {
        method: "POST",
        token,
        body: {
          customer_id: selected.customer.id,
          items: cart.map((line) =>
            line.product_id
              ? { product_id: line.product_id, quantity: line.quantity }
              : {
                  description: line.description,
                  unit_price_cents: line.unit_price_cents,
                  quantity: line.quantity,
                },
          ),
          due_date: dueDate,
          idempotency_key: idemKey,
        },
      });
      setReceipt(result);
      setCart([]);
      setCode("");
      setProductResults([]);
      setIdemKey(newIdempotencyKey());
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(getErrorMessage(err));
      if (!(err instanceof ApiError) || err.status !== 0) {
        // Si el servidor rechazó el intento, la próxima clave debe ser nueva.
        setIdemKey(newIdempotencyKey());
      }
    } finally {
      setSaving(false);
    }
  }

  // -------------------- Comprobante de venta --------------------
  if (receipt) {
    const sale = receipt.sale;
    return (
      <div className="mx-auto max-w-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 text-brand-800">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-semibold text-stone-900 sm:text-3xl">
              Crédito registrado
            </h1>
            <p className="text-sm text-stone-600">
              Comprobante {sale.number} · {sale.created_at ? formatDate(sale.created_at) : ""}
            </p>
          </div>
        </div>

        <Card className="overflow-hidden">
          <div className="border-b border-stone-200 px-5 py-4 sm:px-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Cliente</p>
            <p className="mt-0.5 font-semibold text-stone-900">{sale.customer_name ?? selected?.customer.full_name}</p>
            {selected && <p className="text-sm text-stone-500">C.C. {selected.customer.cedula}</p>}
          </div>

          <ul className="divide-y divide-stone-100 px-5 sm:px-6">
            {sale.items.map((item) => (
              <li key={item.id} className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="font-medium text-stone-900">{item.description}</p>
                  <p className="text-sm text-stone-500">
                    {item.quantity} × {formatMoney(item.unit_price_cents)}
                  </p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums text-stone-900">
                  {formatMoney(item.line_total_cents)}
                </p>
              </li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-stone-200 bg-cream-50 px-5 py-4 sm:px-6">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold text-stone-800">Total del crédito</span>
              <span className="font-display text-2xl font-semibold text-stone-900">{formatMoney(sale.total_cents)}</span>
            </div>
            <div className="flex items-baseline justify-between text-sm text-stone-600">
              <span>Fecha de vencimiento</span>
              <span className="font-semibold text-stone-800">{formatDate(sale.due_date)}</span>
            </div>
            <div className="flex items-baseline justify-between border-t border-stone-200 pt-2 text-sm text-stone-600">
              <span>Saldo total del cliente</span>
              <span className="font-display text-xl font-semibold text-brand-800">
                {formatMoney(receipt.new_balance_cents)}
              </span>
            </div>
          </div>
        </Card>

        <div className="mt-5 grid gap-2 sm:grid-cols-3">
          <Link href={`/caja/clientes/${sale.customer_id}`}>
            <Button className="w-full">Ver cartera del cliente</Button>
          </Link>
          <Link href={`/caja/abonos/nuevo?cliente=${sale.customer_id}`}>
            <Button variant="secondary" className="w-full">Registrar abono</Button>
          </Link>
          <Button variant="secondary" onClick={resetForNextSale} className="w-full">
            Hacer otro crédito
          </Button>
        </div>
        <p className="mt-3 text-center text-xs text-stone-500">
          El comprobante queda en el historial del cliente. Puedes imprimir esta pantalla si lo necesitas.
        </p>
      </div>
    );
  }

  // -------------------- Formulario de venta --------------------
  const newBalance = (selected?.balance_cents ?? 0) + totalCents;

  return (
    <div>
      <PageHeader
        title="Vender a crédito"
        subtitle="Escanea los productos, elige el cliente y confirma. El precio se toma del catálogo al confirmar."
      />

      {error && <Alert tone="error" className="mb-5">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* 1. Cliente */}
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">1</span>
              <h2 className="font-display text-lg font-semibold text-stone-900">Cliente</h2>
            </div>

            {selected ? (
              <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold text-stone-900">{selected.customer.full_name}</p>
                  <p className="text-sm text-stone-600">
                    C.C. {selected.customer.cedula} · Saldo actual {formatMoney(selected.balance_cents)}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSelected(null);
                    setCustomerQuery("");
                    setCustomerResults([]);
                    touchDraft();
                  }}
                  className="shrink-0 self-start sm:self-auto"
                >
                  <X className="h-4 w-4" />
                  Cambiar cliente
                </Button>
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
                    placeholder="Buscar cliente por nombre, cédula o teléfono…"
                    className="pl-11"
                    autoComplete="off"
                  />
                </div>
                {customerQuery.trim().length >= 2 && (
                  <div className="mt-2 overflow-hidden rounded-xl border border-stone-200 bg-white">
                    {searchingCustomers ? (
                      <p className="px-4 py-3 text-sm text-stone-500">Buscando…</p>
                    ) : customerResults.length === 0 ? (
                      <div className="px-4 py-3 text-sm text-stone-600">
                        No encontramos clientes.{" "}
                        <Link href="/caja/clientes?nuevo=1" className="font-semibold text-brand-800 underline">
                          Registrar cliente nuevo
                        </Link>
                      </div>
                    ) : (
                      <ul className="divide-y divide-stone-100">
                        {customerResults.map((customer) => (
                          <li key={customer.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setSelected({ customer, balance_cents: customer.balance_cents });
                                setCustomerQuery("");
                                setCustomerResults([]);
                                touchDraft();
                              }}
                              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-cream-50"
                            >
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-stone-900">{customer.full_name}</span>
                                <span className="block text-sm text-stone-500">C.C. {customer.cedula} · {customer.phone}</span>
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
                  ¿Cliente nuevo?{" "}
                  <Link href="/caja/clientes?nuevo=1" className="font-semibold text-brand-800 underline">
                    Regístralo primero aquí
                  </Link>{" "}
                  y vuelve a esta pantalla.
                </p>
              </div>
            )}
          </Card>

          {/* 2. Productos */}
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">2</span>
                <h2 className="font-display text-lg font-semibold text-stone-900">Productos</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setManualOpen((value) => !value);
                  setManualError("");
                }}
                className="text-sm font-semibold text-brand-800 underline underline-offset-2"
              >
                {manualOpen ? "Ocultar línea manual" : "Producto sin código / precio manual"}
              </button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleScan();
              }}
              className="flex gap-2"
            >
              <div className="relative min-w-0 flex-1">
                <Barcode className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400" />
                <Input
                  ref={scanRef}
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setScanError("");
                    setScanInfo("");
                  }}
                  placeholder="Escanea el código o escribe para buscar por nombre…"
                  className="pl-11"
                  autoComplete="off"
                  autoFocus
                  aria-label="Código de barras o nombre del producto"
                />
              </div>
              <Button type="submit" variant="secondary" className="shrink-0 px-4" disabled={!code.trim()}>
                Agregar
              </Button>
            </form>

            {scanError && <Alert tone="error" className="mt-3">{scanError}</Alert>}
            {scanInfo && <Alert tone="success" className="mt-3">{scanInfo}</Alert>}

            {code.trim() && (
              <div className="mt-3 overflow-hidden rounded-xl border border-stone-200">
                {searchingProducts ? (
                  <p className="px-4 py-3 text-sm text-stone-500">Buscando en el catálogo…</p>
                ) : productResults.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-stone-600">
                    Sin coincidencias activas en el catálogo. Presiona Enter si escaneaste un código o agrega una línea manual.
                  </p>
                ) : (
                  <ul className="divide-y divide-stone-100">
                    {productResults.map((product) => (
                      <li key={product.id}>
                        <button
                          type="button"
                          onClick={() => addProductToCart(product)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-cream-50"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-stone-900">{product.name}</span>
                            <span className="block text-sm text-stone-500">
                              {product.barcode ? `Código ${product.barcode}` : "Sin código de barras"}
                            </span>
                          </span>
                          <span className="shrink-0 font-semibold text-stone-900">{formatMoney(product.price_cents)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {manualOpen && (
              <form onSubmit={addManualLine} className="mt-4 space-y-3 rounded-xl border border-stone-200 bg-cream-50 p-4" noValidate>
                <p className="text-sm font-semibold text-stone-800">Línea manual (producto sin código o con precio especial)</p>
                {manualError && <Alert tone="error">{manualError}</Alert>}
                <Field label="Descripción" required>
                  <Input
                    value={manualDesc}
                    onChange={(event) => setManualDesc(event.target.value)}
                    placeholder="Ej.: Domicilio / Producto a granel"
                    maxLength={160}
                    disabled={saving}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Precio unitario (COP)" required className="sm:col-span-2">
                    <Input
                      value={manualPrice}
                      onChange={(event) => setManualPrice(event.target.value.replace(/[^\d]/g, ""))}
                      inputMode="numeric"
                      placeholder="Ej.: 15000"
                    />
                  </Field>
                  <Field label="Cantidad" required>
                    <Input
                      type="number"
                      min={1}
                      max={999}
                      value={manualQty}
                      onChange={(event) => setManualQty(event.target.value)}
                    />
                  </Field>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-stone-600">
                    {manualPrice ? `Total línea: ${formatMoney(moneyToCents(manualPrice) * (Number.parseInt(manualQty, 10) || 0))}` : "Escribe el precio para ver el total."}
                  </p>
                  <Button type="submit" size="sm">
                    <Plus className="h-4 w-4" />
                    Agregar línea manual
                  </Button>
                </div>
              </form>
            )}
          </Card>

          {/* 3. Carrito */}
          <Card className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-sm font-bold text-white">3</span>
              <h2 className="font-display text-lg font-semibold text-stone-900">
                Productos del crédito {cart.length > 0 && <span className="font-sans text-sm font-medium text-stone-500">({cart.length})</span>}
              </h2>
            </div>

            {cart.length === 0 ? (
              <EmptyState
                icon={<ShoppingCart className="h-5 w-5" />}
                title="Aún no has agregado productos"
                description="Escanea un código de barras o busca el producto por nombre. También puedes agregar una línea manual."
              />
            ) : (
              <ul className="divide-y divide-stone-100">
                {cart.map((line) => (
                  <li key={line.key} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-medium text-stone-900">{line.description}</p>
                      <p className="text-sm text-stone-500">
                        {formatMoney(line.unit_price_cents)} c/u
                        {line.barcode ? ` · Código ${line.barcode}` : " · Línea manual"}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => changeQuantity(line.key, -1)}
                          disabled={line.quantity <= 1}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-cream-100 disabled:opacity-40"
                          aria-label={`Quitar una unidad de ${line.description}`}
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-9 text-center text-base font-semibold tabular-nums" aria-label="Cantidad">
                          {line.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => changeQuantity(line.key, 1)}
                          disabled={line.quantity >= 999}
                          className="flex h-10 w-10 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700 hover:bg-cream-100 disabled:opacity-40"
                          aria-label={`Agregar una unidad de ${line.description}`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      <p className="w-28 text-right font-semibold tabular-nums text-stone-900">
                        {formatMoney(line.unit_price_cents * line.quantity)}
                      </p>
                      <button
                        type="button"
                        onClick={() => removeLine(line.key)}
                        className="flex h-10 w-10 items-center justify-center rounded-lg text-stone-500 hover:bg-red-50 hover:text-red-700"
                        aria-label={`Quitar ${line.description}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        {/* Resumen y confirmación */}
        <div className="lg:col-span-1">
          <Card className="p-5 lg:sticky lg:top-32">
            <h2 className="font-display text-lg font-semibold text-stone-900">Resumen del crédito</h2>

            <div className="mt-4 space-y-2">
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-stone-600">Cliente</span>
                <span className="text-right font-semibold text-stone-900">
                  {selected ? selected.customer.full_name : "Sin seleccionar"}
                </span>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <span className="text-stone-600">Productos</span>
                <span className="font-semibold tabular-nums text-stone-900">{formatMoney(totalCents)}</span>
              </div>
            </div>

            <div className="mt-4 border-t border-stone-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Total a crédito</p>
              <p className="mt-1 font-display text-4xl font-semibold tracking-tight text-stone-900">
                {formatMoney(totalCents)}
              </p>
            </div>

            <div className="mt-4">
              <Field label="Fecha de vencimiento" required>
                <Input
                  type="date"
                  value={dueDate}
                  min={today}
                  onChange={(event) => {
                    setDueDate(event.target.value);
                    touchDraft();
                  }}
                />
              </Field>
              {defaultDueDays !== null && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDueDate(addDaysISO(today, defaultDueDays));
                      touchDraft();
                    }}
                    className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-cream-100"
                  >
                    En {defaultDueDays} días
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDueDate(addDaysISO(today, 15));
                      touchDraft();
                    }}
                    className="rounded-full border border-stone-300 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:bg-cream-100"
                  >
                    En 15 días
                  </button>
                </div>
              )}
              <p className="mt-2 flex items-start gap-1.5 text-xs text-stone-500">
                <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Vence el {dueDate ? formatDate(dueDate) : "—"}. Si no pagas en esa fecha, el saldo pasa a vencidos.
              </p>
            </div>

            {selected && (
              <div className="mt-4 rounded-xl bg-cream-100 px-4 py-3 text-sm">
                <div className="flex justify-between gap-3 text-stone-600">
                  <span>Saldo actual</span>
                  <span className="tabular-nums">{formatMoney(selected.balance_cents)}</span>
                </div>
                <div className="mt-1 flex justify-between gap-3 font-semibold text-stone-900">
                  <span>Nuevo saldo</span>
                  <span className="tabular-nums">{formatMoney(newBalance)}</span>
                </div>
              </div>
            )}

            {cart.length > 0 && !selected && (
              <p className="mt-3 text-sm font-medium text-amber-800">Selecciona el cliente para confirmar.</p>
            )}

            <Button
              size="lg"
              className="mt-4 w-full"
              onClick={() => void confirmSale()}
              disabled={saving || cart.length === 0 || !selected || !dueDate}
            >
              {saving ? "Registrando crédito…" : "Confirmar crédito"}
            </Button>
            <p className="mt-2 text-center text-xs text-stone-500">
              Al confirmar se registra la deuda y el cliente puede consultarla en su portal.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default function NewSalePage() {
  return (
    <Suspense fallback={<LoadingBlock label="Preparando la venta…" />}>
      <SaleBuilder />
    </Suspense>
  );
}
