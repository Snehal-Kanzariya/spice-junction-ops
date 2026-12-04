import { handle } from "@/lib/api";
import { getReport } from "@/modules/reports/service";

export const dynamic = "force-dynamic";

// GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD  (read-only)
export function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  return handle(() => getReport(searchParams.get("from"), searchParams.get("to") ?? searchParams.get("from")));
}
