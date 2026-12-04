import { handle, parseId, readBody } from "@/lib/api";
import { getFloorState, setTableStatus } from "@/modules/tables/service";
import type { ManualStatus } from "@/modules/tables/types";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const body = await readBody(req);
  return handle(() => {
    setTableStatus(parseId(id), body.status as ManualStatus);
    return getFloorState();
  });
}
