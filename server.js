'use strict';
// نادي الخطابة والتواصل: سيرفر بلا أي مكتبة خارجية (Node 18+)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,DIR=process.env.DATA_DIR||__dirname,F=path.join(DIR,'data.json');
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
const ADMIN=process.env.ADMIN_ID||'YMD8SS0';
const AL='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const rid=()=>{let s='';for(const b of crypto.randomBytes(8))s+=AL[b%AL.length];return s.slice(0,4)+'-'+s.slice(4)};
const norm=s=>String(s||'').toUpperCase().replace(/[\s-]/g,'');
let db;const save=()=>fs.writeFileSync(F,JSON.stringify(db));
function seed(){
 db={houses:SEED.map(h=>({...h,founded:'21 نوفمبر 2026'})),users:[],sessions:[],chats:{},tokens:{}};
 const add=(name,house,role,id)=>db.users.push({id:id||rid(),name,house,role});
 add('المشرف','','admin',ADMIN);
 SEED.forEach(h=>{add(h.pres,h.k,'pres');add(h.vice,h.k,'vice');h.m.forEach(n=>add(n,h.k,'member'));db.chats[h.k]=[]});
 save();
 fs.writeFileSync(path.join(DIR,'ids.txt'),db.users.map(u=>[u.name,(SEED.find(h=>h.k===u.house)||{n:'المشرف'}).n,u.id].join('\t')).join('\n'));
 console.log('تم إنشاء الـ IDs فملف ids.txt');}
try{db=JSON.parse(fs.readFileSync(F,'utf8'))}catch{seed()}
// ID المشرف كيتطبق فكل تشغيل، حتى لو كانت البيانات مصاوبة من قبل
{const a=db.users.find(u=>u.role==='admin');if(a&&a.id!==ADMIN){a.id=ADMIN;db.tokens={};save()}}
db.schedule=db.schedule||{changes:[]};
Object.values(db.chats).forEach(a=>a.forEach(m=>{if(!m.id)m.id=crypto.randomBytes(6).toString('hex')}));
db.users.forEach(u=>{if(!u.uid)u.uid=crypto.randomBytes(5).toString('hex')});db.friends=db.friends||[];db.dms=db.dms||{};save();
const REACTS=['😂','❤️','👍','😥','😡'];
const OFFICIAL={day:6,time:'16:00'};// الحصة الرسمية: كل سبت 4 مساءً


function stand(k){let e=0,r=0,d=0,n=0;
 for(const s of db.sessions){const x=s.scores[k];if(!x)continue;n++;let ded=0,b=0;
  for(const c in x){const g=GRP[c],v=x[c]*PTS[c];if(g==='D')ded+=v;else if(g==='B')b+=v;else if(g==='C')r+=v}
  const a=Math.max(0,10-ded);d+=a;e+=a+b}
 const disc=n?d/n:10,counted=Math.round(r*disc/10);
 return{n,esprit:e,reussite:r,disc:+disc.toFixed(1),counted,total:e+counted}}

const clients=new Set(),hits={};
const pushTo=(uids,type)=>{for(const c of clients)if(uids.includes(c.u.uid))c.res.write('data: '+type+'\n\n')};
const push=(house,type)=>{for(const c of clients)if(!house||c.u.role==='admin'||c.u.house===house)c.res.write('data: '+type+'\n\n')};
setInterval(()=>clients.forEach(c=>c.res.write(':\n\n')),25000);
const send=(res,code,o)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(o))};
const body=req=>new Promise(r=>{let s='';req.on('data',c=>{s+=c;if(s.length>10000)req.destroy()});req.on('end',()=>{try{r(JSON.parse(s||'{}'))}catch{r({})}})});
const auth=req=>{const t=(req.headers.cookie||'').match(/(?:^|; )t=([a-f0-9]+)/),id=t&&db.tokens[t[1]];return id?db.users.find(u=>u.id===id):null};
const me=u=>{const adm=u.role==='admin',hs=adm?db.houses:db.houses.filter(h=>h.k===u.house);
 const ss=adm?db.sessions:db.sessions.map(s=>({...s,scores:{[u.house]:s.scores[u.house]}}));
 return{user:{name:u.name,role:u.role,house:u.house,bio:u.bio||'',avatar:u.avatar||'',uid:u.uid},adminAvatar:(db.users.find(x=>x.role==='admin')||{}).avatar||'',official:OFFICIAL,changes:db.schedule.changes,friends:adm?[]:db.friends.filter(f=>f.from===u.uid||f.to===u.uid).map(f=>({id:f.id,other:f.from===u.uid?f.to:f.from,status:f.status,dir:f.from===u.uid?'out':'in'})),people:db.users.filter(x=>x.role!=='admin'&&(adm||x.house===u.house)).map(x=>({name:x.name,house:x.house,role:x.role,bio:x.bio||'',avatar:x.avatar||'',uid:x.uid})),rules:RULES,houses:hs.map(h=>({...h,st:stand(h.k)})),sessions:ss.slice(-30).reverse(),ids:adm?db.users.map(({name,house,id})=>({name,house,id})):undefined}};
const raw=(req,max)=>new Promise((ok,no)=>{const a=[];let n=0;req.on('data',c=>{n+=c.length;if(n>max){no(new Error('big'));req.destroy()}else a.push(c)});req.on('end',()=>ok(Buffer.concat(a)))});
const AVD=path.join(DIR,'avatars');
const MIME={'.html':'text/html; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.js':'text/javascript; charset=utf-8','.webmanifest':'application/manifest+json'};

http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://x'),p=url.pathname,post=req.method==='POST';
 const am=p.match(/^\/a\/([a-f0-9]{16})\.jpg$/);
 if(am){if(!auth(req)){res.writeHead(401);return res.end()}const fp=path.join(AVD,am[1]+'.jpg');if(!fs.existsSync(fp)){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, max-age=31536000, immutable'});return res.end(fs.readFileSync(fp))}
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
 if(p==='/api/avatar'&&post){let b;try{b=await raw(req,150000)}catch{return send(res,413,{error:'الصورة كبيرة بزاف'})}
  if(b.length<100||b[0]!==0xFF||b[1]!==0xD8||b[2]!==0xFF)return send(res,400,{error:'صورة غير صالحة'});
  fs.mkdirSync(AVD,{recursive:true});const id=crypto.randomBytes(8).toString('hex');fs.writeFileSync(path.join(AVD,id+'.jpg'),b);
  if(u.avatar)fs.rmSync(path.join(AVD,u.avatar+'.jpg'),{force:true});u.avatar=id;save();push('','score');return send(res,200,{ok:1})}
 if(p==='/api/avatar/del'&&post){if(u.avatar)fs.rmSync(path.join(AVD,u.avatar+'.jpg'),{force:true});u.avatar='';save();push('','score');return send(res,200,{ok:1})}
 if(p.startsWith('/api/friend')||p==='/api/dm'){
  if(adm)return send(res,403,{error:'غير متاح للمشرف'});
  const b=post?await body(req):{},rel=o=>db.friends.find(f=>(f.from===u.uid&&f.to===o)||(f.from===o&&f.to===u.uid));
  if(p==='/api/friend'&&post){const t=db.users.find(v=>v.uid===b.to&&v.role!=='admin');if(!t||t.uid===u.uid||t.house!==u.house)return send(res,400,{error:'ما نقدروش نصيفطو الطلب'});
   const r=rel(t.uid);if(r){if(r.status==='pending'&&r.to===u.uid)r.status='accepted';else return send(res,400,{error:'الطلب موجود من قبل'})}
   else db.friends.push({id:crypto.randomBytes(5).toString('hex'),from:u.uid,to:t.uid,status:'pending',at:Date.now()});
   save();pushTo([u.uid,t.uid],'friends');return send(res,200,{ok:1})}
  if(p==='/api/friend/answer'&&post){const r=db.friends.find(f=>f.id===b.id&&f.to===u.uid&&f.status==='pending');if(!r)return send(res,400,{error:'طلب غير موجود'});
   if(b.accept)r.status='accepted';else db.friends=db.friends.filter(f=>f!==r);save();pushTo([r.from,r.to],'friends');return send(res,200,{ok:1})}
  if(p==='/api/friend/del'&&post){const r=rel(b.uid);if(!r)return send(res,400,{error:'ما كايناش صداقة'});db.friends=db.friends.filter(f=>f!==r);save();pushTo([r.from,r.to],'friends');return send(res,200,{ok:1})}
  if(p==='/api/dm'){const o=post?b.with:url.searchParams.get('with'),r=rel(o);if(!r||r.status!=='accepted')return send(res,403,{error:'خاصكم تكونو أصدقاء'});
   const k=[u.uid,o].sort().join('_'),a=db.dms[k]=db.dms[k]||[];if(!post)return send(res,200,a.slice(-100));
   const text=String(b.text||'').trim().slice(0,500);if(!text)return send(res,400,{error:'رسالة فارغة'});
   a.push({id:crypto.randomBytes(6).toString('hex'),from:u.uid,text,at:Date.now()});if(a.length>300)a.shift();save();pushTo([u.uid,o],'dm');return send(res,200,{ok:1})}
 }
 if(!adm)return send(res,403,{error:'للمشرف فقط'});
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
}catch(err){console.error(err);try{send(res,500,{error:'خطأ فالسيرفر'})}catch{}}}).listen(PORT,()=>console.log('http://localhost:'+PORT));
