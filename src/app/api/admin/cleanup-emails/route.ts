import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/lib/api-response";
import { AUTH_CONFIG } from "@/lib/auth";
import { SessionService } from "@/services/session.service";
import { EmailRepository } from "@/repositories/email.repository";

// ── POST /api/admin/cleanup-emails ───────────────────────────────────────
// Private — requires OWNER or ADMIN role
export async function POST(req: NextRequest) {
  try {
    const sessionToken = req.cookies.get(AUTH_CONFIG.session.cookieName)?.value;
    if (!sessionToken) return apiError("Not authenticated", 401);

    const sessionData = await SessionService.getSessionAndUser(sessionToken);
    if (!sessionData) return apiError("Session expired", 401);

    const userRole = sessionData.user.role;
    if (userRole !== "OWNER" && userRole !== "ADMIN") {
      return apiError("You do not have permission to cleanup emails", 403);
    }

    const payload = await req.json();
    const hours = payload.hours ? parseInt(payload.hours, 10) : 48;

    if (isNaN(hours) || hours <= 0) {
      return apiError("Invalid hours parameter. Must be a positive number.", 400);
    }

    const protectedAddresses = ["info@scems.in", "mahendra@scems.in"];
    const cutoffDate = new Date();
    cutoffDate.setHours(cutoffDate.getHours() - hours);

    const countBefore = await EmailRepository.hardDeleteOlderThan(cutoffDate, protectedAddresses);

    return apiSuccess({
      emailsDeleted: countBefore.count,
      hours,
      cutoffDate: cutoffDate.toISOString(),
      protectedAddresses,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to cleanup emails";
    return apiError(message, 500);
  }
}
