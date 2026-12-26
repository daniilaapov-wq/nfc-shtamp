const paidGoalSql="coalesce((SELECT json_extract(config,'$.giftEvery')-1 FROM loyalty WHERE id=1),4)"
const pointsSql="coalesce((SELECT json_extract(config,'$.pointsEnabled') FROM loyalty WHERE id=1),1)"
const defaults={giftEvery:5,pointsEnabled:true,limit:30,rates:[3,5,7,10],prices:[30,60,80,250,300],terms:'Покажи заказ бариста. Баллы зачисляются после оплаты.'}
async function policy(q){
 const row=await q('SELECT config FROM loyalty WHERE id=1').first()
 return row?{...defaults,...JSON.parse(row.config)}:defaults
}
async function membership(q,id){
 const config=await policy(q)
 const {orders}=await q('SELECT count(*) orders FROM sales WHERE client=? AND paid IS NOT NULL',id).first()
 const tier=orders>=60?3:orders>=30?2:orders>=10?1:0
 return {config,orders,tier,rate:config.pointsEnabled?config.rates[tier]:0}
}
async function quote(req,url,q,user,now){
 const err=(error,status=400)=>Response.json({error},{status,headers:noStore})
 if(!user||req.method!=='POST'||req.headers.get('X-Kaso-Form')!=='1'||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return err('Войди снова',403)
 const {lines,discount}=await req.json().catch(()=>null)||{}
 if(!Array.isArray(lines)||!lines.length||lines.length>30||!Number.isInteger(discount)||discount<0)return err('Проверь корзину')
 let total=0
 const items=[]
 for(const pair of lines){
  if(!Array.isArray(pair))return err('Неверная позиция')
  const [key,n]=pair
  if(typeof key!=='string'||!/^\d{1,2}-[01]$/.test(key)||!Number.isInteger(n)||n<1||n>999)return err('Проверь количество')
  const [i,s]=key.split('-').map(Number),p=catalog[i]
  if(!p||[4,5].includes(p[2])||s&&p[2]===3)return err('Обнови меню')
  total+=(p[3]+40*s)*n
  items.push(p[1]+(p[2]===3?'':s?' 0,4 л':' 0,3 л')+' × '+n)
 }
 const {comeback,percent}=await audience(q,user,now)
 const reduction=Math.floor(total*percent/100)
 total-=reduction
 const {config,rate}=await membership(q,user.id)
 const {balance}=await wallet(q,user.id)
 if(discount&&!config.pointsEnabled)return err('Баллы отключены. Открой корзину заново.',409)
 if(discount>Math.min(balance,Math.floor(total*config.limit/100)))return err('Баланс или лимит изменился. Открой корзину заново.',409)
 const id=random().slice(0,12).toUpperCase(),earn=Math.floor((total-discount)*rate/100)
 await q('INSERT INTO sales(id,client,created,items,total,discount,earn,reduction,comeback) VALUES(?,?,?,?,?,?,?,?,?)',id,user.id,now,items.join(', '),total,discount,earn,reduction,comeback).run()
 return Response.json({id,total,discount,earn,reduction,pointsEnabled:config.pointsEnabled},{headers:noStore})
}
async function salesPanel(req,q,env,now,json){
 if(req.method==='GET'){
  const id=(new URL(req.url).searchParams.get('id')||'').trim().toUpperCase()
  const rows=await q('SELECT s.id,s.items,s.created,s.total,s.discount,s.earn,s.paid,s.stage,s.reduction,c.phone FROM sales s JOIN customers c ON s.client=c.id WHERE (s.id=? OR (?=\'\' AND (s.created>? OR s.paid IS NOT NULL))) ORDER BY s.rowid DESC LIMIT 40',id,id,now-7200).all()
  return json({config:await policy(q),rows:rows.results})
 }
 const b=await req.json().catch(()=>null)||{}
 if(b.config){
  const {limit,rates,prices,terms,giftEvery,pointsEnabled}=b.config
  if(!Number.isInteger(giftEvery)||giftEvery<2||giftEvery>20||typeof pointsEnabled!=='boolean')return json({error:'Выберите напиток со 2-го по 20-й и режим баллов'},400)
  const valid=(n,max)=>Number.isInteger(n)&&n>=0&&n<=max
  if(!valid(limit,100)||!Array.isArray(rates)||rates.length!==4||!rates.every(n=>valid(n,100))||!Array.isArray(prices)||prices.length!==5||!prices.every(n=>valid(n,10000))||typeof terms!=='string'||terms.length>240)return json({error:'Проверь настройки'},400)
  // Carry completed cycles at the new value and retain unfinished stamps.
  const goal=giftEvery-1
  await env.DB.batch([
   q(`UPDATE customers SET stampOffset=stampOffset+CAST((purchased+stampOffset)/${paidGoalSql} AS INTEGER)*(?-${paidGoalSql}) WHERE ?<>${paidGoalSql} AND purchased+stampOffset>=${paidGoalSql}`,goal,goal),
   q('INSERT OR REPLACE INTO loyalty VALUES(1,?)',JSON.stringify({limit,rates,prices,terms,giftEvery,pointsEnabled}))
  ])
  return json({ok:true})
 }
 if(typeof b.id!=='string')return json({error:'Укажи заказ'},400)
 if(!(await policy(q)).pointsEnabled && await q('SELECT id FROM sales WHERE id=? AND discount>0 AND paid IS NULL',b.id).first())return json({error:'Баллы отключены. Оформите заказ заново без списания.'},409)
 const nonce=random()
 const result=await env.DB.batch([
  q(`UPDATE sales SET earn=CASE WHEN ${pointsSql} THEN earn ELSE 0 END,paid=?,nonce=?,stage=CASE WHEN stage=0 THEN 2 ELSE stage END,changed=? WHERE id=? AND paid IS NULL AND stage<5 AND (created>? OR stage>0) AND (comeback=0 OR comeback=(SELECT max(paid) FROM sales prev WHERE prev.client=sales.client)) AND discount<=(SELECT coalesce(sum(delta),0) FROM ledger WHERE client=sales.client) AND (discount=0 OR ${pointsSql})`,now,nonce,now,b.id,now-7200),
  q(`INSERT OR IGNORE INTO ledger(operation,client,delta,note,created)
    SELECT 'milestone-'||client||'-'||cnt,client,CASE cnt WHEN 1 THEN firstGift ELSE tenth END,
    CASE cnt WHEN 1 THEN 'Первая покупка' ELSE 'Подарок за 10 покупок' END,?
    FROM (SELECT s.client,(SELECT count(*) FROM sales t WHERE t.client=s.client AND t.paid IS NOT NULL) cnt FROM sales s WHERE s.id=? AND s.nonce=?) JOIN rules ON rules.id=1 WHERE ${pointsSql} AND ((cnt=1 AND firstGift>0) OR (cnt=10 AND tenth>0))`,now,b.id,nonce),
  ...['discount','earn'].map((field,i)=>q(`INSERT INTO ledger(operation,client,delta,note,created) SELECT ?,client,${i?'':'-'}${field},?,? FROM sales WHERE id=? AND nonce=? AND ${field}>0`,random(),(i?'Кешбэк':'Списание')+' · '+b.id,now,b.id,nonce))
 ])
 return result[0].meta.changes?json({ok:true}):json({error:'Уже оплачен, истекли 2 часа или недостаточно баллов'},409)
}
