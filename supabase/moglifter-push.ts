// moglifter workout-day reminders. Supabase Edge Function named: moglifter-push
// Paste this whole file in Supabase > Edge Functions > Deploy a new function > Via Editor.
// It keeps no secret in the website: the reminder signing key is made here on first use and stored in your database,
// in a table the website cannot read. It also creates its own tables and a 10-minute schedule the first time it runs.
import postgres from 'npm:postgres@3.4.5';
const SITE='https://kyair7882-ctrl.github.io/moglifter/';
const FN='moglifter-push';
const sql=postgres(Deno.env.get('SUPABASE_DB_URL'),{prepare:false,max:1});
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const HOSTS=/^([a-z0-9-]+\.)?push\.apple\.com$|^fcm\.googleapis\.com$|^updates\.push\.services\.mozilla\.com$|^[a-z0-9-]+\.notify\.windows\.com$/;
// ---- web push core (RFC 8291 aes128gcm + RFC 8292 VAPID), WebCrypto only ----
const te=new TextEncoder();
const b64u=a=>{let s='';const u=new Uint8Array(a);for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')};
const ub64=s=>{s=String(s).replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';const b=atob(s);const u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u};
const cat=(...a)=>{const n=a.reduce((x,y)=>x+y.length,0);const o=new Uint8Array(n);let p=0;for(const x of a){o.set(x,p);p+=x.length}return o};
async function hkdf(salt,ikm,info,len){const k=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},k,len*8))}
async function newVapid(){const kp=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);const pub=new Uint8Array(await crypto.subtle.exportKey('raw',kp.publicKey));const jwk=await crypto.subtle.exportKey('jwk',kp.privateKey);return {pub:b64u(pub),jwk}}
async function vapidAuth(endpoint,vapid,sub){const aud=new URL(endpoint).origin;const h=b64u(te.encode(JSON.stringify({typ:'JWT',alg:'ES256'})));const p=b64u(te.encode(JSON.stringify({aud,exp:Math.floor(Date.now()/1000)+12*3600,sub})));
 const key=await crypto.subtle.importKey('jwk',vapid.jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,te.encode(h+'.'+p));return 'vapid t='+h+'.'+p+'.'+b64u(sig)+', k='+vapid.pub}
async function encrypt(sub,plain){const ua=ub64(sub.keys.p256dh),auth=ub64(sub.keys.auth);if(ua.length!==65||auth.length!==16)throw new Error('bad keys');
 const eph=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);const asPub=new Uint8Array(await crypto.subtle.exportKey('raw',eph.publicKey));
 const uaKey=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]);const ecdh=new Uint8Array(await crypto.subtle.deriveBits({name:'ECDH',public:uaKey},eph.privateKey,256));
 const ikm=await hkdf(auth,ecdh,cat(te.encode('WebPush: info\0'),ua,asPub),32);const salt=crypto.getRandomValues(new Uint8Array(16));
 const cek=await hkdf(salt,ikm,te.encode('Content-Encoding: aes128gcm\0'),16),nonce=await hkdf(salt,ikm,te.encode('Content-Encoding: nonce\0'),12);
 const k=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);const ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},k,cat(te.encode(plain),new Uint8Array([2]))));
 const hd=new Uint8Array(21);hd.set(salt,0);new DataView(hd.buffer).setUint32(16,4096);hd[20]=65;return cat(hd,asPub,ct)}
async function sendPush(sub,payload,vapid,subject){const body=await encrypt(sub,JSON.stringify(payload));
 const r=await fetch(sub.endpoint,{method:'POST',headers:{'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'43200',Urgency:'normal',Authorization:await vapidAuth(sub.endpoint,vapid,subject)},body});
 let t='';try{t=(await r.text()).slice(0,200)}catch(e){}return {status:r.status,text:t}}
// ---- end core ----
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...CORS,'Content-Type':'application/json'}});
let ready=null,cronOk=null;
async function setup(){
 await sql.unsafe(`create table if not exists public.push_conf (id int primary key default 1 check (id=1), pub text not null, priv jsonb not null, created_at timestamptz not null default now());
  create table if not exists public.push_subs (key_hash text primary key, sub jsonb not null, tz text not null, at text not null, days jsonb not null default '{}', last_sent date, last_test timestamptz, last_status int, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
  alter table public.push_conf enable row level security; alter table public.push_subs enable row level security;
  revoke all on public.push_conf from anon, authenticated; revoke all on public.push_subs from anon, authenticated;`);
 try{await sql.unsafe(`create extension if not exists pg_net with schema extensions`)}catch(e){}
 try{await sql.unsafe(`create extension if not exists pg_cron`)}catch(e){}
 try{const url=(Deno.env.get('SUPABASE_URL')||'').replace(/\/+$/,'')+'/functions/v1/'+FN;
  await sql`select cron.schedule('moglifter-push','*/10 * * * *',${`select net.http_post(url:='${url}', headers:='{"Content-Type":"application/json"}'::jsonb, body:='{"op":"run"}'::jsonb)`})`;cronOk=true}catch(e){cronOk=false;console.log('cron',String(e))}}
async function vapid(){let r=await sql`select pub,priv from public.push_conf where id=1`;if(!r.length){const v=await newVapid();await sql`insert into public.push_conf (id,pub,priv) values (1,${v.pub},${sql.json(v.jwk)}) on conflict (id) do nothing`;r=await sql`select pub,priv from public.push_conf where id=1`}return {pub:r[0].pub,jwk:r[0].priv}}
async function hash(k){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',te.encode(k))),b=>b.toString(16).padStart(2,'0')).join('')}
function local(tz,d=new Date()){const p=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
 return {date:p.year+'-'+p.month+'-'+p.day,wd:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday),min:(+p.hour%24)*60+(+p.minute)}}
const validK=k=>typeof k==='string'&&/^[a-z0-9]{24,64}$/.test(k);
function cleanSub(s){if(!s||typeof s!=='object'||typeof s.endpoint!=='string'||s.endpoint.length>1200)return null;let u;try{u=new URL(s.endpoint)}catch(e){return null}if(u.protocol!=='https:'||!HOSTS.test(u.hostname))return null;
 const k=s.keys||{};if(typeof k.p256dh!=='string'||typeof k.auth!=='string'||!/^[A-Za-z0-9_-]{80,100}$/.test(k.p256dh)||!/^[A-Za-z0-9_-]{16,32}$/.test(k.auth))return null;return {endpoint:s.endpoint,keys:{p256dh:k.p256dh,auth:k.auth}}}
function cleanDays(d){const o={};if(d&&typeof d==='object')for(let i=0;i<7;i++){const x=d[i];if(x&&typeof x==='object'&&typeof x.t==='string'&&x.t)o[i]={t:x.t.slice(0,80),b:String(x.b||'').slice(0,200)}}return o}
async function deliver(row,payload,v){const r=await sendPush(row.sub,payload,v,SITE);if(r.status===404||r.status===410)await sql`delete from public.push_subs where key_hash=${row.key_hash}`;else await sql`update public.push_subs set last_status=${r.status} where key_hash=${row.key_hash}`;return r}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:CORS});
 if(req.method!=='POST')return json({error:'POST only'},405);
 let b={};try{b=await req.json()}catch(e){}
 try{if(!ready)ready=setup();await ready}catch(e){ready=null;return json({error:'setup failed: '+String(e).slice(0,200)},500)}
 const v=await vapid();const op=b.op;
 if(op==='key')return json({pub:v.pub,cron:cronOk});
 if(op==='save'){if(!validK(b.k))return json({error:'bad key'},400);const sub=cleanSub(b.sub);if(!sub)return json({error:'this push service is not supported'},400);
  const tz=String(b.tz||'UTC').slice(0,64);try{new Intl.DateTimeFormat('en-US',{timeZone:tz})}catch(e){return json({error:'bad time zone'},400)}
  const at=/^([01]\d|2[0-3]):[0-5]\d$/.test(b.at)?b.at:'08:00';const days=cleanDays(b.days);const h=await hash(b.k);
  const n=await sql`select count(*)::int as n from public.push_subs`;const ex=await sql`select 1 from public.push_subs where key_hash=${h}`;if(!ex.length&&n[0].n>=2000)return json({error:'full'},429);
  await sql`insert into public.push_subs (key_hash,sub,tz,at,days) values (${h},${sql.json(sub)},${tz},${at},${sql.json(days)}) on conflict (key_hash) do update set sub=excluded.sub,tz=excluded.tz,at=excluded.at,days=excluded.days,updated_at=now(),last_sent=case when public.push_subs.at<>excluded.at then null else public.push_subs.last_sent end`;
  return json({ok:true,cron:cronOk})}
 if(op==='off'){if(!validK(b.k))return json({error:'bad key'},400);await sql`delete from public.push_subs where key_hash=${await hash(b.k)}`;return json({ok:true})}
 if(op==='has'){if(!validK(b.k))return json({error:'bad key'},400);const r=await sql`select at,last_status from public.push_subs where key_hash=${await hash(b.k)}`;return json({on:!!r.length,last_status:r.length?r[0].last_status:null,cron:cronOk})}
 if(op==='test'){if(!validK(b.k))return json({error:'bad key'},400);const h=await hash(b.k);
  const r=await sql`update public.push_subs set last_test=now() where key_hash=${h} and (last_test is null or last_test<now()-interval '15 seconds') returning key_hash,sub`;
  if(!r.length){const e=await sql`select 1 from public.push_subs where key_hash=${h}`;return json({error:e.length?'wait a few seconds and try again':'reminders are off on this device'},e.length?429:404)}
  const s=await deliver(r[0],{title:'moglifter',body:'Reminders are on. You\u2019ll get one on each workout day.',tag:'moglifter-test',url:SITE+'#plan'},v);return json({status:s.status,text:s.status>=300?s.text:''})}
 if(op==='run'){const rows=await sql`select key_hash,sub,tz,at,days,last_sent from public.push_subs`;let sent=0,due=0;
  for(const row of rows){let L;try{L=local(row.tz)}catch(e){continue}const d=row.days&&row.days[L.wd];if(!d)continue;const [hh,mm]=row.at.split(':').map(Number);const t=hh*60+mm;
   if(L.min<t||L.min>=t+240)continue;if(row.last_sent&&new Date(row.last_sent).toISOString().slice(0,10)===L.date)continue;due++;
   const m=await sql`update public.push_subs set last_sent=${L.date} where key_hash=${row.key_hash} and (last_sent is null or last_sent<>${L.date}::date) returning key_hash`;if(!m.length)continue;
   try{const r=await deliver(row,{title:d.t,body:d.b,tag:'moglifter-day',url:SITE+'#exercises'},v);if(r.status<300)sent++}catch(e){console.log('send',String(e))}}
  return json({checked:rows.length,due,sent,cron:cronOk})}
 return json({error:'unknown op'},400)});
