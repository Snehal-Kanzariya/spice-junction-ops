import { handle, parseId, readBody } from "@/lib/api";
import { getBill, payBill } from "@/modules/billing/bills";

// { methods: { "1": "cash", "2": "upi", ... } }
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req);
  return handle(() => {
    const billId = parseId(id);
    payBill(billId, body.methods);
    return getBill(billId);
  });
}
