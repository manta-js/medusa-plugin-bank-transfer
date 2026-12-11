import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules, MedusaError } from "@medusajs/framework/utils";
import {
  bankService,
  nativeCart,
  prepareCartBankIntent,
  bindCartBankIntent,
  compensateCartBankBinding,
  isActiveBankSession,
} from "./bank-transfer";
import { assertBankResourceAccess } from "./access";
import { getBankCapabilities } from "./capabilities";

type Context = { readonly container: MedusaContainer };
type PrepareInput = {
  readonly cart_id: string | null;
  readonly customer_id: string | null;
  readonly idempotency_key: string;
};
type Receipt = { request_key: string; cart_id: string; generation: number };
function receipt(value: unknown): Receipt {
  if (
    !value ||
    typeof value !== "object" ||
    typeof (value as any).request_key !== "string" ||
    typeof (value as any).cart_id !== "string" ||
    typeof (value as any).generation !== "number"
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Invalid bank checkout receipt",
    );
  return value as Receipt;
}
const locked = <T>(
  container: MedusaContainer,
  key: string,
  fn: () => Promise<T>,
) =>
  container
    .resolve(Modules.LOCKING)
    .execute(`bank-transfer-checkout:${key}`, fn);

/** Structural Core extension: importing this module never imports Core or
 * registers native hooks. Register explicitly in the optional host registry. */
export const bankTransferExtension = {
  id: "bank-transfer",
  storeRoutes: [
    { path: "/store/bank-transfer-settings", methods: ["GET", "HEAD"] },
    { path: "/store/bank-transfers", prefix: true, methods: ["GET", "HEAD", "POST"] },
    { path: "/store/payment-providers", methods: ["GET", "HEAD"] },
  ],
  // Credit prepares first, so Bank sees the actual remaining native amount.
  order: 100,
  feature: {
    key: "bank-transfer",
    label: "Bank transfer",
    async isEnabled({ container }: Context) {
      return (await getBankCapabilities(container)).available;
    },
  },
  async prepareCheckout(
    input: PrepareInput,
    { container }: Context,
  ): Promise<Receipt | void> {
    if (!input.cart_id || !input.customer_id) return;
    const request_key = `bank-transfer:${input.idempotency_key}`;
    return locked(container, input.cart_id!, async () => {
      const service = bankService(container);
      let [state] = await service.listBankTransferCheckouts({ request_key });
      if (state) {
        if (state.cart_id !== input.cart_id)
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Bank checkout key changed cart",
          );
        if (!["preparing", "compensated"].includes(state.status))
          return {
            request_key,
            cart_id: input.cart_id!,
            generation: state.generation,
          };
      }
      const cart = await nativeCart(container, input.cart_id!);
      if (
        !cart.payment_collection?.payment_sessions?.some((s: any) =>
          isActiveBankSession(s),
        )
      )
        return;
      await assertBankResourceAccess(
        container,
        "cart",
        cart,
        input.customer_id!,
      );
      if (!state || state.status === "compensated") {
        const other = await service.listBankTransferCheckouts({
          cart_id: cart.id,
        });
        if (
          other.some(
            (s) => s.request_key !== request_key && s.status !== "compensated",
          )
        )
          throw new MedusaError(
            MedusaError.Types.CONFLICT,
            "A bank checkout attempt already owns this cart",
          );
        const [prior] = await service.listBankTransferIntents({
          cart_id: cart.id,
        });
        const previous = prior
          ? {
              id: prior.id,
              cart_id: prior.cart_id,
              customer_id: prior.customer_id,
              settings: prior.settings,
              commercial_digest: prior.commercial_digest,
              proof_id: prior.proof_id,
              order_id: prior.order_id,
            }
          : null;
        state = state
          ? await service.updateBankTransferCheckouts({
              id: state.id,
              previous,
              status: "preparing",
              order_id: null,
              intent_id: null,
              generation: state.generation + 1,
            })
          : await service.createBankTransferCheckouts({
              request_key,
              cart_id: cart.id,
              previous,
              status: "preparing",
              generation: 1,
            });
      }
      try {
        const intent = await prepareCartBankIntent(container, cart, {
          acceptance: "customer",
          release: "funds",
        });
        if (!intent)
          throw new MedusaError(
            MedusaError.Types.UNEXPECTED_STATE,
            "Bank checkout intent was not prepared",
          );
        await service.updateBankTransferCheckouts({
          id: state.id,
          intent_id: intent.id,
          status: "prepared",
        });
        return { request_key, cart_id: cart.id, generation: state.generation };
      } catch (error) {
        // A failing prepare has not returned a receipt to Core, so it must
        // unwind its own writes before propagating the refusal.
        if (state.previous)
          await service.updateBankTransferIntents(state.previous as any);
        else {
          const [intent] = await service.listBankTransferIntents({
            cart_id: cart.id,
          });
          if (intent) await service.deleteBankTransferIntents(intent.id);
        }
        await service.updateBankTransferCheckouts({
          id: state.id,
          status: "compensated",
        });
        throw error;
      }
    });
  },
  async completeCheckout(
    input: { receipt: unknown; order_id: string; idempotency_key: string },
    { container }: Context,
  ) {
    const token = receipt(input.receipt);
    return locked(container, token.cart_id, async () => {
      const service = bankService(container);
      const [state] = await service.listBankTransferCheckouts({
        request_key: token.request_key,
      });
      if (
        !state ||
        state.cart_id !== token.cart_id ||
        state.generation !== token.generation ||
        state.request_key !== `bank-transfer:${input.idempotency_key}`
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Bank checkout receipt does not match this attempt",
        );
      if (state.order_id && state.order_id !== input.order_id)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Bank checkout already owns a different order",
        );
      if (state.status === "completed") {
        if (state.order_id !== input.order_id)
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Bank checkout already bound to another order",
          );
        return;
      }
      if (state.status === "compensated")
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          "Bank checkout attempt was rolled back",
        );
      await service.updateBankTransferCheckouts({
        id: state.id,
        order_id: input.order_id,
        status: "binding",
      });
      await bindCartBankIntent(container, input.order_id, token.cart_id, true);
      await service.updateBankTransferCheckouts({
        id: state.id,
        status: "completed",
      });
    });
  },
  async compensateCheckout(
    input: { receipt: unknown; idempotency_key: string },
    { container }: Context,
  ) {
    const token = receipt(input.receipt);
    return locked(container, token.cart_id, async () => {
      const service = bankService(container);
      const [state] = await service.listBankTransferCheckouts({
        request_key: token.request_key,
      });
      if (
        !state ||
        state.status === "compensated" ||
        state.generation !== token.generation
      )
        return;
      if (
        state.cart_id !== token.cart_id ||
        state.generation !== token.generation ||
        state.request_key !== `bank-transfer:${input.idempotency_key}`
      )
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Bank checkout compensation does not match this attempt",
        );
      if (state.order_id)
        await compensateCartBankBinding(
          container,
          state.order_id,
          state.cart_id,
        );
      if (state.previous)
        await service.updateBankTransferIntents(state.previous as any);
      else {
        const [intent] = await service.listBankTransferIntents({
          cart_id: state.cart_id,
        });
        if (intent) await service.deleteBankTransferIntents(intent.id);
      }
      await service.updateBankTransferCheckouts({
        id: state.id,
        status: "compensated",
      });
    });
  },
};
