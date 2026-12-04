import { handle } from "@/lib/api";
import { getMenu } from "@/modules/billing/orders";

export const dynamic = "force-dynamic";

export function GET() {
  return handle(() => getMenu());
}
