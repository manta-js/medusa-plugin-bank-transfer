import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { build } from "vite";
import { chromium } from "playwright";
const output=await mkdtemp(path.join(os.tmpdir(),'bank-admin-drawer-'));let origin,source,css;
let paid=0,status='pending',receipts=[],calls=[];
const collections=()=>[{id:'paycol_bank',amount:120,currency_code:'eur',status:paid===120?'completed':'authorized',authorized_amount:120,captured_amount:paid,refunded_amount:0,payment_sessions:[{id:'payses_bank',provider_id:'pp_bank-transfer_default',status:'authorized'}],payments:[{id:'pay_bank',provider_id:'pp_bank-transfer_default',amount:120,canceled_at:null,captures:paid?[{id:'cap_1',amount:paid}]:[],refunds:[]}]}];
const order=()=>({id:'order_41',display_id:41,total:120,currency_code:'eur',status:'pending',is_draft_order:false,billing_address:{company:'Atelier Fixture'}});
const state=()=>({order_id:'order_41',committed:true,status,reference:'BANK-41',proof:{id:'proof_1'},totals:{total:120,paid,captured:paid,refunded:0,remaining:120-paid,currency_code:'eur'},receipts,payment_collections:collections()});
const apiServer=http.createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Access-Control-Allow-Headers',req.headers['access-control-request-headers']||'authorization,content-type,accept');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
 const jwt=req.headers.authorization==='Bearer fixture-jwt',session=!!req.headers.cookie?.includes('bank_session=fixture-session');calls.push({path:req.url,method:req.method,jwt,session});
 res.setHeader('content-type','application/json');if(!jwt&&!session){res.writeHead(401);res.end('{"message":"Authentication required"}');return;}
 const base=req.url.split('?')[0];if(base.endsWith('/download')){res.setHeader('content-type','application/pdf');res.end('%PDF-1.4 fixture proof');return;}
 let body='';for await(const chunk of req)body+=chunk;
 if(req.method==='POST'){
  const data=JSON.parse(body||'{}');
  if(base.endsWith('/review'))status=data.action==='approve'?'approved':'rejected';
  else if(base.endsWith('/receipts')){assert.equal(data.payment_collection_id,'paycol_bank');paid+=Number(data.amount);receipts.push({id:`receipt_${receipts.length+1}`,amount:Number(data.amount),currency_code:'eur',reference:data.reference,payment_collection_id:'paycol_bank',payment_id:'pay_bank',capture_id:'cap_1',status:'recorded',created_at:'2026-12-15T12:00:00Z'});}
 }
 const payload=base.endsWith('/orders/order_41')||req.method==='POST'?{order:order(),bank_transfer:state(),proofs:[{id:'proof_1',filename:'transfer.pdf',mime_type:'application/pdf'}]}:{bank_transfers:[{...state(),order:order()}],count:1,offset:0,limit:20};res.end(JSON.stringify(payload));
});
await new Promise(r=>apiServer.listen(0,'127.0.0.1',r));const apiUrl=`http://127.0.0.1:${apiServer.address().port}`;
const ui=http.createServer((req,res)=>{if(req.url==='/bundle.js'){res.writeHead(200,{'content-type':'application/javascript'});res.end(source);}else if(req.url==='/style.css'){res.writeHead(200,{'content-type':'text/css'});res.end(css);}else{res.writeHead(200,{'content-type':'text/html'});res.end(`<link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/bundle.js"></script>`);}});
await new Promise(r=>ui.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${ui.address().port}`;
await build({configFile:false,logLevel:'error',esbuild:{jsx:'automatic'},define:{'process.env.NODE_ENV':JSON.stringify('production'),__BACKEND_URL__:JSON.stringify(apiUrl),__AUTH_TYPE__:'window.BANK_TEST_AUTH',__JWT_TOKEN_STORAGE_KEY__:JSON.stringify('bank-test-token')},build:{outDir:output,target:'esnext',lib:{entry:path.resolve('tests/bank-admin.browser.tsx'),formats:['es'],fileName:()=> 'bundle.js'},minify:false,rollupOptions:{output:{inlineDynamicImports:true}}}});
source=await readFile(path.join(output,'bundle.js'),'utf8');css=await readFile(process.env.BANK_TEST_ADMIN_CSS,'utf8');
const browser=await chromium.launch({executablePath:process.env.BANK_TEST_CHROME,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try{
 for(const auth of ['jwt','session'])for(const scope of ['personal','company']){
  paid=0;status='pending';receipts=[];calls=[];
  const context=await browser.newContext({viewport:{width:1280,height:800}});await context.addInitScript(mode=>{if(window.top!==window)return;window.BANK_TEST_AUTH=mode;localStorage.setItem('bank-test-token','fixture-jwt');},auth);
  if(auth==='session')await context.addCookies([{name:'bank_session',value:'fixture-session',url:apiUrl}]);
  const page=await context.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>{errors.push(error.message);console.log('PAGEERROR',error.stack);});page.on('console',message=>{if(message.type()==='error')console.log('CONSOLE',message.text());});await page.goto(`${origin}?scope=${scope}`);
  await page.getByRole('button',{name:'#41',exact:true}).waitFor().catch(async error=>{console.log('BODY',await page.locator('body').innerText());console.log('REQUESTS',JSON.stringify(calls));throw error;});assert.equal(await page.getByText('Select an order',{exact:true}).count(),0);assert.equal(await page.locator('[data-bank-transfer-detail]').count(),0);
  await page.getByRole('cell',{name:'Atelier Fixture',exact:true}).click();await page.locator('[data-bank-transfer-detail]').waitFor().catch(async error=>{console.log('DETAIL_BODY',await page.locator('body').innerText());console.log('DETAIL_CALLS',JSON.stringify(calls));console.log('DETAIL_HTML',(await page.locator('body').innerHTML()).slice(-18000));throw error;});
  assert.equal(await page.locator('[data-bank-receipt-form]').count(),0);
  await page.getByRole('button',{name:'Accept proof',exact:true}).click();await page.locator('[data-bank-proof-section]').getByText('Approved',{exact:true}).waitFor();assert.equal(paid,0,'proof approval never records funds');
  await page.getByRole('button',{name:'View proof',exact:true}).click();await page.getByTitle('transfer.pdf',{exact:true}).waitFor();
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download proof',exact:true}).click()]);assert.equal(file.suggestedFilename(),'transfer.pdf');
  await page.getByRole('button',{name:'Record received funds',exact:true}).click();await page.getByLabel('Amount received').fill('30');await page.getByLabel('Transfer reference',{exact:true}).fill('BANK-RECEIPT-1');await page.locator('[data-bank-receipt-form]').getByRole('button',{name:'Record received funds',exact:true}).click();
  await page.getByText('BANK-RECEIPT-1',{exact:true}).waitFor();assert.equal(paid,30);assert.equal(receipts.length,1);assert.equal(await page.locator('[data-bank-receipt-form]').count(),0);
  if(process.env.BANK_TEST_SCREENSHOTS){await page.setViewportSize({width:1024,height:560});const close=await page.getByRole('button',{name:'Close',exact:true}).boundingBox();assert.ok(close&&close.height>=28&&close.y+close.height<=560);await page.screenshot({path:path.join(process.env.BANK_TEST_SCREENSHOTS,`${auth}-${scope}-560.png`)});await page.setViewportSize({width:1280,height:800});}
  await page.getByRole('button',{name:'Close',exact:true}).click();await page.getByRole('button',{name:'#41',exact:true}).click();await page.locator('[data-bank-transfer-detail]').waitFor();assert.equal(await page.getByText('BANK-RECEIPT-1',{exact:true}).count(),1);
  assert.equal(calls.every(call=>auth==='jwt'?call.jwt:call.session),true);assert.equal(calls.every(call=>call.path.startsWith(scope==='company'?'/admin/b2b/bank-transfers':'/admin/bank-transfers')),true);assert.deepEqual(errors,[]);
  await page.goto(`${origin}?scope=${scope}&embedded=1`);await page.locator('[data-bank-payment-embedding="order_41"]').waitFor();await page.waitForFunction(()=>document.querySelectorAll('[data-bank-transfer-order-widget]').length===1);
  await page.getByRole('button',{name:'Toggle embedding',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('[data-bank-transfer-order-widget]').length===1&&!document.querySelector('[data-bank-payment-embedding]'));await page.getByRole('button',{name:'Manage bank transfer',exact:true}).click();
  await page.getByRole('button',{name:'Record received funds',exact:true}).click();await page.getByLabel('Amount received').fill('10');await page.getByLabel('Transfer reference',{exact:true}).fill('BANK-RECEIPT-2');await page.locator('[data-bank-receipt-form]').getByRole('button',{name:'Record received funds',exact:true}).click();await page.getByText('BANK-RECEIPT-2',{exact:true}).waitFor();
  await page.waitForFunction(()=>window.bankCacheSnapshot().detail&&window.bankCacheSnapshot().preview);assert.equal(await page.evaluate(()=>window.bankCacheSnapshot().other),false,'standalone refresh does not invalidate another order');
  await context.close();console.log(`${auth}/${scope}: native list row+link→Drawer, proof approval≠funds, preview/download, receipt native collection/history, embedded/fallback passed`);
 }
}finally{await browser.close();await Promise.all([new Promise(r=>apiServer.close(r)),new Promise(r=>ui.close(r))]);await rm(output,{recursive:true,force:true});}
