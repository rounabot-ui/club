'use strict';
// نادي الخطابة والتواصل: سيرفر بلا أي مكتبة خارجية (Node 18+)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,ROOT=__dirname;
// كل البيانات (data.json + الصور + النسخ الاحتياطية) كتتخزن فمجلد data. فالاستضافة حطّ DATA_DIR على مكان دائم إلا كان عندها
const DIR=process.env.DATA_DIR?path.resolve(process.env.DATA_DIR):path.join(ROOT,'data'),F=path.join(DIR,'data.json'),AVD=path.join(DIR,'avatars'),BKD=path.join(DIR,'backups');
fs.mkdirSync(AVD,{recursive:true});fs.mkdirSync(BKD,{recursive:true});
// ترحيل من النسخة القديمة (data.json و avatars جنب server.js)
if(!fs.existsSync(F)&&fs.existsSync(path.join(ROOT,'data.json'))){fs.copyFileSync(path.join(ROOT,'data.json'),F);const o=path.join(ROOT,'avatars');if(fs.existsSync(o))for(const f of fs.readdirSync(o))fs.copyFileSync(path.join(o,f),path.join(AVD,f))}
const RULES={
 D:[['phone','الهاتف دون إذن',2],['noise','الشوشرة',1],['interrupt','مقاطعة المتحدث',1],['late','التأخر دون عذر',1],['leave','الخروج دون إذن',1],['mock','السخرية أو التعليق الجارح',2],['mess','إهمال المكان والمتلكات',2]],
 B:[['full','حضور البيت كاملاً في الوقت',10],['help','مساعدة بيت آخر وتشجيعه',10]],
 C:[['first','عضو يتكلم أمامنا لأول مرة',10],['prop','اقتراح تم اعتماده',10],['win','الفوز في نشاط أو مناظرة',15],['grade','عضو ينال رتبة جديدة',20],['mentor','عضو ينال رتبة المرشد',40]]};
const PTS={},GRP={};for(const g in RULES)RULES[g].forEach(r=>{PTS[r[0]]=r[2];GRP[r[0]]=g});
const SEED=[
 {k:'tiyoura',n:'التيورا',code:'TXT',bg:'#1b4a8f',fg:'#f6f1e7',ac:'#e4b64a',tab:'#3b82f6',pres:'أحمد',vice:'آية',m:['إلياس','محمد','بشرى','عبد الرحمان','صفاء','خديجة']},
 {k:'amal',n:'الأمل',code:'TEU',bg:'#e6b128',fg:'#14172b',ac:'#14172b',tab:'#f2c230',pres:'نور الهدى',vice:'ياسين',m:['ريم','محمد','إلهام','عثمان','مريم','فدوى']},
 {k:'nakhwa',n:'النخوة',code:'DZK',bg:'#f6f2ea',fg:'#1e1f26',ac:'#a98228',tab:'#f6f2ea',pres:'محمد أمين',vice:'سلمى',m:['آلاء','هدى','وسيلة','حفصة','بدر']},
 {k:'hija',n:'أولو الحجى',code:'SAGE',bg:'#5a3720',fg:'#f6ebdc',ac:'#e4b64a',tab:'#c98a4b',pres:'صابرينا ستار',vice:'أنس خاي',m:['خلود','سهام','وهيبة','فتيحة','سعيد']}];
const norm=s=>String(s||'').toUpperCase().replace(/[\s-]/g,'');
// ===== الـ IDs: المصدر الوحيد هو ملف ids.json (كيتحط مع الكود، ماشي مع البيانات) =====
// المفتاح: admin ولا house/اسم العضو. الـ IDs الثابتة ديما كتغلب.
const IDF=path.join(ROOT,'ids.json'),AL='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const FIXED={'admin':'729JYZLD','tiyoura/أحمد':'YMD8SS0','tiyoura/آية':'AYA6488A'};
let IDS={};try{IDS=JSON.parse(fs.readFileSync(IDF,'utf8'))}catch{}
Object.assign(IDS,FIXED);
const keyOf=u=>u.role==='admin'?'admin':u.house+'/'+u.name;
function idFor(u){const k=keyOf(u);if(!IDS[k]){const used=new Set(Object.values(IDS).map(norm));let x;do{x='';for(const b of crypto.randomBytes(8))x+=AL[b%AL.length]}while(used.has(x));IDS[k]=x}return IDS[k]}
function writeIds(){try{fs.writeFileSync(IDF,JSON.stringify(IDS,null,1));fs.writeFileSync(path.join(ROOT,'ids.txt'),db.users.map(u=>[u.name,(SEED.find(h=>h.k===u.house)||{n:'المشرف'}).n,u.id].join('\t')).join('\n'))}catch(e){console.error('ids',e.message)}}
// ===== الحفظ: كتابة ذرية + نسخة .bak + نسخ احتياطية كل ساعة =====
// ===== تخزين خارجي (Upstash Redis عبر REST، بلا مكتبات). كيتفعّل غير إلا كانو المتغيرين فالـ env =====
const RU=(process.env.UPSTASH_REDIS_REST_URL||'').replace(/\/$/,''),RT=process.env.UPSTASH_REDIS_REST_TOKEN||'',REMOTE=!!(RU&&RT);
async function rcall(cmd,pipe){const r=await fetch(RU+(pipe?'/pipeline':''),{method:'POST',headers:{Authorization:'Bearer '+RT,'Content-Type':'application/json'},body:JSON.stringify(cmd),signal:AbortSignal.timeout(20000)});const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j}
let dirty=false,timer=null,synced=!REMOTE,cur=Promise.resolve();
const schedulePush=()=>{if(!REMOTE||!synced)return;dirty=true;if(!timer)timer=setTimeout(flush,1500)};
function flush(){return cur=cur.then(async()=>{timer=null;if(!dirty)return;dirty=false;try{await rcall(['SET','club:db',JSON.stringify(db)])}catch(e){dirty=true;console.error('Upstash push:',e.message);if(!timer)timer=setTimeout(flush,10000)}})}
const ravSet=async(id,buf)=>{if(REMOTE)try{await rcall(['HSET','club:avatars',id,buf.toString('base64')])}catch(e){console.error('Upstash avatar:',e.message)}};
const ravDel=async id=>{if(REMOTE&&id)try{await rcall(['HDEL','club:avatars',id])}catch(e){console.error('Upstash avatar:',e.message)}};
const rkey=n=>n.endsWith('.jpg')?['club:avatars',n.slice(0,-4)]:['club:files',n];
const rput=async(n,buf)=>{if(REMOTE)try{const[h,k]=rkey(n);await rcall(['HSET',h,k,buf.toString('base64')])}catch(e){console.error('Upstash file:',e.message)}};
const rdel=async n=>{if(REMOTE)try{const[h,k]=rkey(n);await rcall(['HDEL',h,k])}catch(e){console.error('Upstash file:',e.message)}};
const dropFile=f=>{try{fs.rmSync(path.join(AVD,f.id+'.'+f.ext),{force:true})}catch{}rdel(f.id+'.'+f.ext)};
function sweepUp(){const t=Date.now()-6*36e5;let n=0;for(const id in db.nup)if(db.nup[id].at<t){dropFile({id,ext:db.nup[id].ext});delete db.nup[id];n++}return n}
async function ravPushAll(){const cmds=fs.readdirSync(AVD).filter(f=>/^[a-f0-9]{16}\.(jpg|pdf|docx?)$/.test(f)).map(f=>{const b=fs.readFileSync(path.join(AVD,f)).toString('base64');return f.endsWith('.jpg')?['HSET','club:avatars',f.slice(0,-4),b]:['HSET','club:files',f,b]});for(let i=0;i<cmds.length;i+=4)await rcall(cmds.slice(i,i+4),true)}
let db,lastBk=0;
const save=()=>{const t=F+'.tmp';fs.writeFileSync(t,JSON.stringify(db));try{if(fs.existsSync(F))fs.copyFileSync(F,F+'.bak')}catch{}fs.renameSync(t,F);backup();schedulePush()};
function backup(force){const n=Date.now();if(!force&&n-lastBk<36e5)return;lastBk=n;try{const d=new Date(n).toISOString().slice(0,13).replace(/\D/g,'');fs.copyFileSync(F,path.join(BKD,'data-'+d+'.json'));const a=fs.readdirSync(BKD).filter(x=>x.startsWith('data-')).sort();while(a.length>24)fs.rmSync(path.join(BKD,a.shift()),{force:true})}catch(e){console.error('backup',e.message)}}
function load(){const bk=fs.readdirSync(BKD).filter(x=>x.startsWith('data-')).sort().reverse().map(x=>path.join(BKD,x));for(const f of [F,F+'.bak',...bk]){if(!fs.existsSync(f))continue;try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{console.error('ملف تالف:',f);try{fs.copyFileSync(f,f+'.corrupt-'+Date.now())}catch{}}}return null}
function seed(){
 db={houses:SEED.map(h=>({...h,founded:'21 نوفمبر 2026'})),users:[],sessions:[],chats:{},tokens:{}};
 const add=(name,house,role)=>db.users.push({id:idFor({name,house,role}),name,house,role});
 add('المشرف','','admin');
 SEED.forEach(h=>{add(h.pres,h.k,'pres');add(h.vice,h.k,'vice');h.m.forEach(n=>add(n,h.k,'member'));db.chats[h.k]=[]});
 save();console.log('تم إنشاء قاعدة بيانات جديدة');}
function normalize(){
 db.tokens=db.tokens||{};db.notes=db.notes||[];db.nup=db.nup||{};db.schedule=db.schedule||{changes:[]};db.friends=db.friends||[];db.dms=db.dms||{};
 Object.values(db.chats).concat(Object.values(db.dms)).forEach(a=>a.forEach(m=>{if(!m.id)m.id=crypto.randomBytes(6).toString('hex')}));
 db.users.forEach(u=>{if(!u.uid)u.uid=crypto.randomBytes(5).toString('hex')});
 // مزامنة الـ IDs مع ids.json (ثابتة مور كل ريستارت)
 const old=new Set();for(const u of db.users){const id=u.custom||idFor(u);if(u.id!==id){old.add(u.id);u.id=id}}
 for(const t in db.tokens)if(old.has(db.tokens[t]))delete db.tokens[t];
 save();writeIds()}
async function init(){
 let fromRemote=false;
 if(REMOTE){let ok=false;
  for(let i=0;i<4&&!ok;i++){try{
   const g=await rcall(['GET','club:db']);
   if(g.result){db=JSON.parse(g.result);const h=(await rcall(['HGETALL','club:avatars'])).result||[];
    for(let j=0;j<h.length;j+=2)if(/^[a-f0-9]{16}$/.test(h[j]))fs.writeFileSync(path.join(AVD,h[j]+'.jpg'),Buffer.from(h[j+1],'base64'));
    const h2=(await rcall(['HGETALL','club:files'])).result||[];for(let j=0;j<h2.length;j+=2)if(/^[a-f0-9]{16}\.(pdf|docx?)$/.test(h2[j]))fs.writeFileSync(path.join(AVD,h2[j]),Buffer.from(h2[j+1],'base64'));fromRemote=true;console.log('البيانات تحمّلات من Upstash')}
   ok=true}catch(e){console.error('Upstash:',e.message);await new Promise(r=>setTimeout(r,3000))}}
  // إلا ما قدرناش نوصلو للتخزين الخارجي، ما نبداو بحتى حاجة (باش ما نمسحوش البيانات الحقيقية)
  if(!ok){console.error('ما قدرناش نوصلو لـ Upstash، السيرفر كيتوقف باش يعاود يحاول');process.exit(1)}}
 if(!db){db=load();if(!db)seed()}
 normalize();sweepUp();
 if(REMOTE){synced=true;try{if(!fromRemote)await ravPushAll();dirty=true;await flush()}catch(e){console.error('Upstash:',e.message)}}
 console.log('البيانات فـ',DIR,REMOTE?'(+ Upstash)':'');}
const REACTS=['😂','❤️','👍','😥','😡'];
const OFFICIAL={day:6,time:'16:00'};// الحصة الرسمية: كل سبت 4 مساءً


function stand(k){let e=0,r=0,d=0,n=0;
 for(const s of db.sessions){const x=s.scores[k];if(!x)continue;n++;let ded=0,b=0;
  for(const c in x){const g=GRP[c],v=x[c]*PTS[c];if(g==='D')ded+=v;else if(g==='B')b+=v;else if(g==='C')r+=v}
  const a=Math.max(0,10-ded);d+=a;e+=a+b}
 const ad=(db.houses.find(h=>h.k===k)||{}).adj||0,disc=n?d/n:10,counted=Math.round(r*disc/10);
 return{n,esprit:e,reussite:r,disc:+disc.toFixed(1),counted,adj:ad,total:e+counted+ad}}

const clients=new Set(),hits={};
const pushTo=(uids,type)=>{for(const c of clients)if(uids.includes(c.u.uid))c.res.write('data: '+type+'\n\n')};
const push=(house,type)=>{for(const c of clients)if(!house||c.u.role==='admin'||c.u.house===house)c.res.write('data: '+type+'\n\n')};
setInterval(()=>clients.forEach(c=>c.res.write(':\n\n')),25000);
setInterval(()=>{if(db&&sweepUp())save()},36e5);
const send=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let s='';req.on('data',c=>{s+=c;if(s.length>10000)req.destroy()});req.on('end',()=>{try{r(JSON.parse(s||'{}'))}catch{r({})}})});
const auth=req=>{const t=(req.headers.cookie||'').match(/(?:^|; )t=([a-f0-9]+)/),id=t&&db.tokens[t[1]];return id?db.users.find(u=>u.id===id):null};
const me=u=>{const adm=u.role==='admin',hs=adm?db.houses:db.houses.filter(h=>h.k===u.house);
 const ss=adm?db.sessions:db.sessions.map(s=>({...s,scores:{[u.house]:s.scores[u.house]}}));
 return{user:{name:u.name,role:u.role,house:u.house,bio:u.bio||'',avatar:u.avatar||'',uid:u.uid,theme:u.theme||'',site:u.site||''},nunread:adm?0:db.notes.filter(n=>n.house===u.house&&n.uid!==u.uid&&n.at>(u.nseen||0)).length,nseen:u.nseen||0,nkeys:adm?[]:db.notes.filter(n=>n.house===u.house).map(n=>n.key),adminAvatar:(db.users.find(x=>x.role==='admin')||{}).avatar||'',official:OFFICIAL,changes:db.schedule.changes,friends:adm?[]:db.friends.filter(f=>f.from===u.uid||f.to===u.uid).map(f=>({id:f.id,other:f.from===u.uid?f.to:f.from,status:f.status,dir:f.from===u.uid?'out':'in'})),people:db.users.filter(x=>x.role!=='admin'&&(adm||x.house===u.house)).map(x=>({name:x.name,house:x.house,role:x.role,bio:x.bio||'',avatar:x.avatar||'',uid:x.uid})),rules:RULES,houses:hs.map(h=>({...h,st:stand(h.k)})),sessions:ss.slice(-30).reverse(),ids:adm?db.users.map(({name,house,id})=>({name,house,id})):undefined}};
const raw=(req,max)=>new Promise((ok,no)=>{const a=[];let n=0;req.on('data',c=>{n+=c.length;if(n>max){no(new Error('big'));req.destroy()}else a.push(c)});req.on('end',()=>ok(Buffer.concat(a)))});
const FMIME={jpg:'image/jpeg',pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'},NIMG=3,NDOC=2,IMG_MAX=400000,DOC_MAX=700000;
const MIME={'.html':'text/html; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json'};

const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://x'),p=url.pathname,post=req.method==='POST';
 const am=p.match(/^\/a\/([a-f0-9]{16})\.jpg$/);
 if(am){if(!auth(req)){res.writeHead(401);return res.end()}const fp=path.join(AVD,am[1]+'.jpg');if(!fs.existsSync(fp)){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=31536000, immutable'});return res.end(fs.readFileSync(fp))}
 const fm=p.match(/^\/f\/([a-f0-9]{16})\.(jpg|pdf|docx?)$/);
 if(fm){const fu=auth(req);if(!fu){res.writeHead(401);return res.end()}
  const nn=db.notes.find(n=>(n.files||[]).some(f=>f.id===fm[1]&&f.ext===fm[2])&&(fu.role==='admin'||n.house===fu.house)),fp=path.join(AVD,fm[1]+'.'+fm[2]);
  if(!nn||!fs.existsSync(fp)){res.writeHead(404);return res.end()}
  const fl=nn.files.find(f=>f.id===fm[1]),hd={'Content-Type':FMIME[fm[2]],'Cache-Control':'private, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'};
  if(fm[2]!=='jpg')hd['Content-Disposition']=(fm[2]==='pdf'?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(fl.name||('file.'+fm[2]));
  res.writeHead(200,hd);return res.end(fs.readFileSync(fp))}
 if(!p.startsWith('/api/')){const f=p==='/'?'index.html':p.slice(1),fp=path.join(__dirname,'public',f);
  if(/^[\w.-]+$/.test(f)&&fs.existsSync(fp)){res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':'no-cache'});return res.end(fs.readFileSync(fp))}
  res.writeHead(404);return res.end()}
 if(p==='/api/login'&&post){
  const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',')[0].trim();
  const h=hits[ip]=(hits[ip]||[]).filter(t=>Date.now()-t<6e5);
  if(h.length>=8)return send(res,429,{error:'محاولات كثيرة، عاود من بعد شوية'});
  const b=await body(req),u=db.users.find(x=>norm(x.id)===norm(b.id));
  if(!u){h.push(Date.now());return send(res,401,{error:'ID غير صحيح'})}
  const t=crypto.randomBytes(24).toString('hex');db.tokens[t]=u.id;save();
  res.setHeader('Set-Cookie','t='+t+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000'+(req.headers['x-forwarded-proto']==='https'?'; Secure':''));
  return send(res,200,{ok:1})}
 const u=auth(req);if(!u)return send(res,401,{error:'خاصك تدخل'});
 const adm=u.role==='admin';
 if(p==='/api/logout'&&post){const t=(req.headers.cookie||'').match(/t=([a-f0-9]+)/);if(t)delete db.tokens[t[1]];save();return send(res,200,{ok:1})}
 if(p==='/api/me')return send(res,200,me(u));
 if(p==='/api/stream'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','X-Accel-Buffering':'no'});res.write('retry: 3000\n\n');const c={res,u};clients.add(c);req.on('close',()=>clients.delete(c));return}
 if(p==='/api/chat'){
  const b=post?await body(req):{},k=adm?(post?b.house:url.searchParams.get('house')):u.house;
  if(!db.chats[k])return send(res,404,{error:'بيت غير موجود'});
  if(!post)return send(res,200,db.chats[k].slice(-100));
  const text=String(b.text||'').trim().slice(0,500);if(!text)return send(res,400,{error:'رسالة فارغة'});
  const a=db.chats[k];const rm=b.reply&&a.find(x=>x.id===b.reply);a.push({id:crypto.randomBytes(6).toString('hex'),name:u.name,role:u.role,text,at:Date.now(),re:rm?{id:rm.id,name:rm.name,text:rm.text.slice(0,80)}:undefined});if(a.length>300)a.shift();save();push(k,'chat');return send(res,200,{ok:1})}
 if(p==='/api/react'&&post){const b=await body(req),k=adm?b.house:u.house,a=db.chats[k],m=a&&a.find(x=>x.id===b.mid);
  if(!m||!REACTS.includes(b.emoji))return send(res,400,{error:'طلب غير صالح'});
  m.react=m.react||{};const had=(m.react[b.emoji]||[]).includes(u.name);
  for(const e in m.react){m.react[e]=m.react[e].filter(n=>n!==u.name);if(!m.react[e].length)delete m.react[e]}
  if(!had)(m.react[b.emoji]=m.react[b.emoji]||[]).push(u.name);
  save();push(k,'chat');return send(res,200,{ok:1})}
 if(p==='/api/profile'&&post){const b=await body(req);u.bio=String(b.bio||'').trim().slice(0,140);save();push(u.house,'score');return send(res,200,{ok:1})}
 if(p==='/api/theme'&&post){const b=await body(req),k=String(b.theme||'');if(!/^[a-z]{1,12}$/.test(k))return send(res,400,{error:'ثيم غير صالح'});u.theme=k;save();return send(res,200,{ok:1})}
 if(p==='/api/site'&&post){const b=await body(req);if(!/^[a-z]{1,12}$/.test(b.site||''))return send(res,400,{error:'ثيم غير صالح'});u.site=b.site;save();return send(res,200,{ok:1})}
 if(p==='/api/myid'&&post){const b=await body(req),n=norm(b.next),k='id:'+u.uid,t=hits[k]=(hits[k]||[]).filter(x=>Date.now()-x<6e5);
  if(t.length>=5)return send(res,429,{error:'محاولات كثيرة، عاود من بعد شوية'});t.push(Date.now());
  if(norm(b.current)!==norm(u.id))return send(res,400,{error:'ID الحالي غلط'});
  if(!/^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{8,16}$/.test(n))return send(res,400,{error:'ID خاصو 8 حتى 16 حرف ورقم'});
  if(db.users.some(x=>x!==u&&norm(x.id)===n))return send(res,400,{error:'اختار ID آخر'});
  for(const c in db.tokens)if(db.tokens[c]===u.id)db.tokens[c]=n;u.id=u.custom=IDS[keyOf(u)]=n;save();writeIds();return send(res,200,{ok:1})}
 // ===== الإشعارات: ملخصات الحصص (الرئيس/النائب كيكتبو، الأعضاء كيتشعرو) =====
 const leader=!adm&&(u.role==='pres'||u.role==='vice');
 if(p==='/api/notes'&&!post){const q=url.searchParams.get('house'),all=adm&&q==='all',h=adm?q:u.house;if(!all&&!db.houses.some(x=>x.k===h))return send(res,404,{error:'بيت غير موجود'});
  return send(res,200,{house:all?'all':h,seen:u.nseen||0,notes:db.notes.filter(n=>all||n.house===h).slice(all?-80:-50).reverse().map(n=>({id:n.id,key:n.key,house:n.house,text:n.text,by:n.by,at:n.at,edited:n.edited||0,files:n.files||[]}))})}
 if(p==='/api/nfile'&&post){if(!leader)return send(res,403,{error:'للرئيس والنائب فقط'});
  const ext=url.searchParams.get('ext'),fn=String(url.searchParams.get('fn')||'').replace(/[\\\/\r\n"]/g,'').trim().slice(0,80);
  if(!FMIME[ext])return send(res,400,{error:'نوع الملف غير مقبول'});
  if(Object.values(db.nup).filter(x=>x.uid===u.uid).length>=12)return send(res,429,{error:'ملفات بزاف معلقة، عاود من بعد شوية'});
  let b;try{b=await raw(req,ext==='jpg'?IMG_MAX:DOC_MAX)}catch{return send(res,413,{error:ext==='jpg'?'الصورة كبيرة بزاف':'الملف كبير بزاف (الحد 700KB)'})}
  const hx=b.subarray(0,4).toString('hex'),ok=ext==='jpg'?hx.startsWith('ffd8ff'):ext==='pdf'?hx==='25504446':ext==='docx'?hx==='504b0304':hx==='d0cf11e0';
  if(b.length<50||!ok)return send(res,400,{error:'ملف غير صالح'});
  const id=crypto.randomBytes(8).toString('hex');fs.writeFileSync(path.join(AVD,id+'.'+ext),b);await rput(id+'.'+ext,b);
  db.nup[id]={uid:u.uid,ext,name:fn||('file.'+ext),size:b.length,at:Date.now()};save();return send(res,200,{id,ext,name:db.nup[id].name,size:b.length})}
 if(p==='/api/notes'&&post){if(!leader)return send(res,403,{error:'للرئيس والنائب فقط'});
  const b=await body(req),key=String(b.key||''),text=String(b.text||'').trim().slice(0,1500);
  if(!/^\d{4}-\d{2}-\d{2}@(\d{2}:\d{2}|x[a-z0-9]{0,8})$/.test(key)||!(Date.parse(key.slice(0,10))<=Date.now()+2*864e5))return send(res,400,{error:'تاريخ الحصة غير صالح'});
  const old=db.notes.find(x=>x.house===u.house&&x.key===key),files=[];
  for(const id of (Array.isArray(b.files)?b.files:[]).map(String).slice(0,12)){if(files.some(f=>f.id===id))continue;
   const kept=old&&(old.files||[]).find(f=>f.id===id),up=db.nup[id];
   if(kept)files.push(kept);else if(up&&up.uid===u.uid)files.push({id,ext:up.ext,name:up.name,size:up.size});else return send(res,400,{error:'ملف غير صالح'})}
  const ni=files.filter(f=>f.ext==='jpg').length;
  if(ni>NIMG||files.length-ni>NDOC)return send(res,400,{error:'تجاوزتي عدد المرفقات المسموح'});
  if(text.length<3&&!files.length)return send(res,400,{error:'كتب شي ملخص قبل النشر'});
  if(old){(old.files||[]).filter(f=>!files.some(x=>x.id===f.id)).forEach(dropFile);old.text=text;old.edited=Date.now();old.files=files}
  else db.notes.push({id:crypto.randomBytes(6).toString('hex'),house:u.house,key,text,by:u.name,uid:u.uid,at:Date.now(),files});
  files.forEach(f=>delete db.nup[f.id]);
  if(db.notes.length>400)(db.notes.shift().files||[]).forEach(dropFile);
  save();push(u.house,'notes');return send(res,200,{ok:1})}
 if(p==='/api/notes/seen'&&post){u.nseen=Date.now();save();return send(res,200,{ok:1})}
 if(p==='/api/notes/del'&&post){const b=await body(req),n=db.notes.find(x=>x.id===b.id);if(!n||!(adm||(leader&&n.house===u.house)))return send(res,400,{error:'طلب غير صالح'});
  (n.files||[]).forEach(dropFile);db.notes=db.notes.filter(x=>x!==n);save();push(n.house,'notes');return send(res,200,{ok:1})}
 if(p==='/api/chattheme'||p==='/api/bg'){
  const q=url.searchParams,b=post&&p==='/api/chattheme'?await body(req):{},dm=(b.scope||q.get('scope'))==='dm',o=b.with||q.get('with');
  if(dm&&!db.friends.some(f=>f.status==='accepted'&&((f.from===u.uid&&f.to===o)||(f.from===o&&f.to===u.uid))))return send(res,403,{error:'خاصكم تكونو أصدقاء'});
  db.dmThemes=db.dmThemes||{};const key=dm&&[u.uid,o].sort().join('_'),old=(dm?db.dmThemes[key]:u.gtheme)||{k:dm?'dark':u.theme||'dark',img:''};
  if(!post)return send(res,200,old);const nw={...old};
  const drop=async()=>{if(old.img){fs.rmSync(path.join(AVD,old.img+'.jpg'),{force:true});await ravDel(old.img)}};
  if(p==='/api/bg'){let img;try{img=await raw(req,600000)}catch{return send(res,413,{error:'الصورة كبيرة بزاف'})}
   if(img[0]!==0xFF||img[1]!==0xD8)return send(res,400,{error:'صورة غير صالحة'});
   const id=crypto.randomBytes(8).toString('hex');fs.writeFileSync(path.join(AVD,id+'.jpg'),img);await ravSet(id,img);await drop();nw.img=id;nw.k='custom'}
  else if(b.del){await drop();nw.img='';nw.k='dark'}else if(/^[a-z]{1,12}$/.test(b.k||''))nw.k=b.k;
  if(dm){db.dmThemes[key]=nw;pushTo([u.uid,o],'theme')}else u.gtheme=nw;save();return send(res,200,nw)}
 if(p==='/api/avatar'&&post){let b;try{b=await raw(req,150000)}catch{return send(res,413,{error:'الصورة كبيرة بزاف'})}
  if(b.length<100||b[0]!==0xFF||b[1]!==0xD8||b[2]!==0xFF)return send(res,400,{error:'صورة غير صالحة'});
  fs.mkdirSync(AVD,{recursive:true});const id=crypto.randomBytes(8).toString('hex');fs.writeFileSync(path.join(AVD,id+'.jpg'),b);await ravSet(id,b);
  if(u.avatar){fs.rmSync(path.join(AVD,u.avatar+'.jpg'),{force:true});await ravDel(u.avatar)}u.avatar=id;save();push('','score');return send(res,200,{ok:1})}
 if(p==='/api/avatar/del'&&post){if(u.avatar){fs.rmSync(path.join(AVD,u.avatar+'.jpg'),{force:true});await ravDel(u.avatar)}u.avatar='';save();push('','score');return send(res,200,{ok:1})}
 if(p.startsWith('/api/friend')||p.startsWith('/api/dm')){
  if(adm)return send(res,403,{error:'غير متاح للمشرف'});
  const b=post?await body(req):{},rel=o=>db.friends.find(f=>(f.from===u.uid&&f.to===o)||(f.from===o&&f.to===u.uid));
  if(p==='/api/friend'&&post){const t=db.users.find(v=>v.uid===b.to&&v.role!=='admin');if(!t||t.uid===u.uid||t.house!==u.house)return send(res,400,{error:'ما نقدروش نصيفطو الطلب'});
   const r=rel(t.uid);if(r){if(r.status==='pending'&&r.to===u.uid)r.status='accepted';else return send(res,400,{error:'الطلب موجود من قبل'})}
   else db.friends.push({id:crypto.randomBytes(5).toString('hex'),from:u.uid,to:t.uid,status:'pending',at:Date.now()});
   save();pushTo([u.uid,t.uid],'friends');return send(res,200,{ok:1})}
  if(p==='/api/friend/answer'&&post){const r=db.friends.find(f=>f.id===b.id&&f.to===u.uid&&f.status==='pending');if(!r)return send(res,400,{error:'طلب غير موجود'});
   if(b.accept)r.status='accepted';else db.friends=db.friends.filter(f=>f!==r);save();pushTo([r.from,r.to],'friends');return send(res,200,{ok:1})}
  if(p==='/api/friend/del'&&post){const r=rel(b.uid);if(!r)return send(res,400,{error:'ما كايناش صداقة'});db.friends=db.friends.filter(f=>f!==r);save();pushTo([r.from,r.to],'friends');return send(res,200,{ok:1})}
  if(p==='/api/dm/react'&&post){const r=rel(b.with),m=r&&r.status==='accepted'&&(db.dms[[u.uid,b.with].sort().join('_')]||[]).find(x=>x.id===b.mid);
   if(!m||!REACTS.includes(b.emoji))return send(res,400,{error:'طلب غير صالح'});
   const had=((m.react||{})[b.emoji]||[]).includes(u.name);m.react=m.react||{};
   for(const e in m.react){m.react[e]=m.react[e].filter(n=>n!==u.name);if(!m.react[e].length)delete m.react[e]}
   if(!had)(m.react[b.emoji]=m.react[b.emoji]||[]).push(u.name);save();pushTo([u.uid,b.with],'dm');return send(res,200,{ok:1})}
  if(p==='/api/dm'){const o=post?b.with:url.searchParams.get('with'),r=rel(o);if(!r||r.status!=='accepted')return send(res,403,{error:'خاصكم تكونو أصدقاء'});
   const k=[u.uid,o].sort().join('_'),a=db.dms[k]=db.dms[k]||[];if(!post)return send(res,200,a.slice(-100));
   const text=String(b.text||'').trim().slice(0,500);if(!text)return send(res,400,{error:'رسالة فارغة'});
   const rm=b.reply&&a.find(x=>x.id===b.reply);a.forEach(x=>x.id=x.id||crypto.randomBytes(6).toString('hex'));a.push({id:crypto.randomBytes(6).toString('hex'),from:u.uid,re:rm?{id:rm.id,name:rm.from===u.uid?u.name:(db.users.find(v=>v.uid===rm.from)||{}).name,text:rm.text.slice(0,80)}:undefined,text,at:Date.now()});if(a.length>300)a.shift();save();pushTo([u.uid,o],'dm');return send(res,200,{ok:1})}
 }
 if(!adm)return send(res,403,{error:'للمشرف فقط'});
 if(p==='/api/points'&&post){const b=await body(req),h=db.houses.find(x=>x.k===b.house),d=Math.trunc(Number(b.delta));if(!h||!Number.isFinite(d)||!d||Math.abs(d)>1000)return send(res,400,{error:'طلب غير صالح'});
  h.adj=(h.adj||0)+d;save();push('','score');return send(res,200,{ok:1,total:stand(h.k).total})}
 if(p==='/api/backup'){const av={};for(const f of fs.readdirSync(AVD))av[f]=fs.readFileSync(path.join(AVD,f)).toString('base64');
  res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="club-backup-'+new Date().toISOString().slice(0,10)+'.json"','Cache-Control':'no-store'});return res.end(JSON.stringify({v:1,db,av}))}
 if(p==='/api/restore'&&post){let b;try{b=JSON.parse((await raw(req,80e6)).toString('utf8'))}catch{return send(res,400,{error:'ملف غير صالح'})}
  if(!b||!b.db||!Array.isArray(b.db.users)||!Array.isArray(b.db.houses)||!b.db.chats)return send(res,400,{error:'ملف غير صالح'});
  backup(true);const cur=db.tokens;db=b.db;db.tokens={...(db.tokens||{}),...cur};
  for(const[f,v]of Object.entries(b.av||{}))if(/^[a-f0-9]{16}\.(jpg|pdf|docx?)$/.test(f))fs.writeFileSync(path.join(AVD,f),Buffer.from(v,'base64'));
  normalize();if(REMOTE){try{await ravPushAll();dirty=true;await flush()}catch(e){console.error('Upstash:',e.message)}}push('','score');push('','chat');return send(res,200,{ok:1})}
 if(p==='/api/schedule'&&post){const b=await body(req),t=b.type,d=String(b.date||''),tm=String(b.time||''),D=/^\d{4}-\d{2}-\d{2}$/;
  if(!['extra','move','cancel'].includes(t)||!D.test(d)||(t!=='cancel'&&!/^\d{2}:\d{2}$/.test(tm))||(t==='move'&&!D.test(String(b.from||''))))return send(res,400,{error:'معلومات ناقصة'});
  const a=db.schedule.changes;a.push({id:Date.now().toString(36),type:t,date:d,time:t==='cancel'?'':tm,from:t==='move'?b.from:'',note:String(b.note||'').trim().slice(0,100)});
  a.sort((x,y)=>(x.date+x.time).localeCompare(y.date+y.time));if(a.length>60)a.shift();save();push('','score');return send(res,200,{ok:1})}
 if(p==='/api/schedule/del'&&post){const b=await body(req);db.schedule.changes=db.schedule.changes.filter(c=>c.id!==b.id);save();push('','score');return send(res,200,{ok:1})}
 if(p==='/api/session'&&post){const b=await body(req),s={id:Date.now().toString(36),date:new Date().toISOString().slice(0,10),theme:String(b.theme||'').trim().slice(0,60),scores:{}};
  db.houses.forEach(h=>s.scores[h.k]={});db.sessions.push(s);save();push('','score');return send(res,200,{id:s.id})}
 if(p==='/api/score'&&post){const b=await body(req),s=db.sessions.find(x=>x.id===b.sid),e=s&&s.scores[b.house];
  if(!e||!PTS[b.code])return send(res,400,{error:'طلب غير صالح'});
  e[b.code]=Math.max(0,(e[b.code]||0)+(b.delta>0?1:-1));if(!e[b.code])delete e[b.code];save();push(b.house,'score');return send(res,200,{ok:1})}
 send(res,404,{error:'؟'})
}catch(err){console.error(err);try{send(res,500,{error:'خطأ فالسيرفر'})}catch{}}});
(async()=>{await init();server.listen(PORT,()=>console.log('http://localhost:'+PORT))})();
for(const sg of['SIGTERM','SIGINT'])process.on(sg,async()=>{try{if(REMOTE&&synced){dirty=true;await Promise.race([flush(),new Promise(r=>setTimeout(r,5000))])}}catch{}process.exit(0)});
