export type BankReviewStatus = "pending" | "approved" | "rejected";
/** Empty radio filters remain registered so the native editor can open, but
 * they never become an invalid or client-only API filter. */
export function bankReviewStatus(filtering: Record<string, unknown>): BankReviewStatus | "all" {
  const value = filtering.status;
  return value === "pending" || value === "approved" || value === "rejected" ? value : "all";
}
