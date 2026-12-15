import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { bankService, isBankProvider, nativeOrder } from "./bank-transfer";
import { minor } from "./money";
const installed = Symbol.for("mantajs.bank.offline.capture.bounds.v1");
/** Provider capture inputs lack amount. Bound the native service call instead,
 * using root Query and durable native Order links, never request metadata. */
export function installBankCaptureGuard(scope: MedusaContainer) {
  const payments = scope.resolve(Modules.PAYMENT) as any;
  if(payments[installed]) return;
  const original = payments.capturePayment;
  payments.capturePayment = async function(input: any, ...rest: any[]) {
    const payment = await payments.retrievePayment(input.payment_id);
    const {data:links}=await scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({entity:"order_payment_collection",fields:["order.id"],filters:{payment_collection_id:payment.payment_collection_id}});
    if(!links.length) return original.call(this,input,...rest);
    if(links.length!==1 || !links[0].order?.id) throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE,"Payment collection has ambiguous Order attribution");
    const orderId=links[0].order.id;
    const order = await nativeOrder(scope,orderId);
    const linkedBank=(order.payment_collections??[]).some((c:any)=>c.payment_sessions?.some((s:any)=>isBankProvider(s.provider_id)) || c.payments?.some((p:any)=>isBankProvider(p.provider_id)));
    const [submission]=linkedBank?[]:await bankService(scope).listBankTransferSubmissions({order_id:orderId},{take:1});
    if(!linkedBank&&!submission) return original.call(this,input,...rest);
    return scope.resolve(Modules.LOCKING).execute(`bank-native-capture:${orderId}`,async()=>{
      const current=await nativeOrder(scope,orderId);
      const ids=new Set<string>();let totalCaptured=0n;
      for(const c of current.payment_collections??[])for(const p of c.payments??[])for(const capture of p.captures??[])if(!ids.has(capture.id)){ids.add(capture.id);totalCaptured+=minor(capture.amount,current.currency_code,true);}
      // Refunds are separate external events, not permission to collect again.
      const native=await payments.retrievePayment(input.payment_id,{relations:["captures"]});
      const ownCaptured=(native.captures??[]).reduce((n:bigint,c:any)=>n+minor(c.amount,current.currency_code,true),0n);
      // Native default capture means the remaining Payment amount. Work entirely
      // in minor units; do not convert the requested financial bound to Number.
      const requested=input.amount==null?minor(native.amount,current.currency_code,true)-ownCaptured:minor(input.amount,current.currency_code);
      const remaining=minor(current.total,current.currency_code,true)-totalCaptured;
      if(requested>0n && requested>remaining)throw new MedusaError(MedusaError.Types.INVALID_DATA,"Bank Order capture exceeds the remaining order amount across payment collections");
      return original.call(this,input,...rest);
    });
  };
  Object.defineProperty(payments,installed,{value:true});
}
