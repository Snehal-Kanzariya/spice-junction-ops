import { handle } from "@/lib/api";
import { getFloorState } from "@/modules/tables/service";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(() => getFloorState());
}
