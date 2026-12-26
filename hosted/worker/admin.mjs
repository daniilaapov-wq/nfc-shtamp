const ownerId='YOUR_OWNER_CUSTOMER_ID';
const adminHeaders={'cache-control':'private, no-store','X-Frame-Options':'DENY','Content-Security-Policy':"frame-ancestors 'none'; base-uri 'none'; form-action 'self'",'Referrer-Policy':'no-referrer'};
async function management(req,url,path,q,env,token,now){
 const json=(data,status=200)=>Response.json(data,{status,headers:adminHeaders});
 const owner=token&&await q('SELECT customer FROM sessions WHERE token=? AND expires>?',token,now).first();
 if(!owner)return path==='/admin'?redirect('/login?next=/admin'):json({error:'Войдите снова'},401);
 if(owner.customer!==ownerId)return html('<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="background:#100b0b;color:white;padding:2rem;font:18px system-ui">Доступ только для владельца KASO. <a style="color:pink" href="/account">В личный кабинет</a></body></html>',adminHeaders,403);
 if(path==='/admin'&&req.method==='GET')return html(adminPage,adminHeaders);
 if(path==='/admin/incoming'&&req.method==='GET'){
  const rows=await q('SELECT id FROM sales WHERE stage=1 ORDER BY changed DESC LIMIT 100').all()
  return json(rows.results.map(r=>r.id))
 }
 if(path==='/admin/clients'&&req.method==='GET'){
  return customerList(q,url,now,json)
 }
 if(path==='/admin/history'&&req.method==='GET'){
  const history=await q('SELECT action,created,paid,given FROM bonus_log WHERE client=? ORDER BY rowid DESC LIMIT 30',url.searchParams.get('id')||'').all();
  return json(history.results)
 }
 if(req.method==='GET'&&['/admin/wallet','/admin/reports','/admin/campaigns'].includes(path))return toolsPanel(path,q,url,now,json)
 if(path==='/admin/nfc'&&req.method==='GET')return nfcPanel(req,q,env,now,json)
 if(path==='/admin/sales'&&req.method==='GET')return salesPanel(req,q,env,now,json)
 if(path==='/admin/crm'&&req.method==='GET')return crm(req,url,q,now,json)
 if(['/admin/give','/admin/crm','/admin/sales','/admin/nfc','/admin/bonus','/admin/wallet','/admin/stop','/admin/campaigns'].includes(path)&&req.method==='POST'){
  if(req.headers.get('X-Kaso-Admin')!=='1'||!req.headers.get('content-type')?.startsWith('application/json')||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return json({error:'Запрос отклонён'},403)
  if(path==='/admin/crm')return crm(req,url,q,now,json)
  if(path==='/admin/sales')return salesPanel(req,q,env,now,json)
  if(path==='/admin/nfc')return nfcPanel(req,q,env,now,json)
  if(path==='/admin/give')return giveByCode(req,q,env,now,json)
  if(path!=='/admin/bonus')return changePanel(path,req,q,now,json)
  const {id,action,paid,given,operation,goal=null}=await req.json().catch(()=>null)||{};
  const deltas={add:[1,0],remove:[-1,0],gift:[0,1],restore:[0,-1]};
  if(goal!==null&&!Number.isInteger(goal))return json({error:'Проверьте условия'},400);
  if(typeof action!=='string'||!Object.hasOwn(deltas,action)||typeof id!=='string'||!Number.isSafeInteger(paid)||!Number.isSafeInteger(given)||typeof operation!=='string'||!/^[a-f0-9-]{36}$/.test(operation))return json({error:'Проверьте данные'},400);
  const [dp,dg]=deltas[action],p=paid+dp,g=given+dg;
  if(p<0||g<0)return json({error:'Недостаточно отметок или подарков'},409);
  const nonce=random();
  const r=await env.DB.batch([
   q(`INSERT OR IGNORE INTO bonus_log (operation,nonce,client,actor,action,created,paid,given) SELECT ?,?,id,?,?,?,?,? FROM customers WHERE id=? AND purchased=? AND issued=? AND ?+stampOffset>=?*${paidGoalSql} AND (? IS NULL OR ?=${paidGoalSql})`,operation,nonce,ownerId,action,now,p,g,id,paid,given,p,g,goal,goal),
   q('UPDATE customers SET purchased=?,issued=? WHERE id=? AND EXISTS (SELECT 1 FROM bonus_log WHERE operation=? AND nonce=?)',p,g,id,operation,nonce),
   q("DELETE FROM gift_pass WHERE client=? AND EXISTS(SELECT 1 FROM bonus_log WHERE operation=? AND nonce=? AND action IN ('gift','restore'))",id,operation,nonce)
  ]);
  if(!r[1].meta.changes)return json({error:'Данные изменились. Обновите список.'},409)
  return json({ok:true,purchased:p,issued:g})
 }
 return json({error:'Не найдено'},404)
}

