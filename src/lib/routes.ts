import { bankMerchantSubmissionFilter, assertBankMerchantOrderScope, type BankMerchantSegment } from "./access";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  MedusaError,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { getBankCapabilities } from "./capabilities";
import { createBankCartPaymentSession } from "./cart-payment";
import {
  bankSettingsSchema,
  getBankSettings,
  saveBankSettings,
  getPersonalResource,
  ensurePersonalOrderSubmission,
  getBankTransferState,
  getBankTransferProjections,
  isBankProvider,
  listResourceProofs,
  listBankTransferProofs,
  uploadBankProof,
  bankService,
  reviewBankTransfer,
  nativeOrder,
} from "./bank-transfer";
import { recordBankReceipt } from "./receipts";
const actor = (req: MedusaRequest) =>
  (req as MedusaRequest & { auth_context: { actor_id: string } }).auth_context
    .actor_id;
function parse<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      result.error.issues.map((e) => e.message).join("; "),
    );
  return result.data;
}
export async function adminSettings(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    bank_transfer_settings: await getBankSettings(req.scope),
    bank_transfer_capability: await getBankCapabilities(req.scope),
  });
}
export async function updateSettings(req: MedusaRequest, res: MedusaResponse) {
  return res.json({
    bank_transfer_settings: await saveBankSettings(
      req.scope,
      parse(bankSettingsSchema, req.body),
      actor(req),
    ),
  });
}
export const storeSettings = adminSettings;
async function personalOrder(req: MedusaRequest) {
  const order = await getPersonalResource(
    req.scope,
    "order",
    req.params.order_id,
    actor(req),
  );
  await ensurePersonalOrderSubmission(req.scope, order.id);
  return order;
}
async function orderView(req: MedusaRequest, order: any, admin = false) {
  const state = await getBankTransferState(req.scope, order.id);
  const { metadata, payment_collections, ...publicOrder } = order;
  return {
    order: admin ? order : publicOrder,
    bank_transfer: state,
    proofs: state
      ? state.proof
        ? [state.proof]
        : []
      : await listBankTransferProofs(req.scope, order.id),
    bank_transfer_settings:
      state?.settings ?? (await getBankSettings(req.scope)),
  };
}
export async function storeOrder(req: MedusaRequest, res: MedusaResponse) {
  return res.json(await orderView(req, await personalOrder(req)));
}
async function merchantOrder(req: MedusaRequest, res: MedusaResponse, segment: BankMerchantSegment) {
  await assertBankMerchantOrderScope(req.scope, req.params.order_id, segment);
  const order = await nativeOrder(req.scope, req.params.order_id);
  if (segment === "personal") await ensurePersonalOrderSubmission(req.scope, order.id);
  return res.json(await orderView(req, order, true));
}
export async function storeCart(req: MedusaRequest, res: MedusaResponse) {
  const cart = await getPersonalResource(
    req.scope,
    "cart",
    req.params.cart_id,
    actor(req),
  );
  const settings = await getBankSettings(req.scope),
    session = cart.payment_collection?.payment_sessions?.find((s: any) =>
      isBankProvider(s.provider_id),
    );
  if (cart.completed_at) {
    const { data } = await req.scope
      .resolve<any>(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "order_cart",
        fields: ["order_id"],
        filters: { cart_id: cart.id },
      });
    if (data[0]?.order_id) {
      const order = await getPersonalResource(
        req.scope,
        "order",
        data[0].order_id,
        actor(req),
      );
      await ensurePersonalOrderSubmission(req.scope, order.id);
      return res.json({ cart, ...(await orderView(req, order)) });
    }
  }
  return res.json({
    cart,
    proofs: await listResourceProofs(req.scope, "cart", cart.id),
    bank_transfer: null,
    bank_transfer_settings: {
      ...settings,
      instructions: session?.data?.instructions ?? settings.instructions,
      reference: session?.data?.reference,
    },
  });
}
const proofBody = z
  .object({
    filename: z.string().min(1).max(180),
    content_base64: z
      .string()
      .min(1)
      .max(Math.ceil((5 * 1024 * 1024) / 3) * 4),
  })
  .strict();
export async function storeUpload(req: MedusaRequest, res: MedusaResponse) {
  const type = req.params.cart_id ? "cart" : "order",
    id = req.params.cart_id ?? req.params.order_id;
  await getPersonalResource(req.scope, type, id, actor(req));
  return res.status(201).json({
    proof: await uploadBankProof(req.scope, {
      resource_type: type,
      resource_id: id,
      customer_id: actor(req),
      ...parse(proofBody, req.body),
    }),
  });
}
async function download(
  req: MedusaRequest,
  res: MedusaResponse,
  store: boolean,
  segment: BankMerchantSegment = "personal",
) {
  const type = req.params.cart_id ? "cart" : "order",
    id = req.params.cart_id ?? req.params.order_id;
  if (store) await getPersonalResource(req.scope, type, id, actor(req));
  else {
    await assertBankMerchantOrderScope(req.scope, id, segment);
    await nativeOrder(req.scope, id);
  }
  const [proof] = await bankService(req.scope).listBankTransferProofs({
    id: req.params.proof_id,
    resource_type: type,
    resource_id: id,
  });
  if (!proof)
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Bank proof not found");
  res.setHeader("Content-Type", proof.mime_type);
  res.setHeader(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${encodeURIComponent(proof.filename)}`,
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.send(Buffer.from(proof.content_base64, "base64"));
}
export const storeDownload = (req: MedusaRequest, res: MedusaResponse) =>
  download(req, res, true);
export const adminDownload = (req: MedusaRequest, res: MedusaResponse) =>
  download(req, res, false);
export const adminCompanyDownload = (req: MedusaRequest, res: MedusaResponse) =>
  download(req, res, false, "company");
export async function storePaymentSession(
  req: MedusaRequest,
  res: MedusaResponse,
) {
  const input = parse(
    z
      .object({
        provider_id: z
          .string()
          .regex(/^pp_bank-transfer_/)
          .default("pp_bank-transfer_bank"),
      })
      .strict(),
    req.body ?? {},
  );
  await getPersonalResource(req.scope, "cart", req.params.cart_id, actor(req));
  return res.json(
    await createBankCartPaymentSession(req.scope, {
      cart_id: req.params.cart_id,
      customer_id: actor(req),
      provider_id: input.provider_id,
    }),
  );
}
async function merchantList(req: MedusaRequest, res: MedusaResponse, segment: BankMerchantSegment) {
  const { limit, offset, status, order_id, q, order } = parse(
    z.object({
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
      status: z.enum(["pending", "approved", "rejected"]).optional(),
      order_id: z.string().trim().min(1).max(120).optional(),
      q: z.string().trim().min(1).max(20).regex(/^#?[1-9]\d*$/, "Search by order number").refine(value => Number.isSafeInteger(Number(value.replace(/^#/, ""))), "Order number is too large").optional(),
      order: z.enum(["created_at", "-created_at", "status", "-status"]).default("-created_at"),
    }).strict(),
    req.query ?? {},
  );
  const filter = bankMerchantSubmissionFilter(req.scope, segment);
  const predicates: Record<string, unknown>[] = Object.keys(filter).length ? [filter] : [];
  if (q) {
    const matching = await req.scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({
      entity: "order", fields: ["id"], filters: { display_id: Number(q.replace(/^#/, "")) }, pagination: { take: 2 },
    });
    if (matching.data.length > 1) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Order number is ambiguous");
    predicates.push({ order_id: { $in: matching.data.map((record: { id: string }) => record.id) } });
  }
  const descending = order.startsWith("-");
  const field = descending ? order.slice(1) : order;
  const [rows, count] = await bankService(req.scope).listAndCountBankTransferSubmissions(
    { committed: true, ...(status ? { status } : {}), ...(order_id ? { order_id } : {}), ...(predicates.length ? { $and: predicates } : {}) },
    { order: { [field]: descending ? "DESC" : "ASC", id: "DESC" }, take: limit, skip: offset },
  );
  const projections = await getBankTransferProjections(
    req.scope,
    rows.map((row) => row.order_id),
  );
  return res.json({
    bank_transfers: rows.map((row) => {
      const projection = projections.get(row.order_id)!;
      return { ...projection.state, order: projection.order, created_at: row.created_at };
    }),
    count, limit, offset,
  });
}
async function merchantReview(req: MedusaRequest, res: MedusaResponse, segment: BankMerchantSegment) {
  await assertBankMerchantOrderScope(req.scope, req.params.order_id, segment);
  const input = parse(
    z
      .object({
        action: z.enum(["approve", "reject"]),
        reason: z.string().trim().max(1000).optional(),
      })
      .strict(),
    req.body,
  );
  return res.json({
    bank_transfer: await reviewBankTransfer(req.scope, {
      order_id: req.params.order_id,
      actor_id: actor(req),
      ...input,
    }),
  });
}
async function merchantReceipt(req: MedusaRequest, res: MedusaResponse, segment: BankMerchantSegment) {
  await assertBankMerchantOrderScope(req.scope, req.params.order_id, segment);
  const input = parse(
    z
      .object({
        amount: z.union([
          z.number().positive(),
          z.string().regex(/^\d+(\.\d+)?$/),
        ]),
        payment_collection_id: z.string().min(1).max(120).optional(),
        capture_id: z.string().min(1).max(120).optional(),
        reference: z.string().trim().min(1).max(500),
        idempotency_key: z
          .string()
          .min(1)
          .max(120)
          .regex(/^[a-zA-Z0-9_:.-]+$/),
      })
      .strict(),
    req.body,
  );
  return res.json(
    await recordBankReceipt(req.scope, {
      order_id: req.params.order_id,
      actor_id: actor(req),
      ...input,
    }),
  );
}

export const adminOrder = (req: MedusaRequest, res: MedusaResponse) => merchantOrder(req, res, "personal");
export const adminCompanyOrder = (req: MedusaRequest, res: MedusaResponse) => merchantOrder(req, res, "company");

export const adminList = (req: MedusaRequest, res: MedusaResponse) => merchantList(req, res, "personal");
export const adminCompanyList = (req: MedusaRequest, res: MedusaResponse) => merchantList(req, res, "company");

export const adminReview = (req: MedusaRequest, res: MedusaResponse) => merchantReview(req, res, "personal");
export const adminCompanyReview = (req: MedusaRequest, res: MedusaResponse) => merchantReview(req, res, "company");

export const adminReceipt = (req: MedusaRequest, res: MedusaResponse) => merchantReceipt(req, res, "personal");
export const adminCompanyReceipt = (req: MedusaRequest, res: MedusaResponse) => merchantReceipt(req, res, "company");
