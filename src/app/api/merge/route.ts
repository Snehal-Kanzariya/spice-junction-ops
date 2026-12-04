import { handle, readBody } from "@/lib/api";
import { getFloorState, mergeTables } from "@/modules/tables/service";

export async function POST(req: Request) {
  const body = await readBody(req);
  return handle(() => {
    mergeTables(body.tableIds, body.partySize);
    return getFloorState();
  });
}
