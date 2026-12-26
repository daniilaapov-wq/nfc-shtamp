function smsReady(env){
 return Boolean(env.SMSRU_API_ID&&env.TURNSTILE_SECRET&&/^[a-zA-Z0-9_-]+$/.test(env.TURNSTILE_SITE_KEY||''))
}
function authPage(page,env,reset=false){
 if(!smsReady(env))return page
 if(page.includes('action="/login"'))return page.replace('</form>','</form><p><a href="/forgot">Забыли пароль?</a></p>')
 if(reset)page=page.replaceAll('Регистрация','Восстановление пароля').replace('Создать аккаунт','Сменить пароль').replace('>Пароль</label>','>Новый пароль</label>')
 return page.replace('</form>',()=>'</form>'+smsUI.replace('PUBLIC_SITE_KEY',env.TURNSTILE_SITE_KEY))
}
async function smsProof(env,id,code){
 const key=await crypto.subtle.importKey('raw',utf.encode(env.SMSRU_API_ID),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,utf.encode('kaso:'+id+':'+code))))
}
async function smsFlow(req,url,env,q,now){
 const reply=(error,status=400)=>Response.json(error?{error}:{ok:true},{status,headers:noStore})
 if(!smsReady(env)||req.method!=='POST'||req.headers.get('X-Kaso-Form')!=='1'||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return reply('Недоступно',403)
 const form=await req.formData(),phone=normalize(form.get('phone')),purpose=form.get('purpose')
 if(!phone||!['reset','register'].includes(purpose))return reply('Проверь номер телефона')
 const customer=await q('SELECT id FROM customers WHERE phone=?',phone).first()
 if(url.pathname==='/sms/send'){
  if(!/^\+79\d{9}$/.test(phone))return reply('Для отправки нужен мобильный номер +7 9XX XXX-XX-XX')
  const captcha=form.get('challenge')
  if(!captcha||captcha.length>2048)return reply('Пройди проверку')
  try{
   const result=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:captcha}),signal:AbortSignal.timeout(8000)}).then(r=>r.json())
   if(!result.success||![url.hostname,'kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(result.hostname))return reply('Пройди проверку ещё раз')
  }catch{return reply('Проверка временно недоступна',503)}
  const source=await sha(req.headers.get('cf-connecting-ip')||'shared')
  const id=random()
  await q('DELETE FROM sms_requests WHERE created<?',now-86400).run()
  const gate=await q(`INSERT INTO sms_requests(id,phone,purpose,source,created)
   SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM sms_requests WHERE phone=? AND created>?)
   AND (SELECT count(*) FROM sms_requests WHERE phone=? AND created>?)<5
   AND (SELECT count(*) FROM sms_requests WHERE source=? AND created>?)<20
   AND (SELECT count(*) FROM sms_requests)<100`,id,phone,purpose,source,now,phone,now-60,phone,now-3600,source,now-3600).run()
  if(!gate.meta.changes)return reply('Лимит отправок. Подожди и попробуй позже.',429)
  if((purpose==='reset')!==Boolean(customer))return reply(null,200)
  let n
  do{n=crypto.getRandomValues(new Uint32Array(1))[0]}while(n>=4294000000)
  const code=String(n%1000000).padStart(6,'0'),to=phone.slice(1)
  try{
   const body=new URLSearchParams({api_id:env.SMSRU_API_ID,to,msg:'KASO: '+code+(purpose==='reset'?' для смены пароля':' для регистрации')+'. Никому не сообщайте код.',json:'1'})
   const result=await fetch('https://sms.ru/sms/send',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(10000)}).then(r=>r.json())
   if(result.status!=='OK'||result.sms?.[to]?.status!=='OK')return reply('Не удалось отправить SMS. Попробуй позже.',503)
   await q('UPDATE sms_requests SET proof=? WHERE id=?',await smsProof(env,id,code),id).run()
   return reply(null,200)
  }catch{return reply('SMS временно недоступны',503)}
 }
 const pw=form.get('password'),code=form.get('code')
 if(typeof pw!=='string'||pw.length<6||pw.length>256||pw!==form.get('confirm'))return reply('Пароли должны совпадать, длина от 6 до 256 символов')
 const bad='Неверный или просроченный код'
 if(!/^\d{6}$/.test(code||''))return reply(bad)
 const row=await q('SELECT id FROM sms_requests WHERE phone=? ORDER BY created DESC LIMIT 1',phone).first()
 if(!row)return reply(bad)
 const proof=await smsProof(env,row.id,code)
 const attempt=await q(`UPDATE sms_requests SET attempts=attempts+1,proof=CASE WHEN proof=? THEN NULL ELSE proof END
 WHERE id=? AND purpose=? AND proof IS NOT NULL AND created>? AND attempts<5 AND id=(SELECT id FROM sms_requests WHERE phone=? ORDER BY created DESC LIMIT 1)
 RETURNING proof IS NULL AS ok`,proof,row.id,purpose,now-300,phone).first()
 if(!attempt?.ok)return reply(bad)
 const salt=random(),hash=await digest(pw,salt)
 if(purpose==='reset'){
  if(!customer)return reply(bad)
  await env.DB.batch([q('UPDATE customers SET salt=?,digest=? WHERE id=?',salt,hash,customer.id),q('DELETE FROM sessions WHERE customer=?',customer.id)])
  return reply(null,200)
 }
 const id=crypto.randomUUID(),cookie=random()
 const r=await q('INSERT OR IGNORE INTO customers(id,phone,salt,digest,registered) VALUES(?,?,?,?,?)',id,phone,salt,hash,now).run()
 if(!r.meta.changes)return reply('Войди в существующий аккаунт')
 await q('INSERT INTO sessions VALUES(?,?,?)',await sha(cookie),id,now+1209600).run()
 const res=reply(null,200)
 res.headers.set('Set-Cookie','kaso_sid='+cookie+'; Path=/; Max-Age=1209600; Secure; HttpOnly; SameSite=Lax')
 return res
}
