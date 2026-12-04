import { handle, parseId, readBody } from "@/lib/api";
import { addItem, getTableOrder, removeOne, setItemQuantity } from "@/modules/billing/orders";

// { action: "add" | "remove", menuItemId, targetTableId? }  or  { action: "set", orderItemId, quantity }
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req);
  return handle(() => {
    const tableId = parseId(id);
    if (body.action === "set") setItemQuantity(tableId, body.orderItemId, body.quantity);
    else if (body.action === "remove") removeOne(tableId, body.menuItemId, body.targetTableId);
    else addItem(tableId, body.menuItemId, body.targetTableId);
    return getTableOrder(tableId);
  });
}
