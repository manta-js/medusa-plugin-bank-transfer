import {
  authorize,
  type MedusaRequest,
  type AuthenticatedMedusaRequest,
  type MiddlewareFunction,
} from "@medusajs/framework/http";
import { MedusaModule } from "@medusajs/framework/modules-sdk";
import { MedusaError, Modules } from "@medusajs/framework/utils";

/** Standalone native policies; a Company-scoped grant never authorizes global
 * merchant bank settings, private evidence or receipt capture. */
export function authorizeBankAdmin(
  policies: Parameters<typeof authorize>[0],
): MiddlewareFunction {
  const native = authorize(policies);
  const guard: MiddlewareFunction = async (req: MedusaRequest, res, next) => {
    const auth = (req as any).auth_context;
    if (
      !["user", "api-key"].includes(auth?.actor_type) ||
      typeof auth.actor_id !== "string" ||
      !auth.actor_id
    )
      throw new MedusaError(
        MedusaError.Types.UNAUTHORIZED,
        "Merchant authentication required",
      );
    const merchant = req as AuthenticatedMedusaRequest;
    if (
      MedusaModule.isInstalled(Modules.RBAC) &&
      merchant.rbac_context?.scope != null
    )
      throw new MedusaError(
        MedusaError.Types.FORBIDDEN,
        "Bank Admin APIs require an unscoped RBAC context",
      );
    await native(merchant, res, next);
  };
  return Object.assign(guard, { policies: native.policies });
}
