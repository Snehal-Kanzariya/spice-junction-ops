import { handle, parseId, readBody } from "@/lib/api";
import { getBill, setDiscount } from "@/modules/billing/bills";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req);
  return handle(() => {
    const billId = parseId(id);
    setDiscount(billId, body);
    return getBill(billId);
  });
}
