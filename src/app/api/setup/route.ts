import type { NextRequest } from "next/server";
import { apiError, apiSuccess } from "@/lib/api-response";
import { UserRepository } from "@/repositories/user.repository";
import { AuthService } from "@/services/auth.service";
import { UserRegistrationSchema } from "@/types";
import { existsSync, unlinkSync } from "fs";
import { join } from "path";

const SETUP_STATUS_CACHE_FILE = join(process.cwd(), ".setup-status-cache.json");

function clearSetupStatusCache(): void {
  try {
    if (existsSync(SETUP_STATUS_CACHE_FILE)) {
      unlinkSync(SETUP_STATUS_CACHE_FILE);
    }
  } catch (error) {
    // Ignore cache deletion errors
  }
}

export async function POST(req: NextRequest) {
  try {
    // Prevent access if setup is already complete
    const ownerCount = await UserRepository.countOwners();
    if (ownerCount > 0) {
      return apiError(
        "Setup is already complete. Please use /api/auth/login.",
        403,
      );
    }

    const body = await req.json();
    const parseResult = UserRegistrationSchema.safeParse(body);

    if (!parseResult.success) {
      return apiError(parseResult.error.issues[0].message, 400);
    }

    const user = await AuthService.registerUser(parseResult.data);

    // Clear the setup status cache since setup is now complete
    clearSetupStatusCache();

    // Setup complete, user is OWNER
    return apiSuccess({ user }, 201);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "An unexpected error occurred";
    return apiError(message, 500);
  }
}
