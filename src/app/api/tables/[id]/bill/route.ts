import { handle, parseId } from "@/lib/api";
import { generateBill } from "@/modules/billing/bills";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => generateBill(parseId(id)));
}
