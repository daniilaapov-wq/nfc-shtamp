import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import worker from "./dist/server/index.js";
import assert from "node:assert/strict";
const db=new DatabaseSync(':memory:');
db.exec(readFileSync('drizzle/0000_kaso.sql','utf8'));
db.exec(readFileSync('drizzle/0001_bonus.sql','utf8'));
db.exec(readFileSync('drizzle/0002_rewards.sql','utf8'));
db.exec(readFileSync('drizzle/0003_nfc.sql','utf8'));
db.exec(readFileSync('drizzle/0004_sales.sql','utf8'));
db.exec(readFileSync('drizzle/0005_crm.sql','utf8'));
db.exec(readFileSync('drizzle/0006_sms.sql','utf8'));
db.exec(readFileSync('drizzle/0007_stamp_credit.sql','utf8'));
db.exec(readFileSync('drizzle/0008_gift_pass.sql','utf8'));
const env={DB:{prepare(sql){return {bind(...args){const st=db.prepare(sql);return {all:()=>({results:st.all(...args)}),first:()=>st.get(...args),run:()=>({meta:st.run(...args)})}}}},batch:arr=>arr.map(x=>x.run())}};
let cookie='';
async function hit(path,form,code=200){
 const req=new Request("https://example.org/"+path,{method:form?'POST':'GET',headers:{cookie,'X-Kaso-Form':'1'},body:form?new URLSearchParams(form):undefined});
 const res=await worker.fetch(req,env);
 assert.equal(res.status,code,path);
 if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
 return res.text();
}
const f={phone:'+79123456789',password:crypto.randomUUID()};
await hit('register'); await hit('register',f);
for(const page of ['account','profile','map','notifications','nfc','menu','nfc-demo'])assert(!(await hit(page)).includes('KASO_USER_ID'));
await hit('logout',{},303);
await hit('account',null,303);
await hit('register',f,400);await hit('login',{email:'89123456789',password:f.password});
assert((await hit('profile')).includes(f.phone));
const mapPage=await hit('map')
assert(!/Курортный проспект|Скоро открытие|Демонстрационная схема/.test(mapPage))
assert(!(await hit('notifications')).includes('Скоро открытие'))
assert(mapPage.includes('Чайковского, 45А')&&mapPage.includes('Воровского, 27/17'))
assert.equal(mapPage.match(/class="branch"/g).length,2)
assert(mapPage.includes('maxBoundsViscosity:1'))
for(const id of ['157872199920','53920822148'])assert(mapPage.includes('https://yandex.ru/maps/org/kaso_coffee/'+id+'/'))
for(const ext of ['css','js']){
 const resource=await worker.fetch(new Request('https://example.org/map-lib/leaflet-1.9.4.'+ext),env)
 assert.equal(resource.status,200)
 assert(resource.headers.get('content-type').includes(ext==='css'?'text/css':'javascript'))
 assert((await resource.text()).length>10000)
}
console.log('Map PASS')
console.log('PASS');
const s=await hit('menu'), home=await hit('account')
assert(home.includes('if(rows)pointsCart(total)')&&s.includes('createTicket(b)'))
new Function(home.split('id="kInside"')[1].split('<script>')[1].split('</script>')[0])
assert(home.includes('Рады тебя видеть в KASO')&&!home.includes('☕'))
assert(s.includes('/photos/sasha.jpg')&&!s.includes('Демозаказ сохранён'))
for(const screen of [home,s,await hit('profile'),await hit('notifications'),await hit('map'),await hit('nfc'),await hit('offline-menu')]){
assert(screen.includes(readFileSync('worker/checkout.js','utf8')))
}
for(const screen of [home,s]){
assert(screen.includes('id="kLaunch"')&&screen.includes('window.kasoOrders'))
const edit={dataset:{edit:''}},ticket={},copy={},links=[{},{}],sheet={querySelector:q=>q==='.ticket'?ticket:q==='[data-edit]'?edit:copy,querySelectorAll:()=>links}
const state={cart:{'0-0':1,'0-1':2,'5-0':1},orders:[]}
let copied='',saved,quantity
new Function('state','sheet','navigator','save','count','const close="",money=n=>n+" ₽";'+s.slice(s.indexOf('const data=['),s.indexOf('const photo='))+screen.slice(screen.indexOf('function checkout('),screen.indexOf('function cart()'))+'checkout(1280)')(state,sheet,{clipboard:{writeText:t=>copied=t}},()=>saved=structuredClone(state),()=>quantity=Object.values(state.cart).reduce((a,b)=>a+b,0))
await copy.onclick()
assert.equal(copied,'Заказ KASO\n• Ягодный латте 0,3 л × 1\n• Ягодный латте 0,4 л × 2\n• Мини-тосты × 1\n\nИтого: 1280 ₽')
assert.equal(state.cart['0-1'],2)
links[0].onclick({defaultPrevented:true});assert.equal(state.cart['0-1'],2)
for(const a of links){assert.equal(a.href,'https://t.me/lildovzh?text='+encodeURIComponent(copied));a.onclick({defaultPrevented:false})}
assert.equal(state.orders.length,1);assert.deepEqual(saved.cart,{});assert.equal(quantity,0)
assert.equal(saved.orders[0].lines.length,3);assert.equal(edit.dataset.close,'')
copied='';await copy.onclick();assert.equal(copied,ticket.textContent)
console.log(copied)
}
const markup=(await hit('menu')).split('<dialog id="game"')[1]
assert(markup.includes('Пока ждёте заказ'))
const logic=markup.split('<script>')[1].split('</script>')[0]
assert(!/Кубики|hearts|lives/.test(logic))
new Function(logic)
const mock={setAttribute(){},getContext(){return {}},querySelector(){return this},querySelectorAll(){return []},observe(){}}
const doc={hidden:true,getElementById:()=>mock,addEventListener:(k,fn)=>doc[k]=fn}
new Function('document','window','MutationObserver','assert',logic.replace('})();',`
best=score=0;resetSnake();phase='run'
for(let i=0;i<6;i++)stepSnake()
assert.equal(score,20);assert.equal(snake.length,8)
document.visibilitychange();assert.equal(phase,'pause')
for(const [head,d,target] of [[44,1,30],[30,-1,44],[7,-15,217],[217,15,7]]){
 phase='run';snake=[head,head-d,head-2*d];dir=d;turns=[];food=new Map();stepSnake()
 assert.equal(phase,'run');assert.equal(snake[0],target)
}
phase='run';snake=[44,43,30,31];dir=1;stepSnake();assert.equal(phase,'end')
phase='run';snake=[110,95,96,111,126,125];dir=1;stepSnake()
assert.equal(phase,'end')
resetSnake();phase='run';input('Up');stepSnake();assert.equal(snake[0],95)
input('Down');stepSnake();assert.equal(snake[0],80)
blocks=true;grid=Array(64).fill(0);score=combo=selected=0
tray=[shape('1',2),shape('11',3),shape('111',4)]
board.getBoundingClientRect=()=>({left:0,top:0,width:320,height:320})
const finger={pointerType:'touch',clientX:100,clientY:146}
assert.deepEqual(aim(finger,true),[2,2])
assert.deepEqual(aim(finger,false),[2,3])
assert.deepEqual(aim({...finger,clientY:346},true),[2,7])
assert.deepEqual(aim({...finger,clientY:66},true),[2,0])
for(let i=1;i<8;i++){grid[i]=1;grid[i*8]=3}
assert(!place(1,0));assert(place(0,0));assert.equal(score,41);assert(!grid.some(Boolean))
assert(!place(7,7));assert(place(0,0));assert(place(2,0));assert(tray.every(Boolean))
grid.fill(0);for(let i=0;i<64;i++)if((i%8+(i>>3))%2)grid[i]=2
tray=[shape('1',2),shape('11',3),shape('111',4)];selected=0;phase='run'
assert(place(0,0));assert.equal(phase,'end');assert.equal(key(),'kaso.best.mosaic')
})();`))(doc,{addEventListener(){}},class{observe(){}},assert)
assert(home.includes('id="game"') && home.includes('Игры KASO') && home.includes('Мозаика KASO'))
console.log('Arcade PASS')
for(const html of [s,await hit('offline-menu')]){
 const script=html.slice(html.indexOf('const groups='),html.indexOf('});render();',html.indexOf('query.oninput=render;'))+12)
 const nodes={'#items':{},'#sheet':{close(){this.open=false},showModal(){this.open=true}},'#category':{},'#query':{value:''},'#categories':{}}
 const counter={},basket={cart:{},likes:[0],orders:[]}
 const location=new URL('https://example.org/menu')
 let onhash,y=0,origin
 const win={scrollY:345,addEventListener:(k,f)=>onhash=f,scrollTo:(x,n)=>y=n}
 function go(hash){const oldURL=location.href;location.hash=hash;onhash({oldURL})}
 const history={back:()=>go(origin),replaceState:()=>location.hash=''}
 const document={createElement:()=>({setAttribute(){},style:{}}),body:{append(){}}}
 new Function('state','$','all','save','window','location','history','document','setTimeout',script)(basket,k=>nodes[k],k=>k==='[data-count]'?[counter]:[],()=>true,win,location,history,document,()=>0)
 const modal=nodes['#sheet'];modal.querySelector=()=>null
 const click=dataset=>modal.onclick({target:{closest:()=>({dataset})}})
 for(origin of ['#group-0','#favorites','']){
  go(origin);nodes['#query'].value='ягод';go('#item-0')
  assert(modal.open&&modal.innerHTML.includes('Добавить в корзину'))
  click({size:'1'});click({step:'1'});click({add:''})
  assert.equal(location.hash,origin);assert(!modal.open);assert.equal(y,345)
  assert.equal(nodes['#query'].value,'ягод');assert(nodes['#items'].innerHTML.includes('Ягодный латте'))
 }
 assert.equal(counter.textContent,6);assert.equal(basket.cart['0-1'],6)
 go('#cart');assert(modal.open&&modal.innerHTML.includes('Оформить заказ'))
}
console.log('Menu PASS')
const owner=readFileSync('worker/admin.mjs','utf8').match(/ownerId='([^']+)'/)[1]
const customer=db.prepare('select id from customers where phone=?').get(f.phone).id
async function admin(path,body,code=200,origin='https://example.org'){
 const r=await worker.fetch(new Request('https://example.org/admin/'+path,{method:body?'POST':'GET',headers:{cookie,origin,'X-Kaso-Admin':'1','content-type':'application/json'},body:body?JSON.stringify(body):undefined}),env)
 assert.equal(r.status,code,path)
 if(code===200)return r.json()
}
await hit('admin',null,403)
assert(!(await hit('account')).includes('href="/admin'))
const op={id:customer,action:'add',paid:0,given:0,operation:crypto.randomUUID()}
await admin('bonus',op,403)
await admin('clients',null,403)
const clientCookie=cookie;cookie=''
await hit('admin',null,303)
const login=await hit('login?next=/admin')
assert(login.includes('value="/admin"')&&login.includes("['/admin','/account'"))
await admin('clients',null,401)
const account={phone:'+79120000001',password:crypto.randomUUID()}
await hit('register',account)
db.prepare('delete from sessions where customer in (select id from customers where phone=?)').run(account.phone)
db.prepare('update customers set id=? where phone=?').run(owner,account.phone)
await hit('login',{email:account.phone,password:account.password})
assert((await hit('account')).includes('href="/admin"'))
for(const route of ['account','profile']){
 const page=await hit(route)
 assert(page.includes('Админ-панель KASO'))
 for(const key of ['orders','crm','analytics','loyalty','marketing','devices'])assert(page.includes('href="/admin#'+key+'"'))
}
const panel=await hit('admin')
{
 let rings=0
 const button={}
 const notify=new Function('chime','$','put','let previousOrders=null;'+panel.slice(panel.indexOf('function notifyOrders'),panel.indexOf("$('incoming').onclick"))+';return notifyOrders')(()=>rings++,()=>button,()=>{})
 notify(['old']);notify(['old']);assert.equal(rings,0)
 notify(['new','old']);notify(['new']);assert.equal(rings,1)
 notify([]);assert(button.hidden)
 notify(['next']);assert.equal(rings,2)
 console.log('Alerts PASS')
}
assert(panel.includes('Клиенты и бонусы'))
new Function(panel.split('<script>')[1].split('</script>')[0])
await admin('bonus',op,403,'https://invalid.example')
await admin('bonus',{...op,action:'gift'},409)
await admin('bonus',op);await admin('bonus',op,409)
await admin('bonus',{...op,operation:crypto.randomUUID()},409)
for(let paid=1;paid<4;paid++)await admin('bonus',{...op,paid,operation:crypto.randomUUID()})
const ownerCookie=cookie;cookie=clientCookie
assert((await hit('account')).includes('Подарков доступно 1'))
cookie=ownerCookie
async function clientEvent(){
 cookie=clientCookie
 const data=JSON.parse(await hit('api/gift-event'))
 cookie=ownerCookie
 return data.event
}
assert.equal(await clientEvent(),null)
const payment={id:customer,operation:crypto.randomUUID(),balance:0,delta:20,note:'welcome'}
await admin('wallet',payment)
await admin('wallet',payment,409)
await admin('wallet',{...payment,balance:20,operation:crypto.randomUUID(),delta:-21},409)
await admin('wallet',{...payment,balance:20,operation:crypto.randomUUID(),delta:-5})
await admin('campaigns',{id:'',title:'Special',body:'Hi',code:'TEST',amount:10,days:2})
const campaign=(await admin('campaigns'))[0]
cookie=clientCookie
await admin('reports',null,403)
await admin('wallet',payment,403)
const customerPage=await hit('account')
assert(customerPage.includes('kWallet'))
assert.equal(customerPage.split('id="kAmount"').length,2)
assert(customerPage.split('</header>')[0].includes('id="kAmount"'))
assert(customerPage.indexOf('id="kAmount"')<customerPage.indexOf('<a class="bell"'))
async function promo(status){
 const r=await worker.fetch(new Request('https://example.org/api/rewards',{method:'POST',headers:{cookie,origin:'https://example.org','X-Kaso-Form':'1'},body:JSON.stringify({code:'test'})}),env)
 assert.equal(r.status,status);return r.json()
}
assert.equal((await promo(200)).balance,25)
await promo(409)
cookie=ownerCookie
assert.equal((await admin('wallet?id='+customer)).balance,25)
assert((await admin('reports?days=7')).visitors>=1)
await admin('stop',{id:campaign.id})
await promo(409)
{
 const saleConfig=(await admin('sales')).config
 await admin('sales',{config:{...saleConfig,limit:101}},400)
 await admin('sales',{config:saleConfig})
 cookie=clientCookie
 await admin('sales',null,403)
 async function order(discount,expected=200){
  const res=await worker.fetch(new Request('https://example.org/api/quote',{method:'POST',headers:{cookie,origin:'https://example.org','X-Kaso-Form':'1'},body:JSON.stringify({lines:[['0-0',1]],discount})}),env)
  assert.equal(res.status,expected)
  return res.json()
 }
 // Isolate simulated config changes and orders from the rest of the suite.
 db.exec('SAVEPOINT policy_test')
 const pendingDiscount=await order(5), pendingEarn=await order(0)
 cookie=ownerCookie
 const configure=(giftEvery,pointsEnabled,status=200)=>admin('sales',{config:{...saleConfig,giftEvery,pointsEnabled}},status)
 assert.equal(saleConfig.giftEvery,5)
 assert.equal(saleConfig.pointsEnabled,true)
 await configure(1,true,400);await configure(21,false,400);await configure(2,'false',400)
 await admin('bonus',{...op,paid:4,operation:crypto.randomUUID()})
 await configure(10,false)
 const people=await admin('clients')
 const saved=people.items.find(c=>c.id===customer)
 assert.equal(saved.progress,1);assert.equal(saved.gifts,1);assert.equal(saved.purchased,5)
 assert.equal(people.stats.gifts,1)
 await admin('bonus',{...op,paid:5,action:'gift',goal:9,operation:crypto.randomUUID()})
 await admin('bonus',{...op,paid:5,given:1,action:'gift',operation:crypto.randomUUID()},409)
 await admin('wallet',{...payment,balance:25,operation:crypto.randomUUID()},409)
 await admin('sales',{id:pendingDiscount.id},409)
 await admin('crm',{rules:{firstGift:100,tenth:200,bday:300,winback:0}})
 await admin('sales',{id:pendingEarn.id})
 cookie=clientCookie
 const inactive=await hit('account')
 assert(inactive.includes('Десятый напиток')&&inactive.includes('Оплачено 1 из 9'))
 assert(inactive.includes('data-gift-every="10"')&&inactive.includes('id="kPoints" style="display:none"'))
 assert.equal(inactive.match(/<li class="stamp-slot/g).length,10)
 await order(1,409);await promo(409)
 const free=await order(0)
 assert.equal(free.earn,0);assert.equal(free.pointsEnabled,false)
 cookie=ownerCookie
 await admin('sales',{id:free.id})
 await configure(2,true)
 cookie=clientCookie
 assert.equal(JSON.parse(await hit('api/rewards')).balance,25)
 const active=await hit('account')
 assert(active.includes('Второй напиток')&&active.includes('Подарков доступно 1'))
 assert.equal(active.match(/<li class="stamp-slot/g).length,2)
 cookie=''
 assert((await hit('register')).includes('Каждый второй напиток'))
 cookie=ownerCookie
 await configure(20,true)
 cookie=clientCookie
 assert.equal((await hit('account')).match(/<li class="stamp-slot/g).length,20)
 db.exec('ROLLBACK TO policy_test; RELEASE policy_test')
 console.log('Policy PASS')
 await order(26,409)
 const sale=await order(20)
 assert.equal(sale.total,320);assert.equal(sale.earn,9)
 assert.equal(JSON.parse(await hit('api/rewards')).balance,25)
 cookie=ownerCookie
 await admin('sales',{id:sale.id})
 await admin('sales',{id:sale.id},409)
 assert.equal((await admin('wallet?id='+customer)).balance,14)
 for(let i=1;i<60;i++){
  cookie=clientCookie
  const receipt=await order(0)
  cookie=ownerCookie
  await admin('sales',{id:receipt.id})
  if([10,30,60].includes(i+1)){
   cookie=clientCookie
   assert.equal(JSON.parse(await hit('api/rewards')).rate,({10:5,30:7,60:10})[i+1])
   cookie=ownerCookie
  }
 }
 console.log('Sales PASS')
}
{
 cookie=clientCookie
 for(const route of ['notifications','profile']){
  const page=await hit(route)
  assert(page.includes('id="orders"')&&page.includes('История покупок')&&page.includes('/api/history'))
  assert(!page.includes('Покупок пока нет.')&&!page.includes("$('#orders').innerHTML=state.orders"))
  for(const [,script] of page.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(script)
 }
 const results=[]
 let next=null
 do{
  const page=JSON.parse(await hit('api/history'+(next?'?before='+encodeURIComponent(next):'')))
  assert(page.rows.length<=20)
  results.push(...page.rows)
  next=page.next
  assert(results.length<100)
 }while(next)
 assert.equal(results.filter(x=>x.kind==='order').length,60)
 assert.equal(new Set(results.filter(x=>x.kind==='order').map(x=>x.id)).size,60)
 assert(results.some(x=>x.net===300&&x.discount===20&&x.earn===9&&x.items.includes('0,3 л')))
 assert.equal(results.filter(x=>x.kind==='add').length,4)
 await hit('api/history?before=bad',null,400)
 cookie=''
 await hit('api/history',null,401)
 cookie=ownerCookie
 assert.equal(JSON.parse(await hit('api/history?id='+customer)).rows.length,0)
 console.log('History PASS')
}

{
 const token=crypto.randomUUID()
 const c={phone:'+79129990088',password:token}
 cookie='';await hit('register',c)
 const cc=cookie
 const id=db.prepare('SELECT id FROM customers WHERE phone=?').get(c.phone).id
 await admin('crm',null,403)
 cookie=ownerCookie
 const birthday='1999-'+new Date(Date.now()+10800000).toISOString().slice(5,10)
 await admin('crm',{id,name:'Мария',birthday,notes:'TEST PRIVATE',percent:5})
 await admin('crm',{rules:{firstGift:30,tenth:100,bday:150,winback:10}})
 assert((await admin('clients?q='+encodeURIComponent('Мария')+'&segment=fresh')).items.some(x=>x.id===id))
 await admin('campaigns',{id:'',title:'Private promo',body:'Hi',code:'MINE',amount:3,days:2,audience:id})
 cookie=clientCookie
 async function postCRM(path,body,code=200){
  const res=await worker.fetch(new Request('https://example.org/api/'+path,{method:'POST',headers:{cookie,origin:'https://example.org','X-Kaso-Form':'1'},body:JSON.stringify(body)}),env)
  assert.equal(res.status,code,path);return res.json()
 }
 await postCRM('rewards',{code:'MINE'},409)
 cookie=cc;await hit('account');await hit('account')
 assert.equal(JSON.parse(await hit('api/rewards')).balance,150)
 assert.equal((await postCRM('rewards',{code:'MINE'})).balance,153)
 const draft=await postCRM('quote',{lines:[['0-0',1]],discount:0})
 assert.equal(draft.total,304)
 assert.equal(JSON.parse(await hit('api/history')).rows.length,0)
 cookie=ownerCookie
 assert(!(await admin('crm')).stages.some(x=>x.id===draft.id))
 cookie=clientCookie;await postCRM('submit',{id:draft.id},409)
 cookie=cc;await postCRM('submit',{id:draft.id});await postCRM('submit',{id:draft.id})
 cookie=ownerCookie
 assert((await admin('crm')).stages.some(x=>x.id===draft.id&&x.stage===1))
 assert((await admin('incoming')).includes(draft.id))
 cookie=cc
 const liveOrder=JSON.parse(await hit('api/gift-event')).orders[0]
 assert.equal(liveOrder.id,draft.id)
 assert.equal(JSON.parse(await hit('api/history')).rows[0].id,draft.id)
 assert.equal(liveOrder.net,304)
 assert(liveOrder.items.includes('0,3 л'))
 cookie=ownerCookie
 for(const stage of [1,2,3])await admin('crm',{id:draft.id,stage})
 assert(!(await admin('incoming')).includes(draft.id))
 cookie=cc
 assert.equal(JSON.parse(await hit('api/gift-event')).ready[0].id,draft.id)
 cookie=clientCookie
 assert(!JSON.parse(await hit('api/gift-event')).ready.some(x=>x.id===draft.id))
 cookie=ownerCookie
 await admin('crm',{id:draft.id,stage:4},409)
 await admin('sales',{id:draft.id})
 await admin('crm',{id:draft.id,stage:4})
 assert.equal((await admin('wallet?id='+id)).balance,192)
 assert.equal((await admin('crm?id='+id)).orders[0].net,304)
 db.prepare('UPDATE sales SET paid=paid-15*86400 WHERE id=?').run(draft.id)
 assert((await admin('clients?segment=sleep')).items.some(x=>x.id===id))
 cookie=cc
 const view=await hit('api/rewards')
 assert(!view.includes('TEST PRIVATE'));assert.equal(JSON.parse(view).percent,10)
 assert.equal(JSON.parse(view).latest.stage,5)
 assert.equal(JSON.parse(await hit('api/history')).rows[0].net,304)
 cookie=ownerCookie
 cookie=cc
 const canceled=await postCRM('quote',{lines:[['0-0',1]],discount:0})
 await postCRM('submit',{id:canceled.id})
 cookie=ownerCookie
 await admin('crm',{id:canceled.id,cancel:true})
 await admin('sales',{id:canceled.id},409)
 console.log('CRM PASS')
}
{
 db.exec('SAVEPOINT gift_code')
 async function pass(status=200){
  const res=await worker.fetch(new Request('https://example.org/api/gift-pass',{method:'POST',headers:{cookie,origin:'https://example.org','X-Kaso-Form':'1'}}),env)
  assert.equal(res.status,status)
  return res.json()
 }
 cookie=clientCookie
 const giftHome=await hit('account')
 assert(giftHome.includes('id="showGift"'))
 const first=await pass()
 assert.match(first.code,/^[0-9]{6}$/)
 assert.equal(first.expires-first.now,180)
 assert.equal((await pass()).code,first.code)
 await admin('give',{code:first.code},403)
 cookie=ownerCookie
 await pass(409)
 db.exec('UPDATE gift_pass SET expires=0')
 await admin('give',{code:first.code},409)
 cookie=clientCookie
 const {code}=await pass()
 cookie=ownerCookie
 await admin('give',{code},403,'https://invalid.example')
 await admin('give',{code})
 await admin('give',{code},409)
 assert(await clientEvent())
 cookie=clientCookie
 await pass(409)
 assert(!(await hit('account')).includes('id="showGift"'))
 assert.equal(JSON.parse(await hit('api/gift-event')).issued,1)
 db.exec('ROLLBACK TO gift_code; RELEASE gift_code')
 cookie=ownerCookie
 console.log('Gift codes PASS')
}
const gift={...op,operation:crypto.randomUUID(),paid:4,action:'gift'}
await admin('bonus',gift)
assert.equal(await clientEvent(),gift.operation)
cookie=clientCookie
{
 // Purchases and a gift can share a timestamp and span multiple pages.
 let next=null,gifts=0
 const cursors=new Set()
 do{
  assert(!cursors.has(next))
  cursors.add(next)
  const page=JSON.parse(await hit('api/history'+(next?'?before='+encodeURIComponent(next):'')))
  gifts+=page.rows.filter(x=>x.kind==='gift').length
  next=page.next
 }while(next)
 assert.equal(gifts,1)
 console.log('Gift history PASS',cursors.size,'pages')
}
cookie=ownerCookie
assert.equal(JSON.parse(await hit('api/gift-event')).event,null)
await admin('bonus',{...gift,operation:crypto.randomUUID(),given:1,action:'remove'},409)
const list=await admin('clients?q=89123456789')
assert.equal(list.items.length,1);assert.equal(list.items[0].issued,1);assert(!('digest' in list.items[0]))
await admin('bonus',{...gift,operation:crypto.randomUUID(),given:1,action:'restore'})
assert.equal(await clientEvent(),null)
cookie=''
await hit('api/gift-event',null,401)
cookie=ownerCookie
await admin('bonus',{...gift,operation:crypto.randomUUID(),action:'remove'})
assert.equal((await admin('history?id='+customer)).length,7)
cookie=clientCookie;assert((await hit('account')).includes('Оплачено 3 из 4'))
console.log('Admin PASS')
const cutoff=Number(readFileSync('worker/recovery.mjs','utf8').match(/recoveryCutoff=(\d+)/)[1])
const pw=crypto.randomUUID()
async function reset(pass,confirm,status,origin='https://example.org'){
 const r=await worker.fetch(new Request('https://example.org/password-recovery',{method:'POST',headers:{cookie,origin,'X-Kaso-Recovery':'1'},body:new URLSearchParams({password:pass,confirm})}),env)
 assert.equal(r.status,status)
 if(status===200)cookie=r.headers.get('set-cookie').split(';')[0]
}
const clock=Date.now
Date.now=()=>1000*(cutoff+60)
db.prepare('update sessions set expires=?').run(cutoff+1209500)
assert(!(await hit('profile')).includes('id="change-password"'))
await reset(pw,pw,403)
cookie=ownerCookie
assert((await hit('profile')).includes('id="change-password"'))
await reset(pw,pw,403,'https://invalid.example')
await reset(pw,'invalid',400)
await reset(pw,pw,200)
assert(!(await hit('profile')).includes('id="change-password"'))
await hit('admin')
await reset(pw,pw,403)
cookie=ownerCookie;await hit('profile',null,303);await reset(pw,pw,403)
cookie=clientCookie;await hit('account')
cookie='';await hit('login',{email:account.phone,password:account.password},400)
await hit('login',{email:account.phone,password:pw});await hit('admin')
Date.now=clock
console.log('Recovery PASS')

{ const {key}=await admin('nfc',{action:'rotate'})
const uid='04AB12CD'
async function signal(payload,k=key,status=200){
 const r=await worker.fetch(new Request('https://example.org/api/dock',{method:'POST',headers:{authorization:'Bearer '+k},body:JSON.stringify(payload)}),env)
 assert.equal(r.status,status)
 return (await r.json()).result
}
assert.equal(await signal({type:'heartbeat'}),'online')
await admin('nfc',{action:'register',uid,name:'KASO'})
assert.equal(await signal({type:'scan',uid}),'ready')
assert.equal(await signal({type:'scan',uid}),'duplicate')
const state=await admin('nfc')
assert(!state.dock.digest&&state.dock.seen)
const credit={action:'credit',uid,client:customer,scan:state.scans[0].id}
await admin('nfc',credit)
await admin('nfc',credit,409)
await admin('nfc',{action:'block',uid})
db.exec('UPDATE scans SET created=created-5')
assert.equal(await signal({type:'scan',uid}),'blocked')
await admin('nfc',{...credit,scan:(await admin('nfc')).scans[0].id},409)
await admin('nfc',{action:'rotate'})
await signal({type:'heartbeat'},key,401)
cookie=clientCookie
await admin('nfc',null,403)
console.log('NFC PASS')

}
{
 cookie=''
 assert(!(await hit('login')).includes('href="/forgot"'))
 Object.assign(env,{SMSRU_API_ID:'mock',TURNSTILE_SECRET:'mock',TURNSTILE_SITE_KEY:'mock'})
 const resetPage=await hit('forgot')
 assert(resetPage.includes('Сменить пароль')&&resetPage.includes('id="smsCode"'))
 assert((await hit('login')).includes('href="/forgot"'))
 assert((await hit('login?next=/admin')).includes('href="/forgot"'))
 new Function(readFileSync('worker/sms.html','utf8').split('<script>')[1].split('</script>')[0])
 const sendReal=globalThis.fetch
 let code,deliveries=0
 globalThis.fetch=async (url,{body})=>{
  if(url.includes('siteverify'))return Response.json({success:body.get('response')==='valid',hostname:'example.org'})
  assert.equal(url,'https://sms.ru/sms/send')
  code=body.get('msg').match(/[0-9]{6}/)[0];deliveries++
  return Response.json({status:'OK',sms:{[body.get('to')]:{status:'OK'}}})
 }
 const phone='+79120004455',old=randomUUIDForTest(),password=randomUUIDForTest()
 function randomUUIDForTest(){return crypto.randomUUID()}
 async function sms(path,purpose,status=200,extra={}){
  const res=await worker.fetch(new Request('https://example.org/sms/'+path,{method:'POST',headers:{origin:'https://example.org','X-Kaso-Form':'1'},body:new URLSearchParams({phone,purpose,challenge:'valid',code,password,confirm:password,...extra})}),env)
  assert.equal(res.status,status,path+' '+purpose)
  if(res.headers.has('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
 }
 await hit('register',{phone,password},400)
 await sms('send','register',400,{challenge:'bad'})
 await sms('send','register')
 await sms('send','register',429)
 await sms('verify','reset',400)
 await sms('verify','register',200,{password:old,confirm:old})
 await hit('account')
 await sms('verify','register',400)
 const age=n=>db.prepare('UPDATE sms_requests SET created=created-?').run(n)
 age(61)
 await sms('send','reset')
 for(let i=0;i<5;i++)await sms('verify','reset',400,{code:code==='000000'?'111111':'000000'})
 await sms('verify','reset',400)
 age(61);await sms('send','reset');age(301)
 await sms('verify','reset',400)
 await sms('send','reset')
 await sms('verify','reset')
 await sms('verify','reset',400)
 await hit('account',null,303)
 await hit('login',{email:phone,password:old},400)
 await hit('login',{email:phone,password})
 assert.equal(deliveries,4)
 globalThis.fetch=sendReal
 console.log('SMS PASS')
}

