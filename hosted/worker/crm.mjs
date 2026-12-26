const segments={all:'1',regular:'recent>=5',fresh:'registered>=?',sleep:'lastPaid>0 AND lastPaid<=? AND lastPaid>=?',lost:'lastPaid>0 AND lastPaid<?',vip:'spent>10000'}
const day=86400
function groupArgs(k,now){
 return ({fresh:[now-7*day],sleep:[now-14*day,now-30*day],lost:[now-30*day]})[k]||[]
}
const customerRollup=`SELECT c.id,c.phone,c.registered,c.purchased,c.stampOffset,c.issued,coalesce(p.name,'') name,
 coalesce(a.orders,0) orders,coalesce(a.spent,0) spent,coalesce(a.recent,0) recent,coalesce(a.lastPaid,0) lastPaid,
 (SELECT coalesce(sum(delta),0) FROM ledger WHERE client=c.id) balance,
 (SELECT max(day) FROM visits WHERE client=c.id) lastVisit
 FROM customers c LEFT JOIN profiles p ON p.client=c.id LEFT JOIN
 (SELECT client,count(*) orders,sum(total-discount) spent,sum(paid>=?) recent,max(paid) lastPaid FROM sales WHERE paid IS NOT NULL GROUP BY client) a ON a.client=c.id`
async function customerList(q,url,now,json){
 const term=(url.searchParams.get('q')||'').trim().slice(0,60)
 let phone=term.replace(/\D/g,'')
 if(phone.length===11&&phone.startsWith('8'))phone='7'+phone.slice(1)
 const offset=Math.min(1000000,Math.max(0,parseInt(url.searchParams.get('offset'))||0))
 const k=url.searchParams.get('segment')||'all'
 if(!Object.hasOwn(segments,k))return json({},400)
 const {giftEvery,pointsEnabled}=await policy(q),goal=giftEvery-1
 const stats=await q('SELECT count(*) clients,coalesce(sum(purchased),0) cups,coalesce(sum(cast((purchased+stampOffset)/? as integer)-issued),0) gifts FROM customers',goal).first()
 const rows=await q(`SELECT * FROM (${customerRollup}) WHERE (instr(phone,?) OR instr(name,?)) AND ${segments[k]} ORDER BY registered DESC,id LIMIT 26 OFFSET ?`,now-30*day,phone||term,term,...groupArgs(k,now),offset).all()
 return json({stats,items:rows.results.slice(0,25).map(c=>({...c,goal,pointsEnabled,progress:(c.purchased+c.stampOffset)%goal,gifts:Math.floor((c.purchased+c.stampOffset)/goal)-c.issued})),more:rows.results.length>25})
}
async function audience(q,user,now){
 const a=await q('SELECT count(*) orders,coalesce(max(paid),0) lastPaid,coalesce(sum(total-discount),0) spent,coalesce(sum(paid>=?),0) recent FROM sales WHERE client=? AND paid IS NOT NULL',now-30*day,user.id).first()
 const groups=['all',user.id]
 if(user.registered>=now-7*day)groups.push('fresh')
 if(a.spent>10000)groups.push('vip')
 if(a.recent>=5)groups.push('regular')
 if(a.lastPaid&&a.lastPaid<=now-14*day)groups.push(a.lastPaid<now-30*day?'lost':'sleep')
 const prefs=await q('SELECT coalesce(p.percent,0) pct,r.winback FROM rules r LEFT JOIN profiles p ON p.client=? WHERE r.id=1',user.id).first()
 const comeback=a.lastPaid&&a.lastPaid<=now-14*day&&prefs.winback>prefs.pct?a.lastPaid:0
 return {groups,comeback,percent:comeback?prefs.winback:prefs.pct}
}
async function crm(req,url,q,now,json){
 if(req.method==='GET'){
  const id=url.searchParams.get('id')
  if(id){
   const profile=await q('SELECT name,birthday,notes,percent FROM profiles WHERE client=?',id).first()
   const orders=(await q('SELECT id,items,paid,total-discount net FROM sales WHERE client=? AND paid IS NOT NULL ORDER BY paid DESC,rowid DESC LIMIT 50 OFFSET ?',id,Math.max(0,parseInt(url.searchParams.get('offset'))||0)).all()).results
   return json({profile,orders})
  }
  const stages=(await q('SELECT s.id,s.stage,s.items,s.created,s.total,s.discount,s.reduction,s.earn,s.paid,c.phone FROM sales s JOIN customers c ON s.client=c.id WHERE stage BETWEEN 1 AND 5 ORDER BY (stage=5),changed DESC LIMIT 100').all()).results
  const days=(await q('SELECT cast((paid+10800)/86400 AS INTEGER) d,count(*) orders,sum(total-discount) revenue FROM sales WHERE paid>=? GROUP BY d',(dayMSK(now)-6)*day-10800).all()).results
  return json({pointsEnabled:(await policy(q)).pointsEnabled,stages,days,today:dayMSK(now),rules:await q('SELECT * FROM rules WHERE id=1').first()})
 }
 const b=await req.json().catch(()=>null)||{}
 const valid=(v,m)=>Number.isInteger(v)&&v>=0&&v<=m
 if(b.rules){
  const {firstGift,tenth,bday,winback}=b.rules
  if(![firstGift,tenth,bday].every(v=>valid(v,10000))||!valid(winback,100))return json({error:'Проверьте значения'},400)
  await q('UPDATE rules SET firstGift=?,tenth=?,bday=?,winback=? WHERE id=1',firstGift,tenth,bday,winback).run()
  return json({ok:true})
 }
 if(typeof b.id!=='string')return json({},400)
 if(b.cancel===true){
  const r=await q('UPDATE sales SET stage=6,changed=? WHERE id=? AND stage BETWEEN 1 AND 4 AND paid IS NULL',now,b.id).run()
  return r.meta.changes?json({ok:true}):json({error:'Отмена недоступна. Обновите очередь.'},409)
 }
 if(b.stage!==undefined){
  if(!valid(b.stage,4))return json({},400)
  const r=await q('UPDATE sales SET stage=stage+1,changed=? WHERE id=? AND stage=? AND (stage>0 OR created>?) AND (stage<4 OR paid IS NOT NULL)',now,b.id,b.stage,now-7200).run()
  return r.meta.changes?json({ok:true}):json({error:'Обновите очередь. Для выдачи нужна оплата.'},409)
 }
 const {id,name,birthday,notes,percent}=b
 if(![name,birthday,notes].every(x=>typeof x==='string')||name.length>60||notes.length>1000||!valid(percent,100)||birthday&&(!/^\d{4}-\d\d-\d\d$/.test(birthday)||!Number.isFinite(Date.parse(birthday))||new Date(birthday).toISOString().slice(0,10)!==birthday||Date.parse(birthday)>now*1000))return json({error:'Проверьте карточку'},400)
 await q('INSERT OR REPLACE INTO profiles VALUES(?,?,?,?,?)',id,name.trim(),birthday,notes,percent).run()
 return json({ok:true})
}
async function submitSale(req,url,q,user,now){
 if(!user||req.method!=='POST'||req.headers.get('X-Kaso-Form')!=='1'||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return Response.json({}, {status:403})
 const b=await req.json().catch(()=>null)
 if(typeof b?.id!=='string')return Response.json({}, {status:400})
 if(!(await policy(q)).pointsEnabled&&await q('SELECT id FROM sales WHERE id=? AND client=? AND discount>0 AND stage=0',b.id,user.id).first())return Response.json({error:'Баллы отключены. Оформи заказ заново.'},{status:409})
 const r=await q('UPDATE sales SET stage=1,changed=? WHERE id=? AND client=? AND stage=0 AND created>?',now,b.id,user.id,now-7200).run()
 const exists=r.meta.changes||await q('SELECT 1 FROM sales WHERE id=? AND client=? AND stage BETWEEN 1 AND 5',b.id,user.id).first()
 return Response.json({ok:!!exists,error:exists?null:'Заказ недоступен. Оформи его заново.'},{status:exists?200:409,headers:noStore})
}
