import { notFound } from "next/navigation";
import { TableDetailView } from "@/modules/tables/components/TableDetailView";

export const metadata = { title: "Table · Spice Junction Ops" };

export default async function TablePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tableId = Number(id);
  if (!Number.isInteger(tableId) || tableId < 1) notFound();
  return <TableDetailView tableId={tableId} />;
}
