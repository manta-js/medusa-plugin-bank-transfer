import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";

export type BankMerchantSegment = "personal" | "company";
export interface BankMerchantScope {
  /** Applied inside the native database query, before count and pagination. */
  submissionFilter(segment: BankMerchantSegment): Record<string, unknown>;
  /** Validate durable attribution before any detail, proof or mutation. Opposite scope is 404. */
  assertOrderScope(input: { order_id: string; segment: BankMerchantSegment }): Promise<void>;
}

/** Optional host integration. Must revalidate current membership and persisted
 * Company attribution on EVERY call; metadata and browser company IDs are not authority. */
export interface BankTransferAccess {
  merchantScope?: BankMerchantScope;
  /** Legacy integration only; never used to infer the personal complement. */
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


function merchantScope(scope: MedusaContainer, segment: BankMerchantSegment): BankMerchantScope | null {
  const adapter = bankTransferAccess(scope);
  const integration = adapter?.merchantScope;
  if (integration && typeof integration.submissionFilter === "function" && typeof integration.assertOrderScope === "function") return integration;
  if (segment === "company" || adapter || scope.hasRegistration?.("b2b_core"))
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Bank tracking requires the current merchant scope adapter");
  return null;
}

export function bankMerchantSubmissionFilter(scope: MedusaContainer, segment: BankMerchantSegment): Record<string, unknown> {
  const integration = merchantScope(scope, segment);
  if (!integration) return {};
  const filter = integration.submissionFilter(segment);
  if (!filter || typeof filter !== "object" || Array.isArray(filter) || !Object.keys(filter).length)
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Bank merchant scope predicate is missing");
  return filter;
}

export async function assertBankMerchantOrderScope(scope: MedusaContainer, orderId: string, segment: BankMerchantSegment): Promise<void> {
  await merchantScope(scope, segment)?.assertOrderScope({ order_id: orderId, segment });
}
