import { handle, parseId, readBody } from "@/lib/api";
import { getBill, setSplit } from "@/modules/billing/bills";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req);
  return handle(() => {
    const billId = parseId(id);
    setSplit(billId, body.mode, body.guests);
    return getBill(billId);
  });
}
