import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

export type UserRole = "admin" | "reception";

export interface AuthUser {
  username: string;
  role: UserRole;
  displayName: string;
}

const SESSION_COOKIE_NAME = "oliver_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getSessionSecret(): string {
  return (
    process.env.OLIVER_SESSION_SECRET ||
    "oliver-beauty-lounge-internal-session-key-2026"
  );
}

function getUsers(): Array<AuthUser & { password: string }> {
  return [
    {
      username: "admin",
      password: process.env.OLIVER_ADMIN_PASSWORD || "admin123",
      role: "admin",
      displayName: "مدير النظام",
    },
    {
      username: "reception",
      password: process.env.OLIVER_RECEPTION_PASSWORD || "reception123",
      role: "reception",
      displayName: "الاستقبال",
    },
  ];
}

export function verifyCredentials(
  username: string,
  password: string
): AuthUser | null {
  const normalized = username.trim().toLowerCase();
  const match = getUsers().find((u) => u.username === normalized);
  if (!match) return null;

  const a = Buffer.from(password, "utf8");
  const b = Buffer.from(match.password, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  return {
    username: match.username,
    role: match.role,
    displayName: match.displayName,
  };
}

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
}

export function createSessionToken(user: AuthUser): string {
  const payload = {
    username: user.username,
    role: user.role,
    displayName: user.displayName,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = signPayload(encoded);
  return `${encoded}.${sig}`;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

export function getSessionUser(req: IncomingMessage): AuthUser | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx === -1) return null;

  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = signPayload(encoded);

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as AuthUser & { exp: number };
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    if (parsed.role !== "admin" && parsed.role !== "reception") return null;
    return {
      username: parsed.username,
      role: parsed.role,
      displayName: parsed.displayName,
    };
  } catch {
    return null;
  }
}

export function setSessionCookie(res: ServerResponse, token: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`
  );
}

export function clearSessionCookie(res: ServerResponse): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`
  );
}

export function canReceptionAccess(pathname: string, method: string): boolean {
  if (pathname === "/api/events" && method === "GET") return true;
  if (pathname === "/api/calendar" && method === "GET") return true;

  // Clients: view + add only
  if (pathname === "/api/clients" && (method === "GET" || method === "POST")) {
    return true;
  }
  if (pathname.startsWith("/api/clients/") && method === "GET") {
    return true;
  }

  // Appointments: view + add + availability check only
  if (
    pathname === "/api/appointments" &&
    (method === "GET" || method === "POST")
  ) {
    return true;
  }
  if (
    pathname === "/api/appointments/availability" &&
    method === "GET"
  ) {
    return true;
  }
  if (pathname.startsWith("/api/appointments/") && method === "GET") {
    return true;
  }

  // Read-only reference data needed for booking appointments
  if (pathname === "/api/staff" && method === "GET") return true;
  if (pathname === "/api/services" && method === "GET") return true;
  if (pathname === "/api/settings" && method === "GET") return true;

  return false;
}
