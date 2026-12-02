import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createResilientFetch} from '../src/lib/requestResilience.js';
import {SUPABASE_ROUTE_STORAGE_KEY,createSupabaseRouter} from '../src/lib/supabaseRoute.js';

// Issue #67: some mobile operators do not let *.supabase.co through. The app must
// reach the same API through the gateway instead of showing "no connection".
const read=(file)=>fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const DIRECT='https://project.supabase.co';
const PROXY='https://gateway.apigw.yandexcloud.net';
const HOUR=60*60*1000;

function memoryStorage(initial={}){
  const items=new Map(Object.entries(initial));
  return {items,getItem:(key)=>items.get(key)??null,setItem:(key,value)=>items.set(key,String(value)),removeItem:(key)=>items.delete(key)};
}

// A network where some hosts are blocked: requests to them fail like Safari's "Load failed".
function world({blocked=[],hanging=[],now=0,storage=memoryStorage()}={}){
  const sent=[];
  const probes=[];
  const reachable=(url)=>!blocked.some((host)=>url.startsWith(host))&&!hanging.some((host)=>url.startsWith(host));
  const router=createSupabaseRouter({
    directUrl:DIRECT,proxyUrl:PROXY,storage,now:()=>state.now,
    probe:async(url,timeoutMs)=>{probes.push({url,timeoutMs});return reachable(url);},
  });
  const state={now,sent,probes,router,storage,blocked,hanging};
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

// --- Without a gateway nothing changes ---
{
  const router=createSupabaseRouter({directUrl:DIRECT,proxyUrl:'',probe:async()=>{throw new Error('No probe without a gateway');}});
  assert.equal(router.enabled,false);
  assert.equal(router.owns(`${DIRECT}/rest/v1/workouts`),false);
  assert.equal(router.rewrite(`${DIRECT}/storage/v1/object/sign/a.jpg?token=t`),`${DIRECT}/storage/v1/object/sign/a.jpg?token=t`);
  const sent=[];
  const fetcher=createResilientFetch(async(input)=>{sent.push(String(input));return new Response('{}');},{router});
  await fetcher(`${DIRECT}/rest/v1/workouts?select=*`);
  assert.deepEqual(sent,[`${DIRECT}/rest/v1/workouts?select=*`]);
}

// --- A blocked project is found before the first request, which goes to the gateway ---
{
  const w=world({blocked:[DIRECT],now:1000});
  const response=await w.fetch(`${DIRECT}/rest/v1/workouts?select=id,name&order=created_at.desc`,{headers:{apikey:'key'}});
  assert.equal(response.status,200);
  assert.deepEqual(w.sent.map(({url})=>url),[`${PROXY}/rest/v1/workouts?select=id,name&order=created_at.desc`],'Path and query reach the gateway unchanged');
  assert.deepEqual(w.probes,[{url:`${DIRECT}/auth/v1/health`,timeoutMs:4000}],'One short check, not a full request timeout');
  assert.deepEqual(JSON.parse(w.storage.getItem(SUPABASE_ROUTE_STORAGE_KEY)),{route:'proxy',until:1000+6*HOUR});
  await w.fetch(`${DIRECT}/rest/v1/profiles?select=*`);
  assert.equal(w.probes.length,1,'The check runs once per page');
  assert.deepEqual(hosts(w.sent),['proxy','proxy']);
}

// --- A reachable project is used directly, as before ---
{
  const storage=memoryStorage({[SUPABASE_ROUTE_STORAGE_KEY]:JSON.stringify({route:'proxy',until:10})});
  const w=world({storage,now:20});
  await w.fetch(`${DIRECT}/rest/v1/workouts`);
  assert.deepEqual(hosts(w.sent),['direct'],'An expired memory checks the project again');
  assert.equal(storage.getItem(SUPABASE_ROUTE_STORAGE_KEY),null);
}

// --- A phone that needed the gateway keeps it without waiting on the block again ---
{
  const storage=memoryStorage({[SUPABASE_ROUTE_STORAGE_KEY]:JSON.stringify({route:'proxy',until:5*HOUR})});
  const w=world({storage,now:HOUR});
  await w.fetch(`${DIRECT}/auth/v1/user`);
  assert.deepEqual(w.probes,[]);
  assert.deepEqual(hosts(w.sent),['proxy']);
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

// --- "Повторить" accepts whichever route answers ---
{
  const w=world({blocked:[DIRECT]});
  assert.equal(await w.router.reachable(),true);
  assert.equal(w.router.route,'proxy');
  assert.deepEqual(w.probes.map((p)=>p.url),[`${DIRECT}/auth/v1/health`,`${PROXY}/auth/v1/health`]);
  w.blocked.splice(0,1,PROXY,DIRECT);
  assert.equal(await w.router.reachable(),false,'No network at all');
  w.blocked.length=0;
  assert.equal(await w.router.reachable(),true);
  assert.equal(w.router.route,'direct');
}

// --- Storage that throws (private mode) keeps the route for the page ---
{
  const broken={getItem(){throw new Error('denied');},setItem(){throw new Error('denied');},removeItem(){throw new Error('denied');}};
  const w=world({blocked:[DIRECT],storage:broken});
  assert.equal((await w.fetch(`${DIRECT}/rest/v1/a`)).status,200);
  assert.equal(w.router.route,'proxy');
}

// --- The app is wired to the router ---
const client=read('src/lib/supabase.js');
assert.match(client,/import\.meta\.env\.VITE_SUPABASE_PROXY_URL/);
assert.match(client,/createResilientFetch\(.*\{ router: supabaseRouter \}\)/,'Every Supabase request goes through the router');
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
