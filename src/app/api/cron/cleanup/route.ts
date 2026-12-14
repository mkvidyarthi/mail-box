import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/lib/api-response";
import {
  cleanupInactiveMailboxes,
  getInactiveMailboxStats,
  cleanupOldEmails,
  getOldEmailStats,
} from "@/jobs/cleanup-mailboxes";

// ── POST /api/cron/cleanup ─────────────────────────────────────────────────
// Cron job endpoint to clean up inactive mailboxes or old emails
// Secured with either CRON_SECRET header or Vercel's x-vercel-cron header
export async function POST(req: NextRequest) {
  try {
    // Verify cron secret for security
    // Accept either custom secret header or Vercel's cron header
    const cronSecret = req.headers.get("x-cron-secret");
    const vercelCron = req.headers.get("x-vercel-cron");

    if (cronSecret !== process.env.CRON_SECRET && !vercelCron) {
      return apiError("Unauthorized", 401);
    }

    const url = new URL(req.url);
    const dryRun = url.searchParams.get("dryRun") === "true";
    const type = url.searchParams.get("type") || "mailboxes";

    if (dryRun) {
      if (type === "emails") {
        const stats = await getOldEmailStats();
        return apiSuccess({
          dryRun: true,
          ...stats,
          message: "Dry run - no emails were deleted",
        });
      }
      const stats = await getInactiveMailboxStats();
      return apiSuccess({
        dryRun: true,
        ...stats,
        message: "Dry run - no mailboxes were deleted",
      });
    }

    if (type === "emails") {
      const result = await cleanupOldEmails();
      return apiSuccess(result);
    }

    const result = await cleanupInactiveMailboxes();
    return apiSuccess(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Cleanup failed";
    return apiError(message, 500);
  }
}

// ── GET /api/cron/cleanup ──────────────────────────────────────────────────
// Get statistics about inactive mailboxes or old emails
export async function GET(req: NextRequest) {
  try {
    // Verify cron secret for security
    // Accept either custom secret header or Vercel's cron header
    const cronSecret = req.headers.get("x-cron-secret");
    const vercelCron = req.headers.get("x-vercel-cron");

    if (cronSecret !== process.env.CRON_SECRET && !vercelCron) {
      return apiError("Unauthorized", 401);
    }

    const url = new URL(req.url);
    const type = url.searchParams.get("type") || "mailboxes";

    if (type === "emails") {
      const stats = await getOldEmailStats();
      return apiSuccess(stats);
    }

    const stats = await getInactiveMailboxStats();
    return apiSuccess(stats);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to get stats";
    return apiError(message, 500);
  }
}
