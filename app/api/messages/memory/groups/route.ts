import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentAdminContext } from "@/lib/auth";
import { memoryStatus } from "@/lib/memory-http";
import { groupSchema } from "@/lib/memory-input";
import { listGroups, retireGroup, saveGroup } from "@/lib/memory-items";
import { libraryReader, withLibraryLock } from "@/lib/memory-server";

export const runtime = "nodejs";

/** Groups of cars that share memory, and models worth making one of. */
export async function GET() {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  if ((await libraryReader(context.workspace.id)) !== "memory") return NextResponse.json({ error: "NOT_ENABLED" }, { status: 409 });
  return NextResponse.json(await listGroups(context.workspace.id), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = groupSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const actor = { name: context.user.name, source: "owner" as const };
  const saved = await withLibraryLock(context.workspace.id, async (tx, reader) =>
    reader === "memory" ? saveGroup(tx, context.workspace.id, parsed.data, actor) : { ok: false as const, error: "NOT_ENABLED" },
  );
  if (!saved.ok) return NextResponse.json({ error: saved.error }, { status: memoryStatus(saved.error) });
  return NextResponse.json({ id: saved.id, ...(await listGroups(context.workspace.id)) });
}

export async function DELETE(request: Request) {
  const context = await requireCurrentAdminContext().catch(() => null);
  if (!context) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const parsed = z.object({ id: z.string().trim().min(1), seen: z.string(), memories: z.array(z.string()).max(1000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION_ERROR" }, { status: 400 });
  const actor = { name: context.user.name, source: "owner" as const };
  const done = await withLibraryLock(context.workspace.id, async (tx, reader) =>
    reader === "memory" ? retireGroup(tx, context.workspace.id, parsed.data, actor) : { ok: false as const, error: "NOT_ENABLED" },
  );
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: memoryStatus(done.error) });
  return NextResponse.json({ trashed: done.trashed, ...(await listGroups(context.workspace.id)) });
}
