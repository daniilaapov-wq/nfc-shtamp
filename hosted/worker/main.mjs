const ownerLinks=`<div class="owner-access" style="border:1px solid #884453;border-radius:20px;padding:14px;background:linear-gradient(115deg,#621d2c,#30141d);margin:0 0 16px">
<a href="/admin" style="display:flex;justify-content:space-between;color:#fff4ea;text-decoration:none;font-weight:750;font-size:18px;padding:3px 2px 13px">Админ-панель KASO <span>→</span></a>
<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">`+
 [['orders','Заказы'],['crm','CRM'],['analytics','Аналитика'],['loyalty','Бонусы'],['marketing','Акции'],['devices','NFC']].map(([key,title])=>'<a href="/admin#'+key+'" style="border-radius:11px;text-align:center;padding:12px 0;font:600 13px system-ui;color:#fff1ec;background:#ffffff13;text-decoration:none">'+title+'</a>').join('')+'</div></div>';
const utf=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const sha=async v=>hex(await crypto.subtle.digest('SHA-256',utf.encode(v)));
async function digest(password,salt){
 const key=await crypto.subtle.importKey('raw',utf.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:utf.encode(salt),hash:'SHA-256',iterations:100000},key,256));
}
function normalize(input){
 const raw=String(input||'').trim();
 if(!/^\+?[0-9 ()-]+$/.test(raw))return '';
 let n=raw.replace(/\D/g,'');
 if(!raw.startsWith('+')){
  if(n.length===10)n='7'+n;
  if(n.length===11 && n.startsWith('8'))n='7'+n.slice(1);
  if(!n.startsWith('7'))return '';
 }
 return (/^[1-9]\d{7,14}$/.test(n)&&(!n.startsWith('7')||n.length===11))?'+'+n:'';
}
const noStore={'cache-control':'private, no-store'};
const redirect=path=>new Response(null,{status:303,headers:{location:path,...noStore}});
const html=(text,extra={},status=200)=>new Response(text,{status,headers:{...noStore,'content-type':'text/html; charset=utf-8',...extra}});
function giftTitle(goal){
 return ['','Второй','Третий','Четвёртый','Пятый','Шестой','Седьмой','Восьмой','Девятый','Десятый'][goal]||((goal+1)+'-й')
}
function stampView(doc,user,config){
 const goal=config.giftEvery-1,credit=user.purchased+user.stampOffset
 const progress=credit%goal,gifts=Math.floor(credit/goal)-user.issued
 const slots=Array.from({length:goal},(_,i)=>i<progress?'<li class="stamp-slot is-filled"><span class="stamp-check">✓</span></li>':'<li class="stamp-slot">'+(i+1)+'</li>').join('')
 const cols=Math.ceil((goal+1)/Math.ceil((goal+1)/5))
 return doc.replace('Пятый напиток',giftTitle(goal)+' напиток')
  .replace(/<ol class="stamp-slots"[^>]*>[\s\S]*?<li class="stamp-slot stamp-gift">/,'<ol class="stamp-slots" aria-hidden="true" style="grid-template-columns:repeat('+cols+',minmax(0,1fr))">'+slots+'<li class="stamp-slot stamp-gift'+(gifts?' is-ready':'')+'">')
   .replace('data-progress="0" data-gifts="0"','data-progress="'+progress+'" data-gifts="'+gifts+'"')
  .replace(/(<div class="coffee-progress">[\s\S]*?<\/div>)/,m=>m+(gifts?'<button type="button" id="showGift">Показать бариста</button>':''))
  .replace('Оплачено 0 из 4','Оплачено '+progress+' из '+goal)
  .replace('До подарка 4 напитка',gifts?'Подарков доступно '+gifts:'До подарка · '+(goal-progress))
  .replace('После четырёх отметок бариста выдаст подарочный напиток.','Наберите '+goal+' '+(goal===1?'отметку':goal<5?'отметки':'отметок')+', чтобы получить напиток в подарок.')
  .replace('0 из 4 напитков · Подарков доступно 0',progress+' из '+goal+' · Подарков доступно '+gifts)
  .replace('id="kPoints"',config.pointsEnabled?'id="kPoints"':'id="kPoints" style="display:none"')
  .replace('KASO START',config.pointsEnabled?'KASO START':'Карта напитков')
  .replace('<body','<body data-gift-every="'+config.giftEvery+'"')
}
function pitch(page,config){
 const n=config.giftEvery-1
 return page.replace('Каждый пятый напиток','Каждый '+giftTitle(n).toLowerCase()+' напиток')
 .replace('После четырёх покупок','После '+n+' '+(n===1?'покупки':'покупок'))
}
async function handle(req,env){
 const url=new URL(req.url),path=url.pathname,now=Math.floor(Date.now()/1000);
 const file=path.startsWith('/apple-touch-icon')?'/apple-touch-icon.png':path;
 if(Object.hasOwn(assets,file)){
  const bytes=Uint8Array.from(atob(assets[file]),c=>c.charCodeAt(0));
  return new Response(req.method==='HEAD'?null:bytes,{headers:{'content-type':file.endsWith('png')?'image/png':'image/jpeg','cache-control':'public,max-age=86400','content-length':String(bytes.length)}});
 }
 if(path.startsWith('/map-lib/')&&Object.hasOwn(web,path)){
  const mime=path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':'text/plain'
  return new Response(web[path],{headers:{'content-type':mime+'; charset=utf-8','cache-control':'public, max-age=86400'}})
 }
 if(Object.hasOwn(web,path))return new Response(web[path],{headers:{'content-type':path==='/sw.js'?'application/javascript':'application/manifest+json','cache-control':'no-cache'}});
 if(path==='/offline-menu')return html(pages['/offline-menu0'],{'X-Kaso-Offline':'1','X-Kaso-Version':'16'});
 const q=(sql,...args)=>env.DB.prepare(sql).bind(...args);
 if(path==='/api/dock')return dockSignal(req,q,now);
 const sid=(req.headers.get('Cookie')||'').match(/(?:^|; *)kaso_sid=([a-f0-9]{64})(?:;|$)/)?.[1];
 const token=sid?await sha(sid):null;
 if(path==='/sms/send'||path==='/sms/verify')return smsFlow(req,url,env,q,now)
 if(path==='/forgot')return smsReady(env)?html(authPage(pitch(pages['/register0'],await policy(q)),env,true)):redirect('/login')
 if(path==='/password-recovery')return recover(req,url,env,q,token,now);
 if(path==='/admin'||path.startsWith('/admin/'))return management(req,url,path,q,env,token,now);
 if(path==='/api/gift-pass'||path==='/api/rewards'||path==='/api/quote'||path==='/api/submit'){
  const user=token&&await q('SELECT c.id,c.registered FROM sessions s JOIN customers c ON s.customer=c.id WHERE s.token=? AND s.expires>?',token,now).first();
  if(path==='/api/gift-pass')return giftPass(req,url,q,user,now)
  if(path==='/api/submit')return submitSale(req,url,q,user,now)
  if(path==='/api/quote')return quote(req,url,q,user,now)
  return rewards(req,q,user,now,url)
 }
 if(req.method==='POST'){
  const origin=req.headers.get('origin');
  if(origin && origin!==url.origin && origin!=='https://kaso-coffee-nfc.feistybowl64.chatgpt.site')return new Response('Forbidden',{status:403});
  if(path==='/logout'){
   if(token)await q('DELETE FROM sessions WHERE token=?',token).run();
   const res=redirect('/login');res.headers.set('Set-Cookie','kaso_sid=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax');return res;
  }
  if(!['/login','/register'].includes(path))return new Response('',{status:404});
  const ajax=req.headers.get('X-Kaso-Form')==='1';
  const fail=async error=>ajax?Response.json({error},{status:400,headers:noStore}):html(pitch(pages[path+'0'],await policy(q)).replace('<header class="card-header">','<p role="alert">'+error+'</p><header class="card-header">'));
  const form=await req.formData(),phone=normalize(form.get('phone')||form.get('email')),pw=form.get('password');
  if(!phone)return fail('Проверьте номер телефона и код страны.');
  if(typeof pw!=='string'||pw.length<6||pw.length>256)return fail('Пароль должен содержать от 6 до 256 символов.');
  let id;
  if(path==='/register'){
   if(smsReady(env))return fail('Подтверди номер через SMS. Обнови страницу.')
   id=crypto.randomUUID();const salt=random();
   const result=await q('INSERT OR IGNORE INTO customers (id,phone,salt,digest,registered) VALUES (?,?,?,?,?)',id,phone,salt,await digest(pw,salt),now).run();
   if(!result.meta.changes)return fail('Номер уже зарегистрирован. Нажмите «Войти».');
  }else{
   const user=await q('SELECT * FROM customers WHERE phone=?',phone).first();
   const hash=await digest(pw,user?.salt||random());
   if(!user||hash!==user.digest)return fail('Проверьте телефон и пароль.');
   id=user.id;
  }
  const cookie=random();
  await env.DB.batch([q('DELETE FROM sessions WHERE expires<?',now),q('INSERT INTO sessions VALUES (?,?,?)',await sha(cookie),id,now+1209600)]);
  const res=ajax?Response.json({ok:true},{headers:noStore}):redirect('/account');
  res.headers.set('Set-Cookie','kaso_sid='+cookie+'; Path=/; Max-Age=1209600; Secure; HttpOnly; SameSite=Lax');
  return res;
 }
 const user=token?await q('SELECT c.*,s.expires AS sessionExpires FROM customers c JOIN sessions s ON c.id=s.customer WHERE s.token=? AND s.expires>?',token,now).first():null;
 if(path==='/login'&&url.searchParams.get('next')==='/admin'){
  if(user)return redirect('/admin');
  return html(authPage(pitch(pages['/login0'],await policy(q)),env).replace('Телефон или почта','Номер телефона').replace('name="next" value="/account"','name="next" value="/admin"').replace("['/account','/nfc','/profile'","['/admin','/account','/nfc','/profile'"))
 }
 if(path==='/'||path==='/install')return redirect(user?'/account':'/register');
 if(path==='/login'||path==='/register')return user?redirect('/account'):html(authPage(pitch(pages[path+'0'],await policy(q)),env).replace('Телефон или почта','Номер телефона'));
 if(path==='/api/history')return purchaseHistory(q,user,url)
 if(path==='/api/gift-event'){
  if(!user)return Response.json({},{status:401,headers:noStore});
  const last=await q("SELECT operation,action FROM bonus_log WHERE client=? AND created>=? AND action IN ('gift','restore') ORDER BY rowid DESC LIMIT 1",user.id,now-900).first();
  const live=await q(`SELECT id,items,total-discount net,stage,paid FROM sales WHERE client=? AND
    ((stage BETWEEN 1 AND 4 AND changed>?) OR (stage IN (5,6) AND changed>?))
    ORDER BY (stage<5) DESC,changed DESC,rowid DESC LIMIT 10`,user.id,now-86400,now-900).all()
  return Response.json({orders:live.results,ready:live.results.filter(s=>s.stage===4).map(s=>({id:s.id})),purchased:user.purchased,client:user.id,event:last?.action==='gift'?last.operation:null,issued:user.issued},{headers:noStore});
 }
 if(!user)return redirect('/login');
 if(/^\/redeem\/[a-zA-Z0-9_-]+$/.test(path)){
  const code=path.split('/')[2];
  await env.DB.batch([q('UPDATE customers SET purchased=purchased+(SELECT amount FROM stamps WHERE token=?) WHERE id=? AND EXISTS (SELECT 1 FROM stamps WHERE token=? AND customer=? AND used IS NULL AND expires>?)',code,user.id,code,user.id,now),q('UPDATE stamps SET used=? WHERE token=? AND customer=? AND used IS NULL AND expires>?',now,code,user.id,now)]);
  return redirect('/account');
 }
 if(path==='/account'){
  const today=new Date((now+10800)*1000).toISOString()
  await q("INSERT OR IGNORE INTO ledger(operation,client,delta,note,created) SELECT ?,p.client,r.bday,'С днём рождения!',? FROM profiles p JOIN rules r ON r.id=1 WHERE p.client=? AND substr(p.birthday,6)=? AND r.bday>0 AND "+pointsSql,'birthday-'+user.id+'-'+today.slice(0,4),now,user.id,today.slice(5,10)).run()
 }
 if(path==='/account')await q('INSERT OR IGNORE INTO visits(client,day) VALUES(?,?)',user.id,dayMSK(now)).run();
 const source=pages[path+'0'];
 if(!source)return new Response('Страница не найдена',{status:404});
 let doc=source.replaceAll('KASO_USER_ID',user.id).replaceAll('KASO_PHONE',user.phone).replaceAll('KASO_PAID',String(user.purchased)).replaceAll('KASO_ISSUED',String(user.issued))
 if(path==='/account'||path==='/nfc')doc=stampView(doc,user,await policy(q))
 if(path==='/nfc-demo'){
  const n=(await policy(q)).giftEvery-1
  doc=doc.replace('data-demo-count>3','data-demo-count>'+(n-1)).replace('из 4</small>','из '+n+'</small>')
   .replace(/<div class="demo-phone-stamps">[\s\S]*?<span data-demo-stamp>4/,'<div class="demo-phone-stamps" style="grid-template-columns:repeat('+Math.min(n+1,5)+',1fr)">'+'<span class="demo-paid">✓</span>'.repeat(n-1)+'<span data-demo-stamp>'+n)
   .replace('Четвёртая отметка добавлена','Отметка добавлена').replace('На карте 4 из 4','На карте '+n+' из '+n)
   .replace("count.textContent = step === 2 ? '4' : '3';","count.textContent = step === 2 ? "+n+" : "+(n-1)+";")
   .replace("stamp.textContent = step === 2 ? '✓' : '4';","stamp.textContent = step === 2 ? '✓' : "+n+";")
 }
 if(path==='/account'||path==='/profile'){
  if(user.id===ownerId)doc=doc.replace(/<main[^>]*>/,m=>m+ownerLinks);
  if(path==='/account')doc=doc.replace('</body>','<script>window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});document.addEventListener("visibilitychange",()=>{if(!document.hidden&&!document.querySelector("dialog[open]"))location.reload()})</script></body>');
 }
 if(path==='/profile'&&eligible(user.id,user.sessionExpires,now)){
  doc=doc.replace('</center>',()=>'</center>'+recoveryPage);
  return html(doc,adminHeaders)
 }
 return html(doc);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){console.error(e.message);return Response.json({error:'Сервис временно недоступен'},{status:503})}}};
