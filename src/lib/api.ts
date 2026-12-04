import "server-only";
import { NextResponse } from "next/server";
import { friendlyMessage, UserError } from "./errors";

/**
 * Every API response has the shape { ok: true, data } or { ok: false, message },
 * where `message` is always plain staff-friendly text (never a stack trace).
 */
export async function handle<T>(fn: () => T | Promise<T>) {
  try {
    const data = await fn();
    return NextResponse.json({ ok: true, data });
  } catch (err) {
    if (!(err instanceof UserError)) console.error("[api]", err); // details stay in the server log only
    return NextResponse.json(
      { ok: false, message: friendlyMessage(err) },
      { status: err instanceof UserError ? 400 : 500 }
    );
  }
}

/** Reads a JSON body, treating an empty or malformed body as {}. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return {};
  }
}

export function parseId(raw: string): number {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new UserError("That table could not be found.");
  return id;
}
