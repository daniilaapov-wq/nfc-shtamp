import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir,cpSync as copy} from 'node:fs';
mkdir('dist/server',{recursive:true});
copy('.openai','dist/.openai',{recursive:true,filter:f=>!f.includes('local')});
copy('drizzle','dist/drizzle',{recursive:true});
const games=read('worker/games.html','utf8').trim();
const menu=JSON.parse(read('worker/pages.json','utf8'))['/menu0'];
const catalog=Array.from(menu.split('const data=[')[1].split('];')[0].matchAll(/\[(?:null|\d+),'([^']+)',(\d+),(\d+),/g),m=>[null,m[1],+m[2],+m[3]]);
if(catalog.length!==15)throw Error('catalog');
const src=['pages','assets','web'].map(k=>'const '+k+'=JSON.parse('+JSON.stringify(bundle(k))+');').join('\n');
write('dist/server/index.js',src+'\n'+'const adminPage='+JSON.stringify(read('worker/admin.html','utf8'))+';\n'+read('worker/admin.mjs','utf8')+'\n'+'const recoveryPage='+JSON.stringify(read('worker/recovery.html','utf8'))+';\n'+read('worker/recovery.mjs','utf8')+'\n'+read('worker/rewards.mjs','utf8')+'\n'+read('worker/nfc.mjs','utf8')+'\n'+'const catalog='+JSON.stringify(catalog)+';\n'+read('worker/sales.mjs','utf8')+'\n'+read('worker/crm.mjs','utf8')+'\n'+'const smsUI='+JSON.stringify(read('worker/sms.html','utf8'))+';\n'+read('worker/sms.mjs','utf8')+'\n'+read('worker/gift-pass.mjs','utf8')+'\n'+read('worker/history.mjs','utf8')+'\n'+read('worker/main.mjs','utf8'));

function bundle(k){
 const raw=read('worker/'+k+'.json','utf8');
 if(k==='assets')return JSON.stringify({...JSON.parse(raw),'/photos/fasttap-white.png':read('worker/fasttap-white.png').toString('base64')});
 if(k==='web'){
  const files=JSON.parse(raw)
  for(const ext of ['css','js'])files['/map-lib/leaflet-1.9.4.'+ext]=read('worker/leaflet/leaflet.'+ext,'utf8')
  files['/map-lib/license.txt']=read('worker/leaflet/leaflet-license.txt','utf8')
  return JSON.stringify(files)
 }
 if(k!=='pages')return raw;
 const p=JSON.parse(raw);
 p['/map0']=p['/map0']
  .replace(/<main class="wrap">[\s\S]*?<\/main>/,()=>'<main class="wrap">'+read('worker/locations.html','utf8')+'</main>')
  .replace('</head>',()=>'<link rel="stylesheet" href="/map-lib/leaflet-1.9.4.css"><style>'+read('worker/locations.css','utf8')+'</style></head>')
 p['/notifications0']=p['/notifications0'].replace(/^<a class="row" href="\/map">.*Скоро открытие.*<\/a>$/m,'')

 const checkout=read('worker/checkout.js','utf8');
 const historyUI=read('worker/history.js','utf8')
 const historyStyle=read('worker/history.css','utf8')
 for(const name in p){
  p[name]=p[name].replace(/^ +\$\('#orders'\)\.innerHTML=state\.orders.*$/m,'')
  if(name==='/notifications0'||name==='/profile0'){
   p[name]=p[name]
    .replace(/<p class="card muted notifications-panel">[^<]*<\/p>/,'<div id="orders"></div>')
    .replace('История заказов</summary>','История покупок</summary>')
    .replace('</head>',()=>'<style>'+historyStyle+'</style></head>')
    .replace("if($('#settings')){",match=>';'+historyUI+'\n'+match)
   if(!p[name].includes('id="orders"')||!p[name].includes(historyUI))throw Error('Missing history mount: '+name)
  }
 }
 for(const name in p){
  const page=p[name],start=page.indexOf('function checkout(');
  if(start<0)continue;
  const end=page.indexOf('function cart()',start);
  if(end<0)throw Error('Missing cart in '+name);
  p[name]=page.slice(0,start)+checkout+read('worker/cart-points.js','utf8')+page.slice(end)
   .replace('<b>Итого</b><h2>','<b>Итого</b><h2 data-net>')
   .replace('\n}\nsheet.onclick=', '\n if(rows)pointsCart(total);\n}\nsheet.onclick=')
   .replace('checkout(+d.checkout);','createTicket(b);');
 }
 for(const name of ['/menu0','/offline-menu0','/account0','/account1','/account2','/account3'])p[name]=p[name].replace('</body>',()=>games+'</body>');
 const effect=read('worker/live.html','utf8')+read('worker/confetti.html','utf8').trim();
 for(const name in p)if(!/^\/(login|register|offline-menu)/.test(name))p[name]=p[name].replace('</body>',()=>effect+'</body>');
 for(const name in p)if(name.startsWith('/account'))p[name]=p[name].replace('<a class="bell"', '<button type="button" id="kPoints" aria-controls="kClub" aria-haspopup="dialog"><svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M10.9 2.8a1.22 1.22 0 0 1 2.2 0l2.8 5.57 6.14.91a1.22 1.22 0 0 1 .68 2.08l-4.45 4.35 1.05 6.1a1.22 1.22 0 0 1-1.77 1.29L12 20.18l-5.55 2.92a1.22 1.22 0 0 1-1.77-1.29l1.05-6.1-4.45-4.35a1.22 1.22 0 0 1 .68-2.08l6.14-.91Z" transform="translate(0 -0.8)"/></svg><span id="kAmount" aria-live="polite">…</span></button><a class="bell"').replace('</section>',()=>'</section>'+read('worker/wallet.html','utf8'));
 const finish=read('worker/finish.html','utf8')
 const splash='<div id="kLaunch" aria-hidden="true"><i></i><b></b></div><script>(()=>{const el=document.getElementById("kLaunch");if(document.documentElement.dataset.intro){el.dataset.show="";setTimeout(()=>el.remove(),980)}else el.remove()})()</script>'
 const icons={
  home:'M3 10 12 3l9 7v9a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2Z',
  menu:'M5 8h14l-2 13H7L5 8Zm-1 0h16M6 5l1-2h10l1 2M8 13h8',
  map:'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  profile:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0',
  notifications:'M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4ZM10 20q2 3 4 0',
  nfc:'M4 10l1-2 1 2 2 .4-1.5 1.5.4 2.1L5 13l-1.9 1 .4-2.1L2 10.4ZM11 8q4 4 0 8M14 5q7 7 0 14M17 2q10 10 0 20'
 }
 for(const k in p){
  p[k]=p[k].replace('</head>',()=>finish+`<style>
  .site-header .site-nav{flex-wrap:nowrap;column-gap:8px}
  .site-nav .brand-pair{display:flex;align-items:center;min-width:0;flex:0 1 205px}
  .site-nav .brand-pair .brand{width:39%;min-width:0;gap:0}
  .site-nav .brand .kaso-logo{width:100%;mask-size:contain;-webkit-mask-size:contain}
  .site-nav .partner-link{display:flex;align-items:center;width:55%;min-height:44px;margin-left:6%}
  .site-nav .partner{display:block;width:100%;padding-left:11%;box-sizing:border-box;border-left:1px solid #ffffff66;height:auto}
  .site-nav .partner-link:focus-visible{outline:2px solid #ffb6bf;outline-offset:2px;border-radius:4px}
  .site-nav .nav-actions{flex-shrink:0}
  @media(max-width:480px){.site-nav .brand-pair{max-width:48vw}.site-nav .brand-pair .brand{height:54px}}
  </style></head>`).replace(/(<a class="brand"[^>]*>\s*<span class="kaso-logo"[^>]*><\/span>\s*<\/a>)/,'<div class="brand-pair">$1<a class="partner-link" href="https://www.instagram.com/fasttapnfc_sochi?gwpx=cTl1YWY2cTJ1Z2o3&amp;utm_source=qr" target="_blank" rel="noopener noreferrer" aria-label="fasttap в Instagram"><img class="partner" src="/photos/fasttap-white.png" alt="fasttap"></a></div>').replace(/<body[^>]*>/,m=>m+splash)
   .replace(/(<svg [^>]*class="customer-icon customer-icon-(\w+)"[^>]*>)[\s\S]*?<\/svg>/g,(all,tag,key)=>icons[key]?tag+'<path d="'+icons[key]+'"/></svg>':all)
 }
 return JSON.stringify(p);
}
