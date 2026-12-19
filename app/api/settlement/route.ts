import { NextRequest, NextResponse } from "next/server";
import Users from "@app/_model/user.model";
import {
  filtersFromParams,
  isAdminRole,
  runSettlement,
  scopeFilters,
  sessionUser,
} from "@app/_lib/settlementEngine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PAGE_SIZES = [20, 25, 30, 50];

/**
 * GET /api/settlement
 *   filters: fromDate, toDate, users, kinds, sources, categories, statuses, search
 *   paging:  page, limit (20 | 25 | 30 | 50) — pages the user rows
 *   expand:  comma separated userIds whose entries should be returned
 */
export async function GET(req: NextRequest) {
  const me = sessionUser(req.headers.get("user"));
  if (!me) {
    return NextResponse.json({ type: "UNAUTHORIZED", message: "Please log in" }, { status: 401 });
  }
  try {
    const params = new URL(req.url).searchParams;
    const filters = scopeFilters(filtersFromParams(params), me);
    const limit = PAGE_SIZES.includes(Number(params.get("limit"))) ? Number(params.get("limit")) : 25;
    const expand = new Set((params.get("expand") || "").split(",").map((s) => s.trim()).filter(Boolean));

    const result = await runSettlement(filters);
    const total = result.users.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, Number(params.get("page")) || 1), totalPages);
    const users = result.users.slice((page - 1) * limit, page * limit);

    // A single user in the result is always expanded.
    if (result.users.length === 1) expand.add(result.users[0].userId);
    const entries: Record<string, unknown[]> = {};
    for (const u of users) {
      if (expand.has(u.userId)) entries[u.userId] = result.entries.filter((e) => e.userId === u.userId);
    }

    const userOptions = isAdminRole(me.role)
      ? ((await Users.find({}, { _id: 1, name: 1, role: 1 }).sort({ name: 1 }).lean()) as any[]).map((u) => ({
          value: String(u._id),
          label: String(u.name || "Unknown"),
        }))
      : [];

    return NextResponse.json({
      type: "SUCCESS",
      overview: result.overview,
      users,
      entries,
      range: result.range,
      pagination: { page, limit, total, totalPages, totalEntries: result.entries.length },
      userOptions,
      isAdmin: isAdminRole(me.role),
    });
  } catch (error) {
    console.error("[settlement] GET failed:", error);
    return NextResponse.json({ type: "ERROR", message: "Could not load the settlement report" }, { status: 500 });
  }
}
