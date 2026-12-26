const rewardNames=['Сироп','Альтернативное молоко','Увеличение объёма','Сэндвич','Напиток']
async function salesView(settings=true){
 const {config,rows}=await api('sales?id='+encodeURIComponent($('saleId').value))
 if(settings){
  const group=(id,labels,values,max)=>{
   put(id,'')
   labels.forEach((v,i)=>{
    const label=node('label',v),input=node('input','')
    Object.assign(input,{type:'number',min:0,max,value:values[i],required:true})
    label.append(input);$(id).append(label)
   })
  }
  group('tiers',['Start · 0+','Friend · 10+','Family · 30+','Legend · 60+'],config.rates,100)
  group('prices',rewardNames,config.prices,100000)
  $('cap').value=config.limit;$('terms').value=config.terms
 }
 put('salesList',rows.length?'':'Заказов нет')
 for(const s of rows){
  const box=node('article','')
  box.append(node('b','№ '+s.id+' · '+(s.total-s.discount)+' ₽'),node('small',s.phone+' · '+new Date(s.created*1000).toLocaleString('ru-RU')),node('p',s.items),node('p','Списать '+s.discount+' · Начислить '+s.earn))
  if(s.paid)box.append(node('strong','Оплачено'))
  else if(Date.now()>=(s.created+7200)*1000)box.append(node('small','Срок истёк'))
  else box.append(actionButton('Подтвердить оплату',async()=>{
   if(!window.confirm('Заказ '+s.id+' оплачен на '+(s.total-s.discount)+' ₽? Списать '+s.discount+' и начислить '+s.earn+' баллов?'))return
   await api('sales',{id:s.id});await salesView(false)
  }))
  $('salesList').append(box)
 }
}
$('findSale').onclick=()=>run(()=>salesView(false))
$('policy').onsubmit=e=>{
 e.preventDefault()
 const values=id=>Array.from($(id).querySelectorAll('input'),i=>+i.value)
 run(async()=>{
  await api('sales',{config:{limit:+$('cap').value,rates:values('tiers'),prices:values('prices'),terms:$('terms').value}})
  put('policyMsg','Настройки сохранены для новых заказов')
 })
}
$('chooseReward').onclick=()=>run(async()=>{
 const c=current
 const {config}=await api('sales')
 if(c!==current)return
 put('rewardsList','')
 rewardNames.forEach((name,i)=>{
  const price=config.prices[i]
  if(price)$('rewardsList').append(actionButton(name+' · '+price,()=>{
   $('qty').value=price;$('reason').value='Обмен · '+name
   $('points').requestSubmit($('points').querySelector('button[value="-1"]'))
  }))
 })
})
