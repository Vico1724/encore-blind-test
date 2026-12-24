const cookieName='__Host-encore'
const lifetime=12*60*60,windowMs=900000
const encoder=new TextEncoder()
const bin=h=>Uint8Array.from(h.match(/../g),c=>parseInt(c,16))
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const rand=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
const dbSession=async (env,v)=> hex(await crypto.subtle.digest('SHA-256',encoder.encode('sess:'+env.SERVER_KEY+':'+env.PASS_DIGEST+':'+v)))
const readCookie=(r,name=cookieName)=>((r.headers.get('Cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))||'').slice(name.length+1)
const safeHeaders={
 'Cache-Control':'private, no-store, max-age=0, must-revalidate','Pragma':'no-cache','X-Robots-Tag':'noindex, nofollow, noarchive',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin',
 'Vary':'Cookie','Permissions-Policy':'camera=(), microphone=(), geolocation=()'
}
function response(data,status=200,headers={}){
 return new Response(data,{status,headers:{...safeHeaders,...headers}})
}
function json(o,status=200,headers={}){return response(JSON.stringify(o),status,{'Content-Type':'application/json; charset=utf-8',...headers})}
function html(data,headers={}){
 const nonce=rand()
 return response(data.replaceAll('<script>','<script nonce="'+nonce+'">'),200,{'Content-Type':'text/html; charset=utf-8',
 'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' data: blob:; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'",'X-Frame-Options':'DENY',...headers})
}
const redirect=path=>response(null,303,{Location:path})
const makeCookie=(v,ttl)=>cookieName+'='+v+'; Path=/; Max-Age='+ttl+'; HttpOnly; Secure; SameSite=Lax'
async function secretOK(e,password){
 const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits'])
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',iterations:100000,salt:bin(e.PASS_SALT)},material,256)
 const key=await crypto.subtle.importKey('raw',bin(e.SERVER_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])
 const mac=await crypto.subtle.sign('HMAC',key,bin(e.PASS_DIGEST))
 return crypto.subtle.verify('HMAC',key,mac,bits)
}
// A request reserves one slot before any password verification. Atomic SQL protects against concurrent requests.
async function reserve(db,scope,limit,now){
 const result=await db.prepare('INSERT INTO gates(scope,started,used) VALUES (?, ?, 1) ON CONFLICT(scope) DO UPDATE SET used=CASE WHEN started<=? THEN 1 ELSE used+1 END, started=CASE WHEN started<=? THEN excluded.started ELSE started END WHERE started<=? OR used<? RETURNING started,used').bind(scope,now,now-windowMs,now-windowMs,now-windowMs,limit).first()
 if(result)return {scope,started:result.started,used:Number(result.used)}
 const row=await db.prepare('SELECT started FROM gates WHERE scope=?').bind(scope).first()
 return {delay:Math.max(1,Math.ceil(((row?.started||now)+windowMs-now)/1000))}
}
const refund=(db,r)=>db.prepare('UPDATE gates SET used=MAX(0,used-1) WHERE scope=? AND started=?').bind(r.scope,r.started)
const blocked=r=>json({ok:false},429,{'Retry-After':String(r.delay)})
async function session(req,e){
 const cookie=readCookie(req)
 if(!/^[a-f0-9]{64}$/.test(cookie))return null
 const id=await dbSession(e,cookie)
 return e.DB.prepare('SELECT id,nickname FROM visits WHERE id=? AND expires>?').bind(id,Date.now()).first()
}
async function authenticate(req,e){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return json({ok:false},415)
 if(Number(req.headers.get('Content-Length')||0)>2048)return json({ok:false},413)
 let obj
 try{const raw=await req.text();if(raw.length>2048)return json({ok:false},413);obj=JSON.parse(raw)}catch{return json({ok:false},400)}
 const name=typeof obj?.nickname==='string'?obj.nickname.normalize('NFC').trim():''
 if(!/^[\p{L}\p{M}\p{N} .'’_-]{2,24}$/u.test(name)||typeof obj?.password!=='string'||obj.password.length>256)return json({ok:false},400)
 const now=Date.now(),db=e.DB
 const ip=req.headers.get('CF-Connecting-IP')||'unavailable'
 const client=hex(await crypto.subtle.digest('SHA-256',encoder.encode(e.SERVER_KEY+':ip:'+ip)))
 const local=await reserve(db,client,5,now)
 if(local.delay)return blocked(local)
 const global=await reserve(db,'shared',40,now)
 if(global.delay){await refund(db,local).run();return blocked(global)}
 if(!await secretOK(e,obj.password)){
   if(Math.random()<.05)await db.batch([db.prepare('DELETE FROM gates WHERE started<=?').bind(now-windowMs),db.prepare('DELETE FROM visits WHERE expires<=?').bind(now)])
   if(local.used===5||global.used===40)return blocked({delay:Math.max(1,Math.ceil(((local.used===5?local:global).started+windowMs-now)/1000))})
   return json({ok:false},401)
 }
 const token=rand(),id=await dbSession(e,token),prev=readCookie(req)
 const operations=[refund(db,local),refund(db,global),
 db.prepare('DELETE FROM visits WHERE expires<=? OR id=?').bind(now,prev?await dbSession(e,prev):''),
 db.prepare('INSERT INTO visits(id,nickname,expires) VALUES (?,?,?)').bind(id,name,now+lifetime*1000)]
 await db.batch(operations)
 return json({ok:true},200,{'Set-Cookie':makeCookie(token,lifetime)})
}
async function privateObject(path,e,range='',method='GET'){
 if(!mediaPaths.has(path))return null
 const headers={'OAI-Sites-Authorization':'Bearer '+e.MEDIA_ACCESS}
 if(range)headers.Range=range
 return fetch(mediaRoot+path,{method,headers,redirect:'manual',cache:'no-store'})
}
// The family master stays private. Serve only the same ~62 s window as the other titles.
function byteWindow(header,total){
 if(!header)return [0,total-1]
 const [lo,hi]=header.slice(6).split('-')
 const start=lo?Number(lo):Math.max(0,total-Number(hi)),end=lo&&hi?Math.min(Number(hi),total-1):total-1
 return start<=end&&start<total?[start,end]:null
}
async function sendObject(req,path,e){
 const range=req.headers.get('Range')||''
 if(range&&!/^bytes=(?:\d{1,10}-\d{0,10}|-\d{1,10})$/.test(range))return response(null,416)
 const family=path==='/piste-17.mp3'
 const extra=family?660836:0
 const span=2149189-660836
 const window=family?byteWindow(range,span):null
 if(family&&!window)return response(null,416,{'Content-Range':'bytes */'+span})
 const query=family?'bytes='+(window[0]+extra)+'-'+(window[1]+extra):range
 const result=await privateObject(path,e,query,'GET')
 if(!result)return response(null,404)
 if(result.status===416)return response(null,416,{'Content-Range':family?'bytes */'+span:result.headers.get('content-range')||'bytes */0'})
 const mime=path.endsWith('.mp3')?'audio/mpeg':'image/jpeg'
 const type=result.headers.get('content-type')||''
 if(![200,206].includes(result.status)||!(type.startsWith(mime)||type.startsWith('application/octet-stream')||(mime==='audio/mpeg'&&type.startsWith('audio/mp3'))))return response(null,502)
 const out={'Content-Type':mime,'Accept-Ranges':'bytes'}
 if(family||range&&result.status===200){
  const buf=await result.arrayBuffer()
  const total=family?span:buf.byteLength
  const w=byteWindow(range,total)
  if(!w)return response(null,416,{'Content-Range':'bytes */'+total})
  const [start,end]=w
  const offset=result.status===206?0:extra+start
  if(result.status===206&&!(result.headers.get('Content-Range')||'').startsWith('bytes '+(start+extra)+'-'))return response(null,502)
  if(offset+(end-start+1)>buf.byteLength)return response(null,502)
  out['Content-Length']=String(end-start+1)
  if(range)out['Content-Range']='bytes '+start+'-'+end+'/'+total
  return response(req.method==='HEAD'?null:buf.slice(offset,offset+end-start+1),range?206:200,out)
 }
 for(const key of ['content-length','content-range'])if(result.headers.has(key))out[key]=result.headers.get(key)
 return response(req.method==='HEAD'?null:result.body,result.status,out)
}
async function handle(req,e){
 const u=new URL(req.url),path=u.pathname
 const isWrite=req.method==='POST'
 if(isWrite){
   const origin=req.headers.get('Origin')
   if((origin&&origin!==publicRoot&&origin!==u.origin)||(!origin&&req.headers.get('Sec-Fetch-Site')!=='same-origin'))return response(null,403)
 }else if(!['GET','HEAD'].includes(req.method))return response(null,405)
 if(!e.DB||!e.MEDIA_ACCESS||!e.SERVER_KEY||!e.PASS_DIGEST||!e.PASS_SALT)return response('Configuration en cours',503)
 if(path==='/api/login'&&isWrite)return authenticate(req,e)
 if(path==='/api/logout'&&isWrite){
  const token=readCookie(req)
  if(token)await e.DB.prepare('DELETE FROM visits WHERE id=?').bind(await dbSession(e,token)).run()
  return json({ok:true},200,{'Set-Cookie':makeCookie('',0)})
 }
 if(isWrite)return response(null,404)
 if(path==='/favicon.ico')return response(null,204)
 if(!['/','/jeu','/api/session'].includes(path)&&!mediaPaths.has(path))return response(null,404)
 const viewer=await session(req,e)
 if(path==='/')return viewer?redirect('/jeu'):html(loginPage)
 if(!viewer)return path==='/jeu'?redirect('/'):response(null,401)
 if(path==='/api/session')return json({ok:true})
 if(path==='/jeu')return html(gamePage.replace('__ENCORE_PROFILE_JSON__',()=>JSON.stringify(viewer.nickname).replace(/</g,'\\u003c')))
 return sendObject(req,path,e)
}
export default {async fetch(req,e){
 try{return await handle(req,e)}
 catch{return json({ok:false},503)}
}}
