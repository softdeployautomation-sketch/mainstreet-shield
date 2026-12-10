import { revalidatePath } from "next/cache";

/**
 * Invalidate the server-rendered dashboard surfaces after a company-scoped
 * asset or group mutation. Client components still call router.refresh();
 * this closes the server cache gap so navigation cannot serve stale data.
 */
export function revalidateDashboardData() {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/assets");
}
