import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules, MedusaError } from "@medusajs/framework/utils";
import { capturePaymentWorkflow } from "@medusajs/medusa/core-flows";
import { bankService, ensurePersonalOrderSubmission, getPersonalResource, getBankTransferState, nativeOrder, isBankProvider } from "./bank-transfer";
import { minor, major } from "./money";
import { withBankReceiptCapture } from "./receipt-capture-context";
const invalid = (message: string): never => { throw new MedusaError(MedusaError.Types.INVALID_DATA, message); };
const uncertain = (): never => { throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Native capture exists without durable receipt correlation; reconcile this receipt before recording further funds"); };
export async function recordBankReceipt(scope: MedusaContainer, input: {
  order_id: string; actor_id: string; amount: number | string; reference: string;
  idempotency_key: string; payment_collection_id?: string; capture_id?: string;
}) {
  await getPersonalResource(scope, "order", input.order_id);
  await ensurePersonalOrderSubmission(scope, input.order_id);
  return scope.resolve(Modules.LOCKING).execute(`bank-transfer-resource:${input.order_id}`, async () => {
    const order = await getPersonalResource(scope, "order", input.order_id);
    if (order.is_draft_order || order.status === "canceled")
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Receive funds only for an active non-draft order");
    const state = await getBankTransferState(scope, input.order_id);
    if (!state?.committed) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This order has no bank transfer commitment");
    const service = bankService(scope), amountMinor = minor(input.amount, order.currency_code);
    let [receipt] = await service.listBankTransferReceipts({request_key: `${input.order_id}:${input.idempotency_key}`});
    if (receipt && (minor(receipt.amount,order.currency_code)!==amountMinor || receipt.reference!==input.reference || receipt.order_id!==input.order_id || (receipt.status === "recorded" && input.capture_id && receipt.capture_id && receipt.capture_id!==input.capture_id) || (input.payment_collection_id && receipt.payment_collection_id!==input.payment_collection_id))) invalid("Receipt idempotency key was reused for different funds or collection");
    if (receipt?.status === "recorded") return {receipt, bank_transfer: state};
    const full = await nativeOrder(scope,input.order_id);
    const targetId = receipt?.payment_collection_id ?? input.payment_collection_id;
    const eligible = (full.payment_collections ?? []).filter((c: any) => c.status !== "canceled" && (c.payments?.some((p: any) => isBankProvider(p.provider_id) && !p.canceled_at) || c.payment_sessions?.some((s: any) => isBankProvider(s.provider_id) && s.status!=="canceled")));
    const candidates = eligible.filter((c: any) => !targetId || c.id===targetId);
    if (candidates.length!==1) invalid(targetId ? "Selected Bank payment collection does not belong to this order" : "Select a Bank payment collection; none or several eligible collections exist");
    const collection = candidates[0];
    if (collection.currency_code!==order.currency_code) invalid("Bank collection currency differs from order");
    let payment = collection.payments?.find((p: any) => isBankProvider(p.provider_id) && !p.canceled_at);
    const matchingPayments = collection.payments?.filter((p: any) => isBankProvider(p.provider_id) && !p.canceled_at) ?? [];
    if (matchingPayments.length>1) invalid("Ambiguous Bank payments in selected collection");
    if (!payment) {
      const sessions = collection.payment_sessions?.filter((s: any) => isBankProvider(s.provider_id) && s.status!=="canceled") ?? [];
      if(sessions.length!==1) invalid("Select a collection with one Bank session");
      // Legacy awaiting sessions become native Bank Payments only when the merchant records funds.
      payment = await scope.resolve(Modules.PAYMENT).authorizePaymentSession(sessions[0].id, {});
    }
    const captures: any[] = payment.captures ?? [];
    const pinnedCapture=receipt?.capture_id && captures.find((c:any)=>c.id===receipt.capture_id);
    let capture = pinnedCapture || (input.capture_id && captures.find((c:any)=>c.id===input.capture_id));
    if (input.capture_id) {
      if (!capture || (pinnedCapture && pinnedCapture.id!==input.capture_id)) invalid("Selected capture does not belong to this receipt's Bank payment");
      if(receipt?.capture_id && receipt.capture_id!==input.capture_id) {
        const old=await scope.resolve(Modules.PAYMENT).listCaptures({id:receipt.capture_id});
        if(old.length) invalid("The original native capture still exists; it cannot be replaced");
      }
      const claimed = await service.listBankTransferReceipts({capture_id:input.capture_id});
      if (claimed.some(r=>r.id!==receipt?.id)) invalid("Native capture is already linked to another receipt");
      if(minor(capture.amount,order.currency_code,true)!==amountMinor) invalid("Native capture amount differs from this receipt");
      if(!receipt) receipt=await service.createBankTransferReceipts({order_id:input.order_id,request_key:`${input.order_id}:${input.idempotency_key}`,amount:major(amountMinor,order.currency_code),currency_code:order.currency_code,reference:input.reference,recorded_by:input.actor_id,status:"pending",payment_collection_id:collection.id,payment_id:payment.id,capture_id:input.capture_id});
      else if(receipt.capture_id!==input.capture_id) receipt=await service.updateBankTransferReceipts({id:receipt.id,capture_id:input.capture_id});
    }
    if (receipt?.capture_id && !capture) uncertain();
    if (!capture && receipt?.capture_baseline) {
      const baseline = receipt.capture_baseline as {ids?: string[]};
      if (captures.some((c: any) => !baseline.ids?.includes(c.id))) uncertain();
    }
    if(!capture) {
      const captured = captures.reduce((n:bigint,c:any)=>n+minor(c.amount,order.currency_code,true),0n);
      if(amountMinor<=0n || amountMinor>minor(payment.amount,order.currency_code,true)-captured || amountMinor>minor(state.totals.remaining,order.currency_code)) invalid("Receipt exceeds the remaining order or Bank payment amount");
      if(!receipt) receipt=await service.createBankTransferReceipts({order_id:input.order_id,request_key:`${input.order_id}:${input.idempotency_key}`,amount:major(amountMinor,order.currency_code),currency_code:order.currency_code,reference:input.reference,recorded_by:input.actor_id,status:"pending",payment_collection_id:collection.id,payment_id:payment.id,capture_baseline:{ids:captures.map((c:any)=>c.id)}});
      // The provider observes the actual native Capture id. Persist correlation before returning.
      const result=await withBankReceiptCapture(async id=>{receipt=await service.updateBankTransferReceipts({id:receipt!.id,capture_id:id});},()=>capturePaymentWorkflow(scope).run({input:{payment_id:payment.id,amount:major(amountMinor,order.currency_code),captured_by:input.actor_id},context:{transactionId:`${receipt!.id}-capture`}}));
      const updated=result.result as any;
      capture=updated?.captures?.find((c:any)=>c.id===receipt!.capture_id);
      if(!capture) uncertain();
    }
    if(minor(capture.amount,order.currency_code,true)!==amountMinor) invalid("Native capture amount differs from this receipt");
    // Recover a process interruption after capture but before the native workflow's Order transaction.
    const orders=scope.resolve(Modules.ORDER);
    const existing=await orders.listOrderTransactions({order_id:input.order_id,reference:"capture",reference_id:capture.id});
    if(!existing.length) await orders.addOrderTransactions([{order_id:input.order_id,reference:"capture",reference_id:capture.id,amount:capture.amount,currency_code:order.currency_code}]);
    receipt=await service.updateBankTransferReceipts({id:receipt!.id,status:"recorded"});
    return {receipt,bank_transfer:await getBankTransferState(scope,input.order_id)};
  });
}
