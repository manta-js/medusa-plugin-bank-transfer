import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";

/** Optional host integration. Must revalidate current membership and persisted
 * Company attribution on EVERY call; metadata and browser company IDs are not authority. */
export interface BankTransferAccess {
  /** Trusted server-side predicate, applied before merchant list count/page. */
  merchantSubmissionFilter?(): Record<string, unknown>;
  assertResourceAccess(input: {
    customer_id: string;
    resource_type: "cart" | "order";
    resource_id: string;
    company_id?: string;
  }): Promise<void>;
}
export function bankTransferAccess(
  scope: MedusaContainer,
): BankTransferAccess | null {
  return scope.hasRegistration?.("bankTransferAccess")
    ? scope.resolve<BankTransferAccess>("bankTransferAccess")
    : null;
}
export async function assertBankResourceAccess(
  scope: MedusaContainer,
  type: "cart" | "order",
  resource: any,
  customerId?: string,
) {
  // Omitted customer denotes the authenticated merchant path, never a Store request.
  if (!customerId) return;
  const adapter = bankTransferAccess(scope);
  if (adapter) {
    // Always invoke the host: a native Order's editable metadata can omit its Company.
    await adapter.assertResourceAccess({
      customer_id: customerId,
      resource_type: type,
      resource_id: resource.id,
      company_id: resource.metadata?.b2b_context?.company_id,
    });
    return;
  }
  if (resource.metadata?.b2b_context)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Company bank transfers require the host access adapter",
    );
  if (resource.customer_id !== customerId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Bank resource is not owned by this customer",
    );
}
