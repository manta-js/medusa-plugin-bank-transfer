import { MedusaError } from "@medusajs/framework/utils";
import {
  getBankTransferState,
  nativeOrder,
  ensurePersonalOrderSubmission,
  isBankProvider,
} from "./bank-transfer";

const fulfillmentPath =
  /^\/admin\/(?:b2b\/)?orders\/([^/]+)\/fulfillments(?:\/[^/]+\/shipments)?$/i;

/** Native and B2B order prefixes: an unpaid bank order is not prepared. */
export async function bankFulfillmentGate(req: any, _res: any, next: any) {
  if (req.method !== "POST") return next();
  const match = req.originalUrl
    .split("?")[0]
    .replace(/\/+$/, "")
    .match(fulfillmentPath);
  if (!match) return next();
  const native = await nativeOrder(req.scope, decodeURIComponent(match[1]));
  await ensurePersonalOrderSubmission(req.scope, native.id);
  const state = await getBankTransferState(req.scope, native.id);
  const bank = native.payment_collections?.some((c: any) =>
    [...(c.payment_sessions ?? []), ...(c.payments ?? [])].some((p: any) =>
      isBankProvider(p.provider_id ?? ""),
    ),
  );
  if (bank && !state)
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "Bank order awaits transfer confirmation",
    );
  if (state && !state.preparation_allowed)
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, state.message);
  return next();
}
