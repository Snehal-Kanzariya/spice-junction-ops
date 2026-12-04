import { handle, parseId } from "@/lib/api";
import { getTableDetail } from "@/modules/tables/service";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => getTableDetail(parseId(id)));
}
