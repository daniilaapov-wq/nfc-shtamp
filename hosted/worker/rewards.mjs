const dayMSK=t=>Math.floor((t+10800)/86400);
async function wallet(q,id){
 const {balance}=await q('SELECT coalesce(sum(delta),0) balance FROM ledger WHERE client=?',id).first();
 const rows=await q('SELECT delta,note,created FROM ledger WHERE client=? ORDER BY rowid DESC LIMIT 20',id).all();
 return {balance,rows:rows.results}
}
async function toolsPanel(path,q,url,now,json){
 if(path==='/admin/wallet')return json(await wallet(q,url.searchParams.get('id')||''));
 if(path==='/admin/campaigns')return json((await q('SELECT *, (SELECT count(*) FROM ledger WHERE campaign=c.id) uses FROM campaigns c ORDER BY rowid DESC LIMIT 40').all()).results);
 const n=Number(url.searchParams.get('days')),day=dayMSK(now)-([1,7,30].includes(n)?n:7)+1,start=day*86400-10800;
 const stats=await q(`SELECT (SELECT count(*) FROM customers WHERE registered>=?) registrations,
 (SELECT count(distinct client) FROM visits WHERE day>=?) visitors,
 (SELECT count(*) FROM bonus_log WHERE created>=? AND action='gift') gifts,
 (SELECT count(*) FROM bonus_log WHERE created>=? AND action='restore') restored,
 (SELECT coalesce(sum(delta),0) FROM ledger WHERE created>=? AND delta>0) earned,
 (SELECT coalesce(-sum(delta),0) FROM ledger WHERE created>=? AND delta<0) spent`,start,day,start,start,start,start).first();
 const top=await q('SELECT phone,purchased FROM customers WHERE purchased>0 ORDER BY purchased DESC LIMIT 5').all();
 return json({...stats,top:top.results})
}
async function changePanel(path,req,q,now,json){
 const b=await req.json().catch(()=>null)||{};
 const invalid=()=>json({error:'Проверьте данные'},400);
 if(typeof b.id!=='string'||b.id.length>64)return invalid();
 if(path==='/admin/stop'){
  await q('UPDATE campaigns SET active=0 WHERE id=?',b.id).run();
  return json({ok:true})
 }
 const {pointsEnabled}=await policy(q)
 if(!pointsEnabled&&(path==='/admin/wallet'||b.code))return json({error:'Баллы отключены в разделе «Лояльность»'},409)
 if(path==='/admin/campaigns'){
  const {title,body,code,amount,days}=b;
  if(![title,body,code].every(x=>typeof x==='string')||!title.trim()||title.length>60||body.length>200||!Number.isInteger(days)||days<1||days>365||!Number.isInteger(amount)||(code?(!/^[A-Z0-9_-]{3,24}$/.test(code)||amount<1||amount>10000):amount!==0))return invalid();
  const target=b.audience??'all'
  if(typeof target!=='string'||(!Object.hasOwn(segments,target)&&!await q('SELECT id FROM customers WHERE id=?',target).first()))return invalid()
  const r=await q('INSERT OR IGNORE INTO campaigns(id,title,body,code,amount,ends,audience) VALUES(?,?,?,?,?,?,?)',random(),title.trim(),body,code||null,amount,now+86400*days,target).run();
  return r.meta.changes?json({ok:true}):json({error:'Код уже использовался'},409)
 }
 const {operation,delta,note,id,balance}=b;
 if(typeof operation!=='string'||!/^[a-f0-9-]{36}$/.test(operation)||!Number.isSafeInteger(balance)||!Number.isInteger(delta)||!delta||Math.abs(delta)>10000||typeof note!=='string'||!note.trim()||note.length>80)return invalid();
 if(balance+delta<0)return json({error:'Недостаточно баллов'},409);
 const r=await q(`INSERT OR IGNORE INTO ledger(operation,client,delta,note,created) SELECT ?,id,?,?,? FROM customers WHERE id=? AND (SELECT coalesce(sum(delta),0) FROM ledger WHERE client=?)=? AND ${pointsSql}`,operation,delta,note,now,id,id,balance).run();
 return r.meta.changes?json({ok:true}):json({error:'Проверьте баланс и обновите карту'},409)
}
async function rewards(req,q,user,now,url){
 const json=(data,status=200)=>Response.json(data,{status,headers:noStore});
 if(!user)return json({error:'Войдите снова'},401);
 const member=await membership(q,user.id),enabled=member.config.pointsEnabled
 const {groups,percent}=await audience(q,user,now)
 const eligibleSql=' AND audience IN ('+groups.map(()=>'?').join(',')+')'
 if(req.method==='POST'){
  if(req.headers.get('X-Kaso-Form')!=='1'||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return json({},403);
  if(!enabled)return json({error:'Баллы отключены'},409)
  const code=String((await req.json().catch(()=>null))?.code||'').trim().toUpperCase();
  const r=await q("INSERT OR IGNORE INTO ledger(operation,client,delta,note,created,campaign) SELECT ?,?,amount,'Промокод '||code,?,id FROM campaigns WHERE code=? AND active=1 AND ends>? AND "+pointsSql+eligibleSql,random(),user.id,now,code,now,...groups).run();
  if(!r.meta.changes)return json({error:'Код недействителен или уже использован'},409);
 }
 const offers=await q('SELECT title,body,code,amount,ends FROM campaigns WHERE active=1 AND ends>?'+(enabled?'':' AND code IS NULL')+eligibleSql+' AND NOT EXISTS(SELECT 1 FROM ledger WHERE campaign=campaigns.id AND client=?) ORDER BY rowid DESC LIMIT 10',now,...groups,user.id).all();
 const latest=await q('SELECT id,stage FROM sales WHERE client=? AND stage>0 AND changed>? ORDER BY changed DESC,rowid DESC LIMIT 1',user.id,now-day).first()
 return json({latest,percent,...member,...(enabled?await wallet(q,user.id):{balance:0,rows:[]}),offers:offers.results})
}
