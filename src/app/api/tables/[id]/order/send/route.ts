import { handle, parseId } from "@/lib/api";
import { getTableOrder, sendToKitchen } from "@/modules/billing/orders";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => {
    const tableId = parseId(id);
    const sent = sendToKitchen(tableId);
    return { sent, order: getTableOrder(tableId) };
  });
}
