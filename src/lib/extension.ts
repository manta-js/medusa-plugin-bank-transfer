import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules, MedusaError } from "@medusajs/framework/utils";
import {
  bankService,
  nativeCart,
  prepareCartBankIntent,
  bindCartBankIntent,
  compensateCartBankBinding,
  isActiveBankSession,
  nativeOrder,
  bankSnapshotSchema,
} from "./bank-transfer";
import { assertBankResourceAccess } from "./access";
import { getBankCapabilities } from "./capabilities";
import { assertBankPaymentSelection, type BankPaymentSelection } from "./payment-selection";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { minor } from "./money";

type Context = { readonly container: MedusaContainer };
type PrepareInput = {
  readonly cart_id: string | null;
  readonly customer_id: string | null;
  readonly idempotency_key: string;
  readonly payment_selection?: BankPaymentSelection;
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
      let cart: any;
      if (input.payment_selection !== undefined) {
        cart = await nativeCart(container, input.cart_id!);
        if (!await assertBankPaymentSelection(container, cart, input.payment_selection)) return;
        await assertBankResourceAccess(container, "cart", cart, input.customer_id!);
      }
      let [state] = await service.listBankTransferCheckouts({ request_key });
      if (state) {
        if (state.cart_id !== input.cart_id)
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Bank checkout key changed cart",
          );
        if (input.payment_selection !== undefined && state.status !== "compensated" &&
          (state.payment_selection?.provider_id !== input.payment_selection.provider_id || state.payment_selection?.payment_collection_id !== input.payment_selection.payment_collection_id))
          throw new MedusaError(MedusaError.Types.CONFLICT, "Bank checkout payment selection changed");
        if (!["preparing", "compensated"].includes(state.status))
          return {
            request_key,
            cart_id: input.cart_id!,
            generation: state.generation,
          };
      }
      cart ??= await nativeCart(container, input.cart_id!);
      if (
        input.payment_selection === undefined &&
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
              payment_selection: input.payment_selection ? { ...input.payment_selection } : null,
            })
          : await service.createBankTransferCheckouts({
              request_key,
              cart_id: cart.id,
              previous,
              status: "preparing",
              generation: 1,
              payment_selection: input.payment_selection ? { ...input.payment_selection } : null,
            });
      }
      try {
        const intent = await prepareCartBankIntent(container, cart, {
          acceptance: "customer",
          release: "funds",
        }, state.payment_selection as BankPaymentSelection | undefined ?? undefined);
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
      if (state.payment_selection) {
        const selection = state.payment_selection as BankPaymentSelection;
        const cart = await nativeCart(container, token.cart_id);
        const sessions = cart.payment_collection?.payment_sessions?.filter((value: any) =>
          value.id && value.provider_id === selection.provider_id && isActiveBankSession(value));
        const session = sessions?.length === 1 ? sessions[0] : null;
        if (cart.payment_collection?.id !== selection.payment_collection_id || !session)
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Bank checkout requires its matching native session");
        if (session.currency_code !== cart.currency_code || minor(session.amount, cart.currency_code, true) !== minor(cart.total, cart.currency_code, true))
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Bank session amount or currency changed");
        const order = await nativeOrder(container, input.order_id);
        const { data: links } = await container.resolve<any>(ContainerRegistrationKeys.QUERY).graph({ entity: "order_cart", fields: ["order_id", "cart_id"], filters: { order_id: input.order_id, cart_id: cart.id } });
        if (!links.some((link: any) => link.order_id === order.id && link.cart_id === cart.id) ||
          !order.payment_collections?.some((collection: any) => collection.id === selection.payment_collection_id && collection.payment_sessions?.some((value: any) => value.id === session.id && value.provider_id === selection.provider_id)))
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Bank session is not bound to this Cart and Order");
        const intent = state.intent_id ? await service.retrieveBankTransferIntent(state.intent_id) : null;
        if (!intent || intent.cart_id !== cart.id)
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Initial Bank intent is missing");
        const settings = bankSnapshotSchema.parse(intent.settings);
        if (session.data?.instructions && session.data.instructions !== settings.instructions)
          throw new MedusaError(MedusaError.Types.INVALID_DATA, "Bank receiving instructions changed after authorization");
        if (typeof session.data?.reference === "string")
          await service.updateBankTransferIntents({ id: intent.id, settings: { ...settings, reference: session.data.reference } });
      }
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
