import { notFound } from "next/navigation";

import { CustomerDetail } from "./customer-detail";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const customerId = Number(id);
  if (!Number.isInteger(customerId) || customerId <= 0) notFound();
  return <CustomerDetail customerId={customerId} />;
}
