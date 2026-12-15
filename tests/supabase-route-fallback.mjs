import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createResilientFetch,readExitCountry} from '../src/lib/requestResilience.js';
import {SUPABASE_ROUTE_STORAGE_KEY,countryOfTrace,createSupabaseRouter} from '../src/lib/supabaseRoute.js';

// Issue #67: some mobile operators do not let *.supabase.co through. The app must
// reach the same API through the gateway instead of showing "no connection".
// Issue #182: the gateway is for Russia only. With a VPN, or abroad, requests go to
// the project directly, as they did before the gateway existed.
const read=(file)=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const DIRECT='https://project.supabase.co';
const PROXY='https://gateway.apigw.yandexcloud.net';
const HOUR=60*60*1000;
const DAY=24*HOUR;
const MB=1024*1024;
const remembered=(until)=>({[SUPABASE_ROUTE_STORAGE_KEY]:JSON.stringify({route:'proxy',until})});

function memoryStorage(initial={}){
  const items=new Map(Object.entries(initial));
  return {items,getItem:(key)=>items.get(key)??null,setItem:(key,value)=>items.set(key,String(value)),removeItem:(key)=>items.delete(key)};
}

// A network where some hosts are blocked: requests to them fail like Safari's "Load failed".
// `country` is where the project sees the phone: the VPN's country when one is on.
function world({blocked=[],hanging=[],now=0,storage=memoryStorage(),country='NL',countryHidden=false,checkGate=null,...options}={}){
  const sent=[];
  const probes=[];
  const reachable=(url)=>!state.blocked.some((host)=>url.startsWith(host))&&!state.hanging.some((host)=>url.startsWith(host));
  const router=createSupabaseRouter({
    directUrl:DIRECT,proxyUrl:PROXY,storage,now:()=>state.now,wait:()=>new Promise(()=>{}),
    probe:async(url,timeoutMs)=>{probes.push({url,timeoutMs});await state.checkGate;return reachable(url);},
    locate:async(url,timeoutMs)=>{probes.push({url,timeoutMs});await state.checkGate;return !reachable(url)?null:state.countryHidden?'':state.country;},
    ...options,
  });
  const state={now,sent,probes,router,storage,blocked,hanging,country,countryHidden,checkGate};
  state.fetch=createResilientFetch((input,init)=>{
    const url=String(input?.url??input);
    sent.push({url,method:init.method??'GET'});
    if (init.signal?.aborted) return Promise.reject(new DOMException('The operation was aborted.','AbortError'));
    if (state.hanging.some((host)=>url.startsWith(host)))
      return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('The operation was aborted.','AbortError'))));
    if (state.blocked.some((host)=>url.startsWith(host))) return Promise.reject(new TypeError('Load failed'));
    return Promise.resolve(new Response('{}',{status:200}));
  },{retryDelayMs:1,readTimeoutMs:30,writeTimeoutMs:30,router});
  return state;
}
const hosts=(sent)=>sent.map(({url})=>url.startsWith(PROXY)?'proxy':url.startsWith(DIRECT)?'direct':'other');
const tick=()=>new Promise((resolve)=>setTimeout(resolve,0));

// --- Without a gateway nothing changes ---
{
  const refuse=async()=>{throw new Error('No check without a gateway');};
  const router=createSupabaseRouter({directUrl:DIRECT,proxyUrl:'',probe:refuse,locate:refuse});
  assert.equal(router.enabled,false);
  assert.equal(router.owns(`${DIRECT}/rest/v1/workouts`),false);
  assert.equal(router.rewrite(`${DIRECT}/storage/v1/object/sign/a.jpg?token=t`),`${DIRECT}/storage/v1/object/sign/a.jpg?token=t`);
  const sent=[];
  const fetcher=createResilientFetch(async(input)=>{sent.push(String(input));return new Response('{}');},{router});
  await fetcher(`${DIRECT}/rest/v1/workouts?select=*`);
  assert.deepEqual(sent,[`${DIRECT}/rest/v1/workouts?select=*`]);
  assert.equal(await router.recheck(),'direct');
}

// --- A blocked project is found before the first request, which goes to the gateway ---
{
  const w=world({blocked:[DIRECT],now:1000});
  const response=await w.fetch(`${DIRECT}/rest/v1/workouts?select=id,name&order=created_at.desc`,{headers:{apikey:'key'}});
  assert.equal(response.status,200);
  assert.deepEqual(w.sent.map(({url})=>url),[`${PROXY}/rest/v1/workouts?select=id,name&order=created_at.desc`],'Path and query reach the gateway unchanged');
  assert.deepEqual(w.probes,[{url:`${DIRECT}/auth/v1/health`,timeoutMs:4000},{url:`${DIRECT}/cdn-cgi/trace`,timeoutMs:4000}],'Two short checks at once, not a full request timeout');
  assert.deepEqual(JSON.parse(w.storage.getItem(SUPABASE_ROUTE_STORAGE_KEY)),{route:'proxy',until:1000+7*DAY});
  await w.fetch(`${DIRECT}/rest/v1/profiles?select=*`);
  assert.equal(w.probes.length,2,'The check runs once per page');
  assert.deepEqual(hosts(w.sent),['proxy','proxy']);
}

// --- Russia without a VPN: the gateway, even on Wi-Fi where the project answers ---
{
  const w=world({country:'RU',now:1000});
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  await w.fetch(`${DIRECT}/rest/v1/workout_sets`,{method:'POST',body:'{"weight":80}'});
  assert.deepEqual(hosts(w.sent),['proxy','proxy']);
  assert.deepEqual(JSON.parse(w.storage.getItem(SUPABASE_ROUTE_STORAGE_KEY)),{route:'proxy',until:1000+7*DAY});
}

// --- Any other place, a VPN included: the project directly, as before the gateway ---
for (const country of ['NL','DE','US','KZ','T1']) {
  const w=world({country});
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  assert.deepEqual(hosts(w.sent),['direct'],`${country} goes to the project`);
  assert.equal(w.storage.getItem(SUPABASE_ROUTE_STORAGE_KEY),null);
}

// --- A VPN turned on after the gateway was needed: the first request is already direct ---
{
  const storage=memoryStorage(remembered(5*HOUR));
  const w=world({storage,now:HOUR,country:'NL'});
  await w.fetch(`${DIRECT}/auth/v1/user`);
  assert.deepEqual(hosts(w.sent),['direct'],'The gateway is not kept for hours any more');
  assert.equal(storage.getItem(SUPABASE_ROUTE_STORAGE_KEY),null);
}

// --- A phone that needed the gateway does not wait on the block again ---
{
  let headStart=null;
  const storage=memoryStorage(remembered(5*HOUR));
  const w=world({storage,now:HOUR,blocked:[DIRECT],checkGate:new Promise(()=>{}),wait:(ms)=>{headStart=ms;return Promise.resolve();}});
  await w.fetch(`${DIRECT}/auth/v1/user`);
  assert.equal(headStart,1000,'One second for a VPN to answer, not the four of a blocked host');
  assert.deepEqual(hosts(w.sent),['proxy']);
}

// --- A slow answer still moves the page off the gateway when it arrives ---
{
  let open;
  const storage=memoryStorage(remembered(5*HOUR));
  const w=world({storage,now:HOUR,country:'DE',checkGate:new Promise((resolve)=>{open=resolve;}),wait:()=>Promise.resolve()});
  await w.fetch(`${DIRECT}/rest/v1/a`);
  open();
  await tick();
  await w.fetch(`${DIRECT}/rest/v1/b`);
  assert.deepEqual(hosts(w.sent),['proxy','direct']);
}

// --- Without the memory the first request waits for the answer ---
{
  let open;
  const w=world({country:'RU',checkGate:new Promise((resolve)=>{open=resolve;}),wait:()=>Promise.resolve()});
  const pending=w.fetch(`${DIRECT}/rest/v1/a`);
  await tick();
  assert.deepEqual(w.sent,[],'Nothing is sent on a guess');
  open();
  await pending;
  assert.deepEqual(hosts(w.sent),['proxy']);
}

// --- An expired memory is no head start ---
{
  const storage=memoryStorage(remembered(10));
  const w=world({storage,now:20});
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  assert.deepEqual(hosts(w.sent),['direct']);
  assert.equal(storage.getItem(SUPABASE_ROUTE_STORAGE_KEY),null);
}

// --- A country that cannot be read (a content blocker) leaves the old rule: a project that answers is used ---
{
  const w=world({countryHidden:true});
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  assert.deepEqual(hosts(w.sent),['direct']);
  const failing=createSupabaseRouter({directUrl:DIRECT,proxyUrl:PROXY,probe:async()=>true,locate:async()=>{throw new Error('blocked by the client');}});
  assert.equal(await failing.ready(),'direct');
  const old=createSupabaseRouter({directUrl:DIRECT,proxyUrl:PROXY,probe:async()=>false});
  assert.equal(await old.ready(),'proxy','No country source at all: reachability alone decides');
}

// --- The VPN is switched while the app is open: the page looks again when it is back on the screen ---
{
  const w=world({country:'RU'});
  await w.fetch(`${DIRECT}/rest/v1/a`);
  assert.equal(w.router.route,'proxy');
  w.country='NL';
  assert.equal(await w.router.recheck(),'proxy','Not more often than once in ten seconds');
  w.now+=10_000;
  assert.equal(await w.router.recheck(),'direct','VPN on: back to the project');
  await w.fetch(`${DIRECT}/rest/v1/b`);
  w.country='RU';
  w.now+=10_000;
  const [first,second]=await Promise.all([w.router.recheck(),w.router.recheck()]);
  assert.deepEqual([first,second],['proxy','proxy'],'VPN off: the gateway again');
  assert.equal(w.probes.filter(({url})=>url.endsWith('/cdn-cgi/trace')).length,3,'Two calls at once share one check');
  await w.fetch(`${DIRECT}/rest/v1/c`);
  assert.deepEqual(hosts(w.sent),['proxy','direct','proxy']);
}

// --- A network that is still waking up says nothing and changes nothing ---
{
  const w=world({country:'NL'});
  await w.fetch(`${DIRECT}/rest/v1/a`);
  w.blocked.push(DIRECT);
  w.now+=60_000;
  assert.equal(await w.router.recheck(),'direct');
  assert.equal(w.storage.getItem(SUPABASE_ROUTE_STORAGE_KEY),null);
  const fresh=world({country:'NL'});
  assert.equal(await fresh.router.recheck(),'direct');
  assert.deepEqual(fresh.probes,[],'Before the first request there is nothing to look at again');
}

// --- A block that starts mid-session moves reads to the gateway at once ---
{
  const w=world();
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  w.blocked.push(DIRECT);
  const response=await w.fetch(`${DIRECT}/rest/v1/workout_sets?select=*`);
  assert.equal(response.status,200,'The screen gets its data');
  assert.deepEqual(hosts(w.sent),['direct','direct','proxy']);
  assert.equal(w.router.route,'proxy');
}

// --- A host that hangs instead of failing is left after the read timeout ---
{
  const w=world({hanging:[DIRECT]});
  w.hanging.length=0;
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  w.hanging.push(DIRECT);
  assert.equal((await w.fetch(`${DIRECT}/rest/v1/workouts`)).status,200);
  assert.deepEqual(hosts(w.sent),['direct','direct','proxy']);
}

// --- The way back: a gateway that stops answering hands reads back to the project ---
{
  const w=world({blocked:[DIRECT]});
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  w.blocked.splice(0,1,PROXY);
  assert.equal((await w.fetch(`${DIRECT}/rest/v1/workouts`)).status,200);
  assert.deepEqual(hosts(w.sent),['proxy','proxy','direct']);
  assert.equal(w.router.route,'direct');
  assert.equal(w.storage.getItem(SUPABASE_ROUTE_STORAGE_KEY),null);
}

// --- Requests failing together switch the route once, not back and forth ---
{
  const w=world();
  await w.fetch(`${DIRECT}/rest/v1/a`);
  w.blocked.push(DIRECT);
  const results=await Promise.all([1,2,3].map((n)=>w.fetch(`${DIRECT}/rest/v1/t${n}`)));
  assert.deepEqual(results.map((r)=>r.status),[200,200,200]);
  assert.equal(w.router.route,'proxy');
  assert.equal(hosts(w.sent).filter((h)=>h==='proxy').length,3);
}

// --- A lost write is not sent twice, but the next one takes the gateway ---
{
  const w=world();
  await w.fetch(`${DIRECT}/rest/v1/a`);
  w.blocked.push(DIRECT);
  await assert.rejects(w.fetch(`${DIRECT}/rest/v1/workout_sets`,{method:'POST',body:'{"weight":80}'}),/Load failed/);
  assert.deepEqual(hosts(w.sent),['direct','direct'],'The set may have been saved: no automatic repeat');
  assert.equal((await w.fetch(`${DIRECT}/rest/v1/workout_sets`,{method:'POST',body:'{"weight":80}'})).status,200);
  assert.deepEqual(hosts(w.sent),['direct','direct','proxy']);
}

// --- Token refresh and signed links are safe to repeat and move over at once ---
for (const [path,method] of [['/auth/v1/token?grant_type=refresh_token','POST'],['/storage/v1/object/sign/exercise-photos/a.jpg','POST']]) {
  const w=world();
  await w.fetch(`${DIRECT}/rest/v1/a`);
  w.blocked.push(DIRECT);
  assert.equal((await w.fetch(`${DIRECT}${path}`,{method,body:'{}'})).status,200,`${path} is repeated through the gateway`);
  assert.deepEqual(hosts(w.sent),['direct','direct','proxy']);
}

// --- A file too big for the gateway goes to the project when it answers (Wi-Fi in Russia) ---
{
  const upload=`${DIRECT}/storage/v1/object/avatars/user/photo.jpg`;
  const form=(bytes)=>{const body=new FormData();body.append('cacheControl','3600');body.append('',new Blob([new Uint8Array(bytes)]));return body;};
  const w=world({country:'RU'});
  await w.fetch(upload,{method:'POST',body:form(5*MB)});
  await w.fetch(upload,{method:'POST',body:form(MB)});
  await w.fetch(upload,{method:'PUT',body:new Blob([new Uint8Array(3*MB)])});
  await w.fetch(upload,{method:'PUT',body:new ArrayBuffer(3*MB)});
  await w.fetch(`${DIRECT}/rest/v1/profiles`,{method:'PATCH',body:'{"avatar_path":"user/photo.jpg"}'});
  assert.deepEqual(hosts(w.sent),['direct','proxy','direct','direct','proxy'],'Only what the gateway cannot take leaves it');
  assert.equal(w.router.route,'proxy','The route itself stays');

  const mobile=world({blocked:[DIRECT]});
  await mobile.fetch(upload,{method:'POST',body:form(5*MB)});
  assert.deepEqual(hosts(mobile.sent),['proxy'],'A blocked project is no way out');

  const lost=world({country:'RU'});
  await lost.fetch(`${DIRECT}/rest/v1/a`);
  lost.blocked.push(DIRECT);
  await assert.rejects(lost.fetch(upload,{method:'POST',body:form(5*MB)}),/Load failed/);
  assert.equal(lost.router.route,'proxy','A failed detour does not switch the route');
  await lost.fetch(upload,{method:'POST',body:form(5*MB)});
  assert.deepEqual(hosts(lost.sent),['proxy','direct','proxy'],'The project stopped answering: the next file tries the gateway');
}

// --- Leaving a screen is no network failure ---
{
  const w=world({hanging:[DIRECT]});
  w.hanging.length=0;
  await w.fetch(`${DIRECT}/rest/v1/a`);
  w.hanging.push(DIRECT);
  const controller=new AbortController();
  const pending=w.fetch(`${DIRECT}/rest/v1/slow`,{signal:controller.signal});
  controller.abort();
  await assert.rejects(pending);
  assert.equal(w.router.route,'direct');
}

// --- Other hosts are never touched ---
{
  const w=world({blocked:[DIRECT]});
  await w.fetch('https://api.github.com/repos');
  assert.deepEqual(w.probes,[]);
  assert.deepEqual(hosts(w.sent),['other']);
}

// --- Photos and videos follow the route: <img> and <video> do not go through fetch ---
{
  const w=world({blocked:[DIRECT]});
  const link=`${DIRECT}/storage/v1/object/sign/exercise-videos/a.mp4?token=abc`;
  assert.equal(w.router.rewrite(link),link,'Before the check the project is assumed');
  await w.router.ready();
  assert.equal(w.router.rewrite(link),`${PROXY}/storage/v1/object/sign/exercise-videos/a.mp4?token=abc`);
  assert.equal(w.router.rewrite(null),null);
  assert.equal(w.router.rewrite('https://www.youtube.com/watch?v=1'),'https://www.youtube.com/watch?v=1');
}

// --- "Повторить" accepts whichever route answers and takes the one for the place ---
{
  const w=world({blocked:[DIRECT]});
  assert.equal(await w.router.reachable(),true);
  assert.equal(w.router.route,'proxy');
  assert.deepEqual(w.probes.map((p)=>p.url),[`${DIRECT}/auth/v1/health`,`${DIRECT}/cdn-cgi/trace`,`${PROXY}/auth/v1/health`]);
  w.blocked.splice(0,1,PROXY,DIRECT);
  assert.equal(await w.router.reachable(),false,'No network at all');
  w.blocked.length=0;
  assert.equal(await w.router.reachable(),true);
  assert.equal(w.router.route,'direct');
  w.country='RU';
  assert.equal(await w.router.reachable(),true);
  assert.equal(w.router.route,'proxy');
}

// --- Storage that throws (private mode) keeps the route for the page ---
{
  const broken={getItem(){throw new Error('denied');},setItem(){throw new Error('denied');},removeItem(){throw new Error('denied');}};
  const w=world({blocked:[DIRECT],storage:broken});
  assert.equal((await w.fetch(`${DIRECT}/rest/v1/a`)).status,200);
  assert.equal(w.router.route,'proxy');
}

// --- The country is read from Cloudflare's answer on the project's own host ---
{
  const trace='fl=87f578\nh=project.supabase.co\nip=203.0.113.7\nts=1797322531.000\ncolo=DME\nloc=RU\ntls=TLSv1.3\nwarp=off\n';
  assert.equal(countryOfTrace(trace),'RU');
  assert.equal(countryOfTrace(trace.replace(/\n/g,'\r\n')),'RU');
  assert.equal(countryOfTrace(trace.replace('loc=RU','loc=NL')),'NL');
  assert.equal(countryOfTrace('colo=DME\n'),'');
  assert.equal(countryOfTrace('<html>geoloc=RU</html>'),'');
  assert.equal(countryOfTrace(null),'');
  const asked=[];
  const answer=(body)=>async(url,init)=>{asked.push({url,cache:init.cache,mode:init.mode});return new Response(body);};
  assert.equal(await readExitCountry(`${DIRECT}/cdn-cgi/trace`,50,answer(trace)),'RU');
  assert.deepEqual(asked,[{url:`${DIRECT}/cdn-cgi/trace`,cache:'no-store',mode:undefined}],'The answer has to be readable and fresh');
  assert.equal(await readExitCountry(`${DIRECT}/cdn-cgi/trace`,50,answer('not found')),'');
  assert.equal(await readExitCountry(`${DIRECT}/cdn-cgi/trace`,50,async()=>{throw new TypeError('Load failed');}),null);
  const hang=(url,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))));
  assert.equal(await readExitCountry(`${DIRECT}/cdn-cgi/trace`,5,hang),null,'A host that hangs is left after the limit');
}

// --- The app is wired to the router ---
const client=read('src/lib/supabase.js');
assert.match(client,/import\.meta\.env\.VITE_SUPABASE_PROXY_URL/);
assert.match(client,/createResilientFetch\(.*\{ router: supabaseRouter \}\)/,'Every Supabase request goes through the router');
assert.match(client,/locate: \(url, timeoutMs\) => readExitCountry\(url, timeoutMs\)/,'The route follows the country');
assert.match(client,/addEventListener\('visibilitychange',[\s\S]*?visibilityState === 'visible'\) supabaseRouter\.recheck\(\)/,'Back on the screen the route is looked at again');
assert.match(client,/addEventListener\('online', \(\) => supabaseRouter\.recheck\(\)\)/);
assert.match(client,/files\.createSignedUrl = async[\s\S]*?supabaseRouter\.rewrite\(result\.data\.signedUrl\)/,'Signed photo and video links follow the route');
assert.match(client,/routeSignedLinks\(createClient\(/);
assert.match(client,/isSupabaseReachable = \(\) => supabaseRouter\.reachable\(\)/,'"Повторить" checks the gateway too');
assert.match(read('.env.example'),/^# ?VITE_SUPABASE_PROXY_URL=/m);

// --- The gateway forwards only this project's four APIs, with headers and query intact ---
const project=read('.env.production').match(/^VITE_SUPABASE_URL=(\S+)$/m)?.[1];
assert.ok(project,'The production project address is known');
const spec=read('infra/yandex-api-gateway.yaml');
const routes=[...spec.matchAll(/^  (\/\w+\/v1\/\{path\+\}):$/gm)].map((m)=>m[1]);
assert.deepEqual(routes,['/auth/v1/{path+}','/rest/v1/{path+}','/storage/v1/{path+}','/functions/v1/{path+}']);
for (const api of ['auth','rest','storage','functions'])
  assert.ok(spec.includes(`url: ${project}/${api}/v1/{path}`),`${api} goes to the production project`);
assert.equal(spec.match(/x-yc-apigateway-any-method:/g)?.length,4,'Every method, including CORS preflight, is forwarded');
assert.equal(spec.match(/^ {10}'\*': '\*'$/gm)?.length,8,'All headers and query parameters are forwarded');
assert.equal(spec.match(new RegExp(`Host: ${project.replace('https://','').replace(/\./g,'\\.')}$`,'gm'))?.length,4,'Supabase routes by Host, not the gateway address');

console.log('Supabase route fallback contracts passed.');
