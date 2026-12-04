import { handle, parseId } from "@/lib/api";
import { getTableOrder } from "@/modules/billing/orders";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => getTableOrder(parseId(id)));
}
