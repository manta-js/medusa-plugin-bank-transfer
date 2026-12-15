import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { MedusaApp, MedusaAppMigrateUp } from "@medusajs/framework/modules-sdk";
import { createMedusaContainer, ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { asValue } from "@medusajs/framework/awilix";
import knex from "knex";
import { adminList, adminCompanyList, adminOrder, adminCompanyOrder, adminReview, adminCompanyReview, adminReceipt, adminCompanyReceipt, adminDownload, adminCompanyDownload } from "../src/lib/routes";

// Native Bank/Core/Order migrations and CRUD on disposable PostgreSQL. Query
// transport is controlled for projection only; this is not full HTTP acceptance.
test("native Bank ORM applies fixed commerce scope before page/count and opposite-scope actions", async () => {
 const profile = process.env.BANK_SCOPE_MODE;
 assert.ok(profile === "standalone" || profile === "composed");
 const url = process.env.BANK_TEST_DATABASE_URL!; assert.ok(url);
 const require = createRequire(import.meta.url);
 const bankModule = resolve(import.meta.dirname, "../.medusa/server/src/modules/bank-transfer/index.js");
 const coreModule = process.env.BANK_TEST_CORE_MODULE!;
 const sharedContainer = createMedusaContainer();
 sharedContainer.register({logger:asValue({info(){},warn(){},error:console.error,debug(){}}),configModule:asValue({featureFlags:{},projectConfig:{workerMode:"server"}})});
 const options = {sharedContainer,cwd:resolve(import.meta.dirname,".."),workerMode:"server" as const,sharedResourcesConfig:{database:{clientUrl:url,pool:{min:0,max:3}}},modulesConfig:{bank_transfer:{resolve:bankModule},order:{resolve:require.resolve("@medusajs/medusa/order")},...(profile === "composed"?{b2b_core:{resolve:coreModule}}:{})}};
 const db = knex({client:"pg",connection:url,pool:{min:0,max:2}});
 await MedusaAppMigrateUp(options); const app = await MedusaApp(options);
 try {
  await app.onApplicationStart();
  const bank:any=app.sharedContainer!.resolve("bank_transfer"),orders:any=app.sharedContainer!.resolve("order");
  const scope=createMedusaContainer();
  scope.register({bank_transfer:asValue(bank),[ContainerRegistrationKeys.PG_CONNECTION]:asValue(db),query:asValue({graph:async({entity,filters}:any)=>{
   assert.equal(entity,"order");
   const ids=Array.isArray(filters.id)?filters.id:[filters.id];
   const data=await Promise.all(ids.map(async(id:string)=>({...await orders.retrieveOrder(id),total:0,items:[],payment_collections:[]})));
   return {data};
  }})});
  await bank.createBankTransferSettings({scope:"shop",settings:{enabled:true,instructions:"Factory fictitious account. Do not transfer.",proof_required:false}});
  const createOrder=async(id:string,metadata:any={})=>orders.createOrders({id,currency_code:"eur",customer_id:"scope_customer",metadata});
  const submission=async(order:any)=>bank.createBankTransferSubmissions({order_id:order.id,customer_id:"scope_customer",committed:true,status:"pending",settings:{enabled:true,instructions:"Factory fictitious account. Do not transfer.",proof_required:false,acceptance:"customer",release:"funds"}});
  const personal=[await createOrder("order_personal_0",{b2b_context:{company_id:"metadata_only"}}),await createOrder("order_personal_1")];
  for(const order of personal)await submission(order);
  const read=async(handler:any,query:any={})=>{let body:any;await handler({scope,query}as any,{json:(result:any)=>body=result}as any);return body;};
  if(profile === "standalone"){
   const tables=await db.raw("select to_regclass('b2b_order_context') as context, to_regclass('b2b_order_placement') as placement");
   assert.equal(tables.rows[0].context,null);assert.equal(tables.rows[0].placement,null);
   const page=await read(adminList);assert.equal(page.count,2);assert.equal(page.bank_transfers.length,2);
   let detail:any;await adminOrder({scope,params:{order_id:personal[0].id}}as any,{json:(value:any)=>detail=value}as any);assert.equal(detail.order.id,personal[0].id);
   await assert.rejects(read(adminCompanyList),(error:any)=>error.type === "forbidden");
   console.log(JSON.stringify({profile,nativeCoreTablesAbsent:true,personalCount:page.count,companyRefused:true}));
  }else{
   const core:any=app.sharedContainer!.resolve("b2b_core");scope.register({b2b_core:asValue(core)});
   const bridge=await import(process.env.BANK_TEST_CORE_SCOPE_SOURCE!);
   scope.register({bankTransferAccess:asValue({merchantScope:{submissionFilter:(segment:any)=>bridge.bankSubmissionScopeFilter(scope,segment),assertOrderScope:({order_id,segment}:any)=>bridge.assertBankOrderScope(scope,order_id,segment)}})});
   const company=await core.createCompanies({name:"Factory scope company",slug:"factory-scope-company"});
   const companyOrders=[];
   for(let i=0;i<21;i++){
    const order=await createOrder(`order_company_${String(i).padStart(2,"0")}`);companyOrders.push(order);
    await core.createOrderContexts({order_id:order.id,company_id:company.id,customer_id:"scope_customer",origin:"system",snapshot:{}});await submission(order);
   }
   const pending=await createOrder("order_pending_placement");
   const placement=await core.createOrderPlacements({company_id:company.id,customer_id:"scope_customer",origin:"system"});
   await orders.updateOrders(pending.id,{metadata:{b2b_placement:placement.id}});await submission(pending);
   const bound=await createOrder("order_bound_placement");await core.createOrderPlacements({company_id:company.id,customer_id:"scope_customer",order_id:bound.id,origin:"system"});await submission(bound);
   const foreignPlacement=await core.createOrderPlacements({company_id:company.id,customer_id:"another_customer",origin:"system"});
   await orders.updateOrders(personal[1].id,{metadata:{b2b_placement:foreignPlacement.id}});
   const first=await read(adminCompanyList),second=await read(adminCompanyList,{offset:"20"}),normal=await read(adminList);
   assert.equal(first.count,21);assert.equal(first.bank_transfers.length,20);assert.equal(second.count,21);assert.equal(second.bank_transfers.length,1);
   assert.equal(new Set([...first.bank_transfers,...second.bank_transfers].map((row:any)=>row.order_id)).size,21);
   assert.equal(normal.count,2);assert.deepEqual(new Set(normal.bank_transfers.map((row:any)=>row.order_id)),new Set(personal.map(order=>order.id)));
   assert.equal((await read(adminList,{order_id:companyOrders[0].id})).count,0);
   assert.equal((await read(adminCompanyList,{order_id:personal[0].id})).count,0);
   for(const handler of [adminList,adminCompanyList])await assert.rejects(read(handler,{context:"all"}),(error:any)=>error.type === "invalid_data");
   const before=await bank.listAndCountBankTransferSubmissions({},{});const receiptsBefore=await bank.listAndCountBankTransferReceipts({},{});
   for(const [handlers,id]of [[[adminOrder,adminReview,adminReceipt,adminDownload],companyOrders[0].id],[[adminCompanyOrder,adminCompanyReview,adminCompanyReceipt,adminCompanyDownload],personal[0].id]]as const){
    for(const handler of handlers)await assert.rejects(handler({scope,params:{order_id:id,proof_id:"absent"},body:{}}as any,{}as any),(error:any)=>error.type === "not_found");
   }
   for(const id of [pending.id,bound.id])for(const handler of [adminOrder,adminCompanyOrder])await assert.rejects(handler({scope,params:{order_id:id}}as any,{}as any),(error:any)=>error.type === "not_found");
   assert.deepEqual(await bank.listAndCountBankTransferSubmissions({},{}),before);assert.deepEqual(await bank.listAndCountBankTransferReceipts({},{}),receiptsBefore);
   console.log(JSON.stringify({profile,personalCount:normal.count,companyCount:first.count,companyPages:[first.bank_transfers.length,second.bank_transfers.length],pendingAndBoundPlacementHidden:true,metadataOnlyAndForeignCustomerPlacementPersonal:true,oppositeDetailReviewReceiptDownload404:true,bankRowsUnchanged:true}));
  }
 }finally{await db.destroy();await app.onApplicationPrepareShutdown();await app.onApplicationShutdown();}
});
