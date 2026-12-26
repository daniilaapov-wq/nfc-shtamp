async function giftPass(req,url,q,user,now){
 const reply=(data,status=200)=>Response.json(data,{status,headers:noStore})
 if(!user)return reply({},401)
 if(req.method!=='POST'||req.headers.get('X-Kaso-Form')!=='1'||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return reply({},403)
 const lookup=()=>q(`SELECT code,expires FROM gift_pass JOIN customers ON customers.id=gift_pass.client
 WHERE client=? AND expires>? AND issuedAtStart=issued AND purchased+stampOffset >= (issued+1)*${paidGoalSql}`,user.id,now).first()
 const active=await lookup()
 if(active)return reply({...active,now})
 await q('DELETE FROM gift_pass WHERE expires<=?',now).run()
 for(let n=0;n<3;n++){
  const code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000)
  await q(`INSERT OR IGNORE INTO gift_pass(client,code,expires,issuedAtStart)
    SELECT id,?,?,issued FROM customers WHERE id=? AND purchased+stampOffset >= (issued+1)*${paidGoalSql}`,code,now+180,user.id).run()
  const pass=await lookup()
  if(pass)return reply({...pass,now})
 }
 return reply({error:'Подарок пока недоступен. Обнови карту.'},409)
}
async function giveByCode(req,q,env,now,json){
 const code=(await req.json().catch(()=>null))?.code
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return json({error:'Введите шесть цифр'},400)
 const operation=crypto.randomUUID(),nonce=random()
 const result=await env.DB.batch([
  q(`INSERT INTO bonus_log(operation,nonce,client,actor,action,created,paid,given)
   SELECT ?,?,c.id,?,'gift',?,c.purchased,c.issued+1 FROM gift_pass g JOIN customers c ON g.client=c.id
   WHERE g.code=? AND g.expires>? AND g.issuedAtStart=c.issued AND c.purchased+c.stampOffset >= (c.issued+1)*${paidGoalSql}`,operation,nonce,ownerId,now,code,now),
  q('UPDATE customers SET issued=issued+1 WHERE id=(SELECT client FROM bonus_log WHERE operation=? AND nonce=?)',operation,nonce),
  q('DELETE FROM gift_pass WHERE code=? AND client=(SELECT client FROM bonus_log WHERE operation=?)',code,operation)
 ])
 return result[1].meta.changes?json({ok:true}):json({error:'Код неверный, уже использован или истёк'},409)
}
