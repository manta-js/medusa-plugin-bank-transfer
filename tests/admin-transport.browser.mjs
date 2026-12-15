import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { build } from "vite";
import { chromium } from "playwright";
const output = await mkdtemp(path.join(os.tmpdir(), "bank-admin-transport-"));
const seen=[]; let origin;
const apiServer=http.createServer((req,res)=>{
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Credentials','true');res.setHeader('Access-Control-Allow-Headers',req.headers['access-control-request-headers']||'authorization,content-type,accept');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
 const authenticated=req.headers.authorization==='Bearer fixture-jwt' || req.headers.cookie?.includes('bank_session=fixture-session');
 seen.push({path:req.url,method:req.method,jwt:req.headers.authorization==='Bearer fixture-jwt',session:!!req.headers.cookie?.includes('bank_session=fixture-session')});
 if(!authenticated){res.writeHead(401,{'content-type':'application/json'});res.end(JSON.stringify({message:'Not authenticated'}));return;}
 if(req.url.endsWith('/download')){res.writeHead(200,{'content-type':'application/pdf'});res.end('%PDF-1.4 fixture proof');return;}
 res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify(req.url.endsWith('/orders/order_41')?{order:{id:'order_41',display_id:41},bank_transfer:{totals:{total:120,paid:0,remaining:120}},proofs:[]}:{bank_transfers:[{order_id:'order_41'}],count:1}));
});
await new Promise(r=>apiServer.listen(0,'127.0.0.1',r));const apiUrl=`http://127.0.0.1:${apiServer.address().port}`;
let source='';const ui=http.createServer((req,res)=>{if(req.url==='/bundle.js'){res.writeHead(200,{'content-type':'application/javascript'});res.end(source);}else{res.writeHead(200,{'content-type':'text/html'});res.end('<script src="/bundle.js"></script>');}});
await new Promise(r=>ui.listen(0,'127.0.0.1',r));origin=`http://127.0.0.1:${ui.address().port}`;
const browser=await chromium.launch({executablePath:process.env.BANK_TEST_CHROME,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
try {
 for(const mode of ['jwt','session']){
  const dir=path.join(output,mode);
  await build({configFile:false,logLevel:'error',define:{__BACKEND_URL__:JSON.stringify(apiUrl),__AUTH_TYPE__:JSON.stringify(mode),__JWT_TOKEN_STORAGE_KEY__:JSON.stringify('bank-test-token')},build:{outDir:dir,lib:{entry:path.resolve('src/admin/lib/api.ts'),name:'BankTransport',formats:['iife'],fileName:()=> 'bundle.js'},minify:false}});
  source=await readFile(path.join(dir,'bundle.js'),'utf8');const context=await browser.newContext();
  await context.addInitScript(()=>localStorage.setItem('bank-test-token','fixture-jwt'));
  if(mode==='session')await context.addCookies([{name:'bank_session',value:'fixture-session',url:apiUrl}]);
  const page=await context.newPage();page.on('console',message=>{if(message.type()==='error')console.log('BROWSER',message.text());});page.on('requestfailed',request=>console.log('FAILED',request.url(),request.failure()?.errorText));await page.goto(origin);
  const value=await page.evaluate(async()=>{
   const list=await BankTransport.api('/admin/b2b/bank-transfers');const detail=await BankTransport.api('/admin/b2b/bank-transfers/orders/order_41');
   const blob=await BankTransport.proofBlob('/admin/b2b/bank-transfers/orders/order_41/proof/proof_1/download');
   const old=await fetch('/admin/b2b/bank-transfers/orders/order_41');
   return {count:list.count,order:detail.order.display_id,proof:await blob.text(),oldContentType:old.headers.get('content-type')};
  });
  assert.deepEqual(value,{count:1,order:41,proof:'%PDF-1.4 fixture proof',oldContentType:'text/html'});
  const requests=seen.slice(-3);assert.equal(requests.length,3);for(const request of requests)assert.equal(mode==='jwt'?request.jwt:request.session,true);
  const [download]=await Promise.all([page.waitForEvent('download'),page.evaluate(()=>BankTransport.download('/admin/b2b/bank-transfers/orders/order_41/proof/proof_1/download','proof.pdf'))]);assert.equal(download.suggestedFilename(),'proof.pdf');
  await context.close();console.log(`${mode}: configured separate backend, list/detail/blob/download authenticated; relative legacy fetch reaches HTML fixture`);
 }
}finally{await browser.close();await Promise.all([new Promise(r=>apiServer.close(r)),new Promise(r=>ui.close(r))]);await rm(output,{recursive:true,force:true});}
