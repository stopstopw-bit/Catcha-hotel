import { NextRequest, NextResponse } from "next/server";
import { getSessionFrom } from "@/lib/auth";
import { getEasySlipQuota, easySlipQuotaWarning } from "@/lib/slip-auto";

export const dynamic = "force-dynamic";

/** โควต้า EasySlip ตอนนี้ (GET /v2/info ไม่กินโควต้า) — หน้าตั้งค่าโชว์ให้เจ้าของเห็นตัวเลขจริง */
export async function GET(req: NextRequest) {
  if (!(await getSessionFrom(req))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const q = await getEasySlipQuota();
  if ("error" in q) return NextResponse.json({ ok: false, error: q.error });
  return NextResponse.json({ ok: true, quota: q, warning: easySlipQuotaWarning(q) });
}
