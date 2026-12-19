export type StaffRole = "owner" | "cashier";

export interface StaffUser {
  id: number;
  username: string;
  full_name: string;
  role: StaffRole;
  active: boolean;
  created_at: string;
}

export interface Customer {
  id: number;
  cedula: string;
  full_name: string;
  phone: string;
  portal_active: boolean;
  portal_activated_at: string | null;
  created_at: string;
}

export type AccountStatus = "current" | "overdue";
export type ChargeStatus = "pending" | "partial" | "overdue" | "paid" | "voided";

export interface CustomerOverview extends Customer {
  balance_cents: number;
  overdue_cents: number;
  max_overdue_days: number;
  status: AccountStatus;
  has_opening_balance: boolean;
}

export interface SaleItem {
  id: number;
  product_id: number | null;
  description: string;
  barcode: string | null;
  unit_price_cents: number;
  quantity: number;
  line_total_cents: number;
}

export interface Sale {
  id: number;
  number: string;
  customer_id: number;
  customer_name: string | null;
  cashier_name: string | null;
  due_date: string;
  total_cents: number;
  created_at: string;
  items: SaleItem[];
}

export interface Charge {
  entry_id: number;
  kind: "sale" | "opening_balance";
  is_opening_balance: boolean;
  sale_id: number | null;
  sale_number: string | null;
  date: string;
  due_date: string;
  total_cents: number;
  adjusted_cents: number;
  paid_cents: number;
  outstanding_cents: number;
  remaining_gross_cents: number;
  max_adjustable_cents: number;
  days_elapsed: number;
  overdue_days: number;
  status: ChargeStatus;
  note: string | null;
  created_by_name: string | null;
  items: SaleItem[];
}

export type EntryKind =
  | "sale"
  | "opening_balance"
  | "payment"
  | "sale_adjustment"
  | "sale_void"
  | "payment_reversal";

export interface HistoryEntry {
  id: number;
  entry_type: "charge" | "payment" | "adjustment";
  kind: EntryKind;
  amount_cents: number;
  occurred_at: string;
  due_date: string | null;
  sale_id: number | null;
  sale_number: string | null;
  method: "cash" | "transfer" | "online" | null;
  reference: string | null;
  note: string | null;
  created_by_name: string | null;
  reverses_entry_id: number | null;
  reversible_cents: number;
}

export interface Account {
  balance_cents: number;
  overdue_cents: number;
  max_overdue_days: number;
  status: AccountStatus;
  has_opening_balance: boolean;
  charges: Charge[];
  history: HistoryEntry[];
}

export interface CustomerDetail {
  customer: Customer;
  account: Account;
}

export interface StoreSettings {
  store_name: string;
  address: string;
  hours: string;
  whatsapp_phone: string;
  payment_instructions: string;
  default_due_days: number;
  updated_at: string;
}

export interface Product {
  id: number;
  barcode: string | null;
  name: string;
  price_cents: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ActivationInfo {
  token: string;
  expires_at: string;
  path: string;
}

export interface SaleCreateResponse {
  sale: Sale;
  new_balance_cents: number;
}

export interface PaymentReceipt {
  payment: {
    id: number;
    number: string;
    amount_cents: number;
    method: "cash" | "transfer";
    reference: string | null;
    note: string | null;
    occurred_at: string;
    customer_id: number;
    customer_name: string;
    created_by_name: string | null;
  };
  new_balance_cents: number;
}

export interface AdjustmentReceipt {
  adjustment: {
    id: number;
    kind: "sale_adjustment" | "sale_void";
    amount_cents: number;
    sale_id: number;
    sale_number: string;
    note: string;
    occurred_at: string;
    created_by_name: string | null;
    customer_name: string;
  };
  new_balance_cents: number;
}

export interface VoidReceipt {
  void: {
    id: number;
    amount_cents: number;
    sale_id: number;
    sale_number: string;
    note: string;
    occurred_at: string;
    created_by_name: string | null;
    customer_name: string;
  };
  new_balance_cents: number;
}

export interface ReversalReceipt {
  reversal: {
    id: number;
    amount_cents: number;
    note: string;
    occurred_at: string;
    reverses_entry_id: number;
    reverses_number: string | null;
    customer_id: number;
    customer_name: string;
    created_by_name: string | null;
  };
  new_balance_cents: number;
}

export interface OpeningReceipt {
  opening_balance: {
    entry_id: number;
    number: string;
    amount_cents: number;
    date: string;
    due_date: string | null;
    note: string;
    customer_id: number;
    customer_name: string;
  };
  new_balance_cents: number;
}

export interface DashboardSummary {
  date: string;
  credits_today_count: number;
  credits_today_cents: number;
  payments_today_count: number;
  payments_today_cents: number;
  overdue_customers: number;
  overdue_cents: number;
}

export interface OverdueItem {
  customer: Customer;
  balance_cents: number;
  overdue_cents: number;
  max_overdue_days: number;
  status: "overdue";
}

export interface PortalAccount {
  customer: Customer;
  account: Account;
  store: StoreSettings;
  online_payments_enabled: boolean;
}

export type ProductsResponse = { product: Product };
export type SettingsResponse = { settings: StoreSettings };
export type UsersResponse = { users?: StaffUser[]; user?: StaffUser };
