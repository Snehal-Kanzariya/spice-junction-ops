import { notFound } from "next/navigation";
import { BillScreen } from "@/modules/billing/components/BillScreen";

export const metadata = { title: "Bill · Spice Junction Ops" };

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const billId = Number(id);
  if (!Number.isInteger(billId) || billId < 1) notFound();
  return <BillScreen billId={billId} />;
}
