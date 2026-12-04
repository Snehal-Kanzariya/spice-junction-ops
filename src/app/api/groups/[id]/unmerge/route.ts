import { handle, parseId } from "@/lib/api";
import { getFloorState, unmergeGroup } from "@/modules/tables/service";

export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return handle(() => {
    unmergeGroup(parseId(id));
    return getFloorState();
  });
}
