import { authorizeBankAdmin } from "../lib/authorize-admin";
import { assertCompanyBankLifecycle } from "../lib/capabilities";
import { defineMiddlewares, authenticate } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { completeBankCart } from "../lib/complete-route";
import {
  filterNativeBankProviders,
  authorizeNativeBankSession,
} from "../lib/native-payment";
import { bankFulfillmentGate } from "../lib/fulfillment-gate";
import {
  nativeCart,
  getPersonalResource,
  isBankProvider,
  isActiveBankSession,
} from "../lib/bank-transfer";
const noStore = (_req: any, res: any, next: any) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
};
export default defineMiddlewares({
  routes: [
    {
      matcher: "/store/payment-providers",
      middlewares: [filterNativeBankProviders],
    },
    {
      matcher: "/store/payment-collections/:id/payment-sessions",
      method: "POST",
      middlewares: [
        authenticate("customer", ["session", "bearer"], {
          allowUnauthenticated: true,
        }),
        authorizeNativeBankSession,
      ],
    },
    {
      matcher: "/store/b2b/companies/:company_id/carts/:cart_id/complete",
      method: "POST",
      middlewares: [
        async (req: any, _res: any, next: any) => {
          const cart = await nativeCart(req.scope, req.params.cart_id);
          if (
            cart.payment_collection?.payment_sessions?.some(isActiveBankSession)
          )
            assertCompanyBankLifecycle(req.scope, cart);
          return next();
        },
      ],
    },
    ...["/admin/bank-transfer-settings", "/admin/bank-transfers*", "/admin/b2b/bank-transfers*"].map(
      (matcher) => ({
        matcher,
        middlewares: [
          authenticate("user", ["session", "bearer", "api-key"]),
          noStore,
        ],
      }),
    ),
    {
      matcher: "/admin/bank-transfer-settings",
      method: "GET",
      middlewares: [
        authorizeBankAdmin({ resource: "store", operation: "read" }),
      ],
    },
    {
      matcher: "/admin/bank-transfer-settings",
      method: "POST",
      middlewares: [
        authorizeBankAdmin({ resource: "store", operation: "update" }),
      ],
    },
    ...[
      "/admin/bank-transfers",
      "/admin/bank-transfers/orders/:order_id",
      "/admin/bank-transfers/orders/:order_id/proof/:proof_id/download",
    ].flatMap(matcher => [matcher, matcher.replace("/admin/bank-transfers", "/admin/b2b/bank-transfers")]).map((matcher) => ({
      matcher,
      method: "GET" as const,
      middlewares: [
        authorizeBankAdmin({ resource: "order", operation: "read" }),
      ],
    })),
    ...["/admin/bank-transfers/orders/:order_id/review", "/admin/b2b/bank-transfers/orders/:order_id/review"].map(matcher => ({
      matcher,
      method: "POST" as const,
      middlewares: [
        authorizeBankAdmin({ resource: "order", operation: "update" }),
      ],
    })),
    ...["/admin/bank-transfers/orders/:order_id/receipts", "/admin/b2b/bank-transfers/orders/:order_id/receipts"].map(matcher => ({
      matcher,
      method: "POST" as const,
      middlewares: [
        authorizeBankAdmin([
          { resource: "order", operation: "update" },
          { resource: "capture", operation: "create" },
        ]),
      ],
    })),
    ...["/store/bank-transfer-settings", "/store/bank-transfers*"].map(
      (matcher) => ({
        matcher,
        bodyParser: { sizeLimit: "8mb" },
        middlewares: [authenticate("customer", ["session", "bearer"]), noStore],
      }),
    ),
    {
      matcher: "/store/carts/:id/complete",
      middlewares: [
        async (req: any, res: any, next: any) => {
          const cart = await nativeCart(req.scope, req.params.id);
          if (cart.metadata?.b2b_context) {
            if (
              cart.payment_collection?.payment_sessions?.some(
                isActiveBankSession,
              )
            )
              assertCompanyBankLifecycle(req.scope, cart);
            if (req.scope.hasRegistration("b2b_core")) return next();
            throw new MedusaError(
              MedusaError.Types.FORBIDDEN,
              "Use the company-scoped bank transfer API",
            );
          }
          if (
            !cart.payment_collection?.payment_sessions?.some(
              (s: any) =>
                isBankProvider(s.provider_id) &&
                [
                  "pending",
                  "requires_more",
                  "authorized",
                  "captured",
                  "pending_authorization",
                ].includes(s.status),
            )
          )
            return next();
          return authenticate("customer", ["session", "bearer"])(
            req,
            res,
            (error?: unknown) => {
              if (error) return next(error);
              void getPersonalResource(
                req.scope,
                "cart",
                cart.id,
                req.auth_context?.actor_id,
              )
                .then(() => completeBankCart(req, res))
                .catch(next);
            },
          );
        },
      ],
    },
    // The B2B dashboard prepares Company orders under /admin/b2b/orders.
    ...["/admin/orders/*", "/admin/b2b/orders/*"].map((matcher) => ({
      matcher,
      middlewares: [bankFulfillmentGate],
    })),
  ],
});
