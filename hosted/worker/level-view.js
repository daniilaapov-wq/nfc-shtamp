const {tier,orders,config,rate}=data
const names=['Start','Friend','Family','Legend'],steps=[0,10,30,60]
const color=['#772337','#24585b','#49377a','#855321'][tier]
const rank='KASO '+names[tier]+' · '+rate+'%'
const next=steps[tier+1]
el('kRank').textContent=rank
el('kCash').textContent=n+' '+unit
el('kProgress').max=next||60
el('kProgress').value=orders
el('kNext').textContent='Оплачено заказов · '+orders+(next?' · До '+names[tier+1]+' ещё '+(next-orders):' · Высший уровень')
el('kRules').textContent='1 балл = 1 ₽. Списывай до '+config.limit+'% заказа. Кешбэк — с суммы после скидки, округление вниз.'
el('kTerms').textContent=config.terms
const paint=()=>{
 const level=document.querySelector('#bonus .level')
 for(const box of [el('kClub').querySelector('[data-card]'),level])if(box){
  box.dataset.tier=tier;box.style.setProperty('--tier','linear-gradient(120deg,'+color+',#28141c)')
 }
 if(level)level.querySelector('h2').textContent=rank
}
paint()
function list(id,labels,values,suffix){
 el(id).replaceChildren()
 labels.forEach((v,i)=>{
  if(id==='kPrices'&&!values[i])return
  const row=make('article',v);row.append(make('b',values[i]+suffix));el(id).append(row)
 })
}
list('kRates',names.map((v,i)=>v+' · от '+steps[i]),config.rates,'%')
list('kPrices',['Сироп','Альтернативное молоко','Увеличение объёма','Сэндвич','Напиток'],config.prices,' Б')
if(el('kAmount').dataset.n!==undefined&&n>+el('kAmount').dataset.n&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
 el('kPoints').animate?.([{transform:'scale(1)'},{transform:'scale(1.12)',boxShadow:'0 0 22px #ffc26688'},{transform:'scale(1)'}],{duration:560})
el('kAmount').dataset.n=n
