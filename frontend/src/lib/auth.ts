import type { Customer, StaffUser } from "./types";

const STAFF_TOKEN_KEY = "danna_staff_token";
const STAFF_USER_KEY = "danna_staff_user";
const PORTAL_TOKEN_KEY = "danna_portal_token";
const PORTAL_CUSTOMER_KEY = "danna_portal_customer";

function readJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export interface StaffSession {
  token: string;
  user: StaffUser;
}

export interface PortalSession {
  token: string;
  customer: Customer;
}

export function getStaffSession(): StaffSession | null {
  if (typeof window === "undefined") return null;
  const token = window.localStorage.getItem(STAFF_TOKEN_KEY);
  const user = readJson<StaffUser>(STAFF_USER_KEY);
  if (!token || !user) return null;
  return { token, user };
}

export function saveStaffSession(token: string, user: StaffUser): void {
  window.localStorage.setItem(STAFF_TOKEN_KEY, token);
  window.localStorage.setItem(STAFF_USER_KEY, JSON.stringify(user));
}

export function saveStaffUser(user: StaffUser): void {
  window.localStorage.setItem(STAFF_USER_KEY, JSON.stringify(user));
}

export function clearStaffSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STAFF_TOKEN_KEY);
  window.localStorage.removeItem(STAFF_USER_KEY);
}

export function getPortalSession(): PortalSession | null {
  if (typeof window === "undefined") return null;
  const token = window.localStorage.getItem(PORTAL_TOKEN_KEY);
  const customer = readJson<Customer>(PORTAL_CUSTOMER_KEY);
  if (!token || !customer) return null;
  return { token, customer };
}

export function savePortalSession(token: string, customer: Customer): void {
  window.localStorage.setItem(PORTAL_TOKEN_KEY, token);
  window.localStorage.setItem(PORTAL_CUSTOMER_KEY, JSON.stringify(customer));
}

export function clearPortalSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(PORTAL_TOKEN_KEY);
  window.localStorage.removeItem(PORTAL_CUSTOMER_KEY);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Sigue con el método alternativo.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.focus();
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

export function absoluteUrl(path: string): string {
  if (typeof window === "undefined") return path;
  return `${window.location.origin}${path}`;
}
