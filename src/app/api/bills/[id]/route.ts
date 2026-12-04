import { handle, parseId } from "@/lib/api";
import { getBill } from "@/modules/billing/bills";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => getBill(parseId(id)));
}
