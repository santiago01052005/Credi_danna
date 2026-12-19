"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, ShieldAlert, UserCog } from "lucide-react";

import { useStaff } from "@/components/staff-shell";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Input,
  LoadingBlock,
  Modal,
  PageHeader,
  Select,
} from "@/components/ui";
import { apiRequest, getErrorMessage } from "@/lib/api";
import { saveStaffUser } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import type { StaffRole, StaffUser } from "@/lib/types";

type Editing = { mode: "new" } | { mode: "edit"; target: StaffUser } | null;

function roleLabel(role: StaffRole): string {
  return role === "owner" ? "Dueña / administrador" : "Cajero";
}

export default function TeamPage() {
  const { token, user } = useStaff();
  const isOwner = user.role === "owner";

  const [users, setUsers] = useState<StaffUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");

  const [editing, setEditing] = useState<Editing>(null);
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("cashier");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const load = useCallback(async () => {
    if (!isOwner) {
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<StaffUser[]>("/users", { token });
      setUsers(data);
      setLoadError("");
    } catch (err) {
      setLoadError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [isOwner, token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!isOwner) {
    return (
      <div>
        <PageHeader title="Equipo" />
        <Alert tone="warning">
          <span className="inline-flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Solo la dueña puede administrar los usuarios de la caja.</span>
          </span>
        </Alert>
      </div>
    );
  }

  function openNew() {
    setUsername("");
    setFullName("");
    setPassword("");
    setRole("cashier");
    setActive(true);
    setFormError("");
    setEditing({ mode: "new" });
  }

  function openEdit(target: StaffUser) {
    setUsername(target.username);
    setFullName(target.full_name);
    setPassword("");
    setRole(target.role);
    setActive(target.active);
    setFormError("");
    setEditing({ mode: "edit", target });
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (fullName.trim().length < 2) {
      setFormError("Escribe el nombre completo.");
      return;
    }
    if (editing.mode === "new") {
      if (username.trim().length < 3) {
        setFormError("El usuario debe tener al menos 3 caracteres (letras minúsculas, números, punto, guion o guion bajo).");
        return;
      }
      if (password.length < 8) {
        setFormError("La contraseña debe tener al menos 8 caracteres.");
        return;
      }
    } else if (password && password.length < 8) {
      setFormError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }

    setSaving(true);
    setFormError("");
    try {
      if (editing.mode === "new") {
        await apiRequest("/users", {
          method: "POST",
          token,
          body: {
            username: username.trim().toLowerCase(),
            full_name: fullName.trim(),
            password,
            role,
          },
        });
        setNotice(`Usuario “${username.trim().toLowerCase()}” creado.`);
      } else {
        const body: Record<string, unknown> = {
          full_name: fullName.trim(),
          role,
          active,
        };
        if (password) body.password = password;
        await apiRequest(`/users/${editing.target.id}`, { method: "PATCH", token, body });
        if (editing.target.id === user.id) {
          // Mantiene sincronizado el nombre guardado para la próxima carga.
          saveStaffUser({ ...user, full_name: fullName.trim(), role });
        }
        setNotice(`Usuario “${editing.target.username}” actualizado.`);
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
        title="Equipo"
        subtitle="Usuarios que pueden entrar a la caja. La dueña administra todo; los cajeros registran clientes, créditos y abonos."
        actions={
          <Button onClick={openNew}>
            <Plus className="h-5 w-5" />
            Nuevo usuario
          </Button>
        }
      />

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

      {loading ? (
        <LoadingBlock label="Cargando usuarios…" />
      ) : users.length === 0 ? (
        <Card className="p-8 text-center text-stone-600">
          <b>No se pudieron cargar los usuarios.</b>
        </Card>
      ) : (
        <div className="space-y-3">
          {users.map((item) => (
            <Card key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-cream-100 text-brand-800">
                  <UserCog className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold text-stone-900">{item.full_name}</p>
                    {item.id === user.id && <Badge tone="blue">Tú</Badge>}
                    {!item.active && <Badge tone="stone">Inactivo</Badge>}
                    <Badge tone={item.role === "owner" ? "green" : "amber"}>{roleLabel(item.role)}</Badge>
                  </div>
                  <p className="mt-0.5 text-sm text-stone-500">
                    Usuario <span className="font-mono">{item.username}</span> · Desde {formatDate(item.created_at)}
                  </p>
                </div>
              </div>
              <Button variant="secondary" size="sm" onClick={() => openEdit(item)} className="self-start sm:self-auto">
                <Pencil className="h-4 w-4" />
                Editar
              </Button>
            </Card>
          ))}
        </div>
      )}

      <p className="mt-5 text-xs text-stone-500">
        Debe existir siempre al menos una dueña activa y no puedes desactivar tu propia cuenta mientras la estás usando.
        Si un cajero olvida su contraseña, cámbiala aquí mismo.
      </p>

      <Modal
        open={editing !== null}
        onClose={() => {
          if (!saving) setEditing(null);
        }}
        title={editing?.mode === "edit" ? "Editar usuario" : "Nuevo usuario"}
        description={
          editing?.mode === "edit"
            ? `Cuenta de ${editing.target.full_name}`
            : "La persona entrará a la caja con este usuario y contraseña."
        }
      >
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label="Nombre completo" required>
            <Input
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              maxLength={120}
              placeholder="Ej.: María Cajera"
              autoFocus
              disabled={saving}
            />
          </Field>
          {editing?.mode === "new" ? (
            <Field
              label="Usuario"
              required
              hint="De 3 a 30 caracteres: minúsculas, números, punto, guion o guion bajo. Sin espacios."
            >
              <Input
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoCapitalize="none"
                autoComplete="off"
                placeholder="Ej.: maria.cajera"
                disabled={saving}
              />
            </Field>
          ) : (
            <div className="rounded-xl bg-cream-100 px-4 py-2.5 text-sm text-stone-600">
              Usuario de acceso: <span className="font-mono font-semibold text-stone-800">{username}</span>
            </div>
          )}
          <Field label="Rol" required>
            <Select value={role} onChange={(event) => setRole(event.target.value as StaffRole)} disabled={saving}>
              <option value="cashier">Cajero — clientes, créditos y abonos</option>
              <option value="owner">Dueña / administrador — todo, incluidos ajustes y usuarios</option>
            </Select>
          </Field>
          <Field
            label={editing?.mode === "edit" ? "Nueva contraseña" : "Contraseña"}
            required={editing?.mode === "new"}
            hint={
              editing?.mode === "edit"
                ? "Déjala vacía para conservar la contraseña actual. Mínimo 8 caracteres."
                : "Mínimo 8 caracteres. Compártela por un medio seguro."
            }
          >
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              placeholder={editing?.mode === "edit" ? "Dejar vacío para no cambiarla" : "Mínimo 8 caracteres"}
              disabled={saving}
            />
          </Field>
          {editing?.mode === "edit" && (
            <label className="flex items-center gap-3 rounded-xl border border-stone-200 bg-cream-50 px-4 py-3">
              <input
                type="checkbox"
                checked={active}
                onChange={(event) => setActive(event.target.checked)}
                disabled={saving}
                className="h-5 w-5 accent-[#1f6b3b]"
              />
              <span>
                <span className="block text-sm font-semibold text-stone-800">Usuario activo</span>
                <span className="block text-xs text-stone-500">
                  Si lo desactivas, no podrá iniciar sesión y sus sesiones abiertas dejarán de servir.
                </span>
              </span>
            </label>
          )}
          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando…" : editing?.mode === "edit" ? "Guardar cambios" : "Crear usuario"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
