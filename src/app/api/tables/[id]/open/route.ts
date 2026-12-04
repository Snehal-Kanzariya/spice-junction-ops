import { handle, parseId, readBody } from "@/lib/api";
import { getFloorState, openTable } from "@/modules/tables/service";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req);
  return handle(() => {
    openTable(parseId(id), body.partySize);
    return getFloorState();
  });
}
