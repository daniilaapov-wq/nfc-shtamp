function checkout(total,quote){
 const lines=Object.entries(state.cart);
 const text=['Заказ KASO',...lines.map(([k,n])=>{
  const [i,s]=k.split('-'),p=data[i];
  return '• '+p[1]+([0,1,2,6].includes(p[2])? (+s?' 0,4 л':' 0,3 л'):'')+' × '+n;
 }),'',...(quote?['Заказ № '+quote.id,'Скидка · '+money(quote.reduction),...(quote.pointsEnabled===false?[]:['Списать баллов · '+quote.discount,'Кешбэк · +'+quote.earn])]:[]),'Итого: '+money(total-(quote?.discount||0))].join('\n');
 sheet.innerHTML='<div class="spread"><h2>Заказ с собой</h2>'+close+'</div><div class="ticket"></div><button data-copy><svg aria-hidden="true" class="ki" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M8 8H20V21H8ZM4 16V3H15"/></svg> Скопировать заказ</button><a class="barista" target="_blank" rel="noopener noreferrer"><img src="/photos/sasha.jpg" alt=""><span><b>Бариста: Саша</b><small>@lildovzh</small></span><svg aria-hidden="true" class="ki" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M2 11 22 3 18 21 11 15 8 18 9 13 17 7 7 12Z"/></svg></a><a class="buy send-order" target="_blank" rel="noopener noreferrer">Открыть Telegram</a><p class="muted">При переходе в Telegram корзина очистится. Проверь заказ в чате и нажми «Отправить». Если текст не появился, вставь его из буфера обмена.</p><button data-edit>Изменить заказ</button>';
 sheet.scrollTop=0;
 const ticket=sheet.querySelector('.ticket');
 ticket.textContent=text;
 let transferred=false;
 if(quote){
  const direct=document.createElement('button')
  direct.className='buy';direct.textContent='Отправить в кофейню'
  ticket.after(direct)
  sheet.querySelector('.muted').textContent='Отправь заказ прямо в кофейню или выбери Telegram. Достаточно одного способа.'
  direct.onclick=async event=>{
   event.stopPropagation()
   if(transferred)return
   direct.disabled=true
   try{
    const r=await fetch('/api/submit',{method:'POST',headers:{'Content-Type':'application/json','X-Kaso-Form':'1'},body:JSON.stringify({id:quote.id})})
    const result=await r.json()
    if(!r.ok||!result.ok){direct.disabled=false;direct.textContent=result.error||'Повторить отправку';return}
    if(!transferred){
     transferred=true
     state.orders.unshift({id:quote?.id,time:Date.now(),total:total-quote.discount,lines,telegram:false})
     if(JSON.stringify(Object.entries(state.cart))===JSON.stringify(lines))state.cart={}
     save();count()
    }
    window.kasoTrack?.(quote.id,false)
    if(!direct.isConnected)return
    direct.textContent='Заказ отправлен ✓'
    for(const a of sheet.querySelectorAll('a'))a.remove()
    const note=sheet.querySelector('.muted');note.dataset.trackId=quote.id;note.setAttribute('role','status');note.textContent='№ '+quote.id+' · Отправлен';
    const edit=sheet.querySelector('[data-edit]')
    delete edit.dataset.edit;edit.dataset.close='';edit.textContent='Вернуться в меню'
   }catch{direct.disabled=false;direct.textContent='Проверить отправку ещё раз'}
  }
 }

 for(const a of sheet.querySelectorAll('a')){
  a.href='https://t.me/lildovzh?text='+encodeURIComponent(text);
  a.onclick=event=>{
   if(transferred||event.defaultPrevented)return;
   transferred=true;
   if(quote){ticket.nextElementSibling?.remove();window.kasoTrack?.(quote.id,true);sheet.querySelector('.muted').dataset.trackId=quote.id}
   state.orders.unshift({id:quote?.id,time:Date.now(),total:total-(quote?.discount||0),lines,telegram:true});
   state.cart={};
   save();count();
   const edit=sheet.querySelector('[data-edit]');
   delete edit.dataset.edit;
   edit.dataset.close='';
   edit.textContent='Вернуться в меню';
   sheet.querySelector('.muted').textContent='Корзина очищена. Проверь заказ в Telegram и нажми «Отправить». Если текст не появился, скопируй его выше.';
  };
 }
 const copy=sheet.querySelector('[data-copy]');
 copy.onclick=async()=>{
  try{await navigator.clipboard.writeText(text);copy.textContent='Заказ скопирован'}
  catch{
   const sel=getSelection(),range=document.createRange();range.selectNodeContents(ticket);sel.removeAllRanges();sel.addRange(range);
   let ok=false;try{ok=document.execCommand('copy')}catch{}
   copy.textContent=ok?'Заказ скопирован':'Текст выделен — нажми «Скопировать»';
  }
 };
}
