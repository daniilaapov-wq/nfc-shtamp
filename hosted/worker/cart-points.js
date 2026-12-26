function pointsCart(original){
 const btn=sheet.querySelector('[data-checkout]')
 if(!btn)return
 const panel=document.createElement('div')
 panel.style.cssText='padding:14px;border:1px solid #77434b;border-radius:16px;background:#35171e;margin:12px 0'
 const sum=sheet.querySelector('[data-net]')
 btn.before(panel)
 panel.classList.add('kFetching');panel.setAttribute('aria-busy','true')
 panel.textContent='Считаем итог…'
 btn.disabled=true
 fetch('/api/rewards',{cache:'no-store'}).then(r=>r.json()).then(data=>{
  const {balance,config,rate}=data
  const reduction=Math.floor(original*data.percent/100)
  const total=original-reduction
  btn.dataset.net=total
  if(!config.pointsEnabled){
   if(reduction)panel.textContent='Скидка '+money(reduction)
   else panel.remove()
   if(sum)sum.textContent=money(total)
   btn.textContent='Оформить за '+money(total)
   btn.disabled=false
   return
  }
  const max=Math.min(balance,Math.floor(total*config.limit/100))
  panel.innerHTML='<label style="display:flex;align-items:center;justify-content:space-between;font-weight:bold">Списать '+max+' баллов<input style="width:24px;height:24px;accent-color:#e3917e" type="checkbox" '+(max?'':'disabled')+'></label><small>Доступно '+balance+' · до '+config.limit+'% заказа</small><p style="margin:8px 0;color:#ffddad"></p>'
  const input=panel.querySelector('input')
  input.onchange=()=>{
   const d=input.checked?max:0
   btn.dataset.discount=d
   if(sum)sum.textContent=money(total-d)
   panel.querySelector('p').textContent=(reduction?'Скидка '+money(reduction)+' · ':'')+(d?'Баллы −'+money(d)+' · ':'')+'Кешбэк '+rate+'% · +'+Math.floor((total-d)*rate/100)
   btn.textContent='Оформить за '+money(total-d)
  }
  input.onchange();btn.disabled=false
 }).catch(()=>{panel.textContent='Баллы временно недоступны';btn.disabled=false;btn.dataset.offline='1'}).finally(()=>{panel.classList.remove('kFetching');panel.removeAttribute('aria-busy')})
}
async function createTicket(btn){
 const total=+btn.dataset.checkout
 if(btn.dataset.offline){if(confirm('Нет связи с программой лояльности. Оформить без списания и кешбэка?'))checkout(total);return}
 btn.disabled=true
 const lines=JSON.stringify(Object.entries(state.cart))
 try{
  const res=await fetch('/api/quote',{method:'POST',headers:{'Content-Type':'application/json','X-Kaso-Form':'1'},body:JSON.stringify({lines:JSON.parse(lines),discount:+btn.dataset.discount||0})})
  const quote=await res.json()
  if(!res.ok)throw Error(quote.error)
  if(quote.total!==+btn.dataset.net)throw Error('Обнови меню')
  if(btn.isConnected&&sheet.open&&lines===JSON.stringify(Object.entries(state.cart)))checkout(quote.total,quote)
 }catch(e){btn.textContent=e.message||'Попробовать ещё раз'}
 finally{btn.disabled=false}
}
