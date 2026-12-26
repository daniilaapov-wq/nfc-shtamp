(()=>{
 const host=document.getElementById('orders')
 if(!host)return
 const detail=host.closest('details')
 const make=(tag,text,cls)=>{
  const el=document.createElement(tag)
  el.textContent=text
  if(cls)el.className=cls
  return el
 }
 const list=make('div','','history-list'),status=make('p','','history-note')
 const more=make('button','Показать ещё','history-more')
 const archive=make('details','','history-local')
 more.type='button';more.hidden=true;archive.hidden=true
 status.setAttribute('role','status')
 host.replaceChildren(list,status,more,archive)
 const stages=['','Отправлен','Принят','Готовится','Готов к выдаче','Выдан','Отменён']
 const date=t=>new Date(t*1000).toLocaleString('ru-RU',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
 const money=n=>n.toLocaleString('ru-RU')+' ₽'
 const titles={add:'Начислен штамп',remove:'Отмена штампа',gift:'Напиток в подарок',restore:'Отмена выдачи подарка'}
 function item(row){
  const box=make('article','','history-entry'),top=make('div','','history-top')
  const sale=row.kind==='order'
  const title=sale?(row.paid?'Оплачено':stages[row.stage]):titles[row.kind]
  const value=sale?money(row.net):row.kind==='add'?'+'+row.amount:row.kind==='remove'?'−1':row.kind==='gift'?'Выдан':'Возвращён'
  top.append(make('strong',title),make('strong',value))
  box.append(top,make('small',date(row.at)+(sale?' · № '+row.id:'')))
  if(sale){
   box.append(make('p',row.items))
   const extra=[]
   if(row.paid&&row.discount)extra.push('Списано баллов · '+row.discount)
   if(row.paid&&row.earn)extra.push('Кешбэк · +'+row.earn)
   if(extra.length)box.append(make('small',extra.join('  /  ')))
  }
  return box
 }
 let entries=[],next=null,request=0
 function localArchive(){
  archive.hidden=true
  archive.replaceChildren(make('summary','Сохранено на этом устройстве'),make('p','Записи из браузера без подтверждения оплаты.'))
  const saved=Array.isArray(state.orders)?state.orders:[]
  const known=entries.filter(o=>o.kind==='order')
  for(const old of saved){
   if(!old||!Number.isFinite(old.total)||!Number.isFinite(old.time)||!Array.isArray(old.lines))continue
   const items=old.lines.map(pair=>{
    if(!Array.isArray(pair))return ''
    const [key,count]=pair,[index,size]=String(key).split('-'),p=data[index]
    if(!Array.isArray(p)||!Number.isInteger(count))return ''
    return p[1]+([0,1,2,6].includes(p[2])?(size==='1'?' 0,4 л':' 0,3 л'):'')+' × '+count
   }).filter(Boolean).join(', ')
   const match=known.findIndex(o=>old.id?o.id===old.id:o.net===old.total&&o.items===items&&Math.abs(o.created-old.time/1000)<7200)
   if(match!==-1){known.splice(match,1);continue}
   const card=item({kind:'order',stage:0,net:old.total,items,at:old.time/1000,id:old.id})
   card.querySelector('strong').textContent=old.telegram?'Переход в Telegram':'Заказ на устройстве'
   if(!old.id)card.querySelector('small').textContent=date(old.time/1000)
   archive.append(card);archive.hidden=false
  }
  if(!archive.hidden&&!entries.length)archive.open=true
 }
 async function load(append=false){
  const id=++request
  const path='/api/history'+(append&&next?'?before='+encodeURIComponent(next):'')
  more.disabled=true;status.textContent='Загружаем историю…'
  try{
   const res=await fetch(path,{cache:'no-store'})
   if(res.status===401){location.replace('/login');return}
   if(!res.ok)throw Error()
   const page=await res.json()
   if(id!==request)return
   if(!append){entries=[];list.replaceChildren()}
   entries.push(...page.rows)
   list.append(...page.rows.map(item))
   next=page.next
   more.hidden=!next;more.textContent='Показать ещё'
   localArchive()
   status.textContent=entries.length?'':archive.hidden?'Здесь появятся заказы, штампы и подарки.':'В аккаунте пока нет записей.'
  }catch{
   if(id!==request)return
   status.textContent='Не удалось обновить историю.'
   more.hidden=false;more.textContent='Повторить'
   localArchive()
  }finally{if(id===request)more.disabled=false}
 }
 more.onclick=()=>load(!!next)
 const refresh=()=>{if(!document.hidden&&(!detail||detail.open))load()}
 detail?.addEventListener('toggle',refresh)
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()})
 document.addEventListener('visibilitychange',refresh)
 let snapshot
 window.addEventListener('kaso-history-change',e=>{
  if(snapshot!==undefined&&snapshot!==e.detail)refresh()
  snapshot=e.detail
 })
 refresh()
})();
