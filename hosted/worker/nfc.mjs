function uidOf(raw){
 const s=typeof raw==='string'?raw.toUpperCase().replace(/[: -]/g,''):'';
 return /^(?:[A-F0-9]{8}|[A-F0-9]{14}|[A-F0-9]{20})$/.test(s)?s:''
}
async function dockSignal(req,q,now){
 const reply=(status,result)=>Response.json({result},{status,headers:noStore})
 if(req.method!=='POST')return reply(405,'POST')
 const key=req.headers.get('authorization')||''
 if(!/^Bearer [a-f0-9]{64}$/.test(key))return reply(401,'unauthorized')
 const digest=await sha(key.slice(7))
 const r=await q('UPDATE dock SET seen=? WHERE id=1 AND digest=?',now,digest).run()
 if(!r.meta.changes)return reply(401,'unauthorized')
 const b=await req.json().catch(()=>null)
 if(b?.type==='heartbeat')return reply(200,'online')
 const uid=uidOf(b?.uid)
 if(!uid||b?.type!=='scan')return reply(400,'invalid')
 const id=crypto.randomUUID()
 const scan=await q(`INSERT INTO scans(id,uid,created,result)
 SELECT ?,?,?,coalesce((SELECT CASE blocked WHEN 1 THEN 'blocked' ELSE 'ready' END FROM tags WHERE uid=?),'unknown')
 WHERE EXISTS(SELECT 1 FROM dock WHERE digest=?) AND NOT EXISTS(SELECT 1 FROM scans WHERE uid=? AND created>?)
 RETURNING result`,id,uid,now,uid,digest,uid,now-3).first()
 return reply(200,scan?.result||'duplicate')
}
async function nfcPanel(req,q,env,now,json){
 if(req.method==='GET'){
  const dock=await q('SELECT seen FROM dock WHERE id=1').first()
  const tags=(await q('SELECT * FROM tags ORDER BY rowid DESC').all()).results
  const scans=(await q(`SELECT s.id,s.uid,s.created,s.result,t.name,c.phone FROM scans s LEFT JOIN tags t ON t.uid=s.uid LEFT JOIN customers c ON c.id=s.client ORDER BY s.rowid DESC LIMIT 50`).all()).results
  return json({dock,now,tags,scans})
 }
 const b=await req.json().catch(()=>null)||{}
 if(b.action==='rotate'){
  const key=random()
  await env.DB.batch([q('INSERT OR REPLACE INTO dock(id,digest) VALUES(1,?)',await sha(key)),q("UPDATE scans SET result='expired' WHERE result='ready'")])
  return json({key})
 }
 const uid=uidOf(b.uid)
 if(!uid)return json({error:'UID должен содержать 8, 14 или 20 шестнадцатеричных символов'},400)
 if(b.action==='register'&&typeof b.name==='string'&&b.name.trim()&&b.name.length<=40){
  const r=await q('INSERT OR IGNORE INTO tags(uid,name) VALUES(?,?)',uid,b.name.trim()).run()
  return r.meta.changes?json({ok:true}):json({error:'Штамп уже зарегистрирован'},409)
 }
 if(['block','unblock'].includes(b.action)){
  await env.DB.batch([q('UPDATE tags SET blocked=? WHERE uid=?',Number(b.action==='block'),uid),q("UPDATE scans SET result='expired' WHERE uid=? AND result='ready'",uid)])
  return json({ok:true})
 }
 if(b.action==='credit'&&typeof b.scan==='string'&&typeof b.client==='string'){
  const nonce=random(),op=crypto.randomUUID()
  const r=await env.DB.batch([
   q(`UPDATE scans SET result='credited',client=?,receipt=? WHERE id=? AND uid=? AND result='ready' AND created>? AND EXISTS(SELECT 1 FROM tags WHERE uid=? AND blocked=0) AND EXISTS(SELECT 1 FROM customers WHERE id=?)`,b.client,nonce,b.scan,uid,now-120,uid,b.client),
   q(`INSERT INTO bonus_log(operation,nonce,client,actor,action,created,paid,given) SELECT ?,?,id,?,'add',?,purchased+1,issued FROM customers WHERE id=? AND EXISTS(SELECT 1 FROM scans WHERE id=? AND receipt=?)`,op,nonce,ownerId,now,b.client,b.scan,nonce),
   q('UPDATE customers SET purchased=purchased+1 WHERE id=? AND EXISTS(SELECT 1 FROM scans WHERE id=? AND receipt=?)',b.client,b.scan,nonce)
  ])
  return r[2].meta.changes?json({ok:true}):json({error:'Нужен новый скан активного штампа'},409)
 }
 return json({error:'Проверьте данные'},400)
}
