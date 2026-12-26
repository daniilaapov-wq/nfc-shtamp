const recoveryCutoff=1797100415;
const recoveryEnd=recoveryCutoff+86400;
const eligible=(id,expires,now)=>id===ownerId&&now<recoveryEnd&&expires>now&&expires<=recoveryCutoff+1209600;
async function recover(req,url,env,q,token,now){
 const fail=(error,status=403)=>Response.json({error},{status,headers:noStore});
 if(req.method!=='POST'||!token||req.headers.get('X-Kaso-Recovery')!=='1'||![url.origin,'https://kaso-coffee-nfc.feistybowl64.chatgpt.site'].includes(req.headers.get('origin')))return fail('Доступ закрыт.');
 const session=await q('SELECT customer,expires FROM sessions WHERE token=?',token).first();
 if(!session||!eligible(session.customer,session.expires,now))return fail('Восстановление для этого сеанса недоступно.');
 const form=await req.formData(),pw=form.get('password');
 if(typeof pw!=='string'||pw.trim().length<12||pw.length>256||pw!==form.get('confirm'))return fail('Пароли должны совпадать и содержать от 12 до 256 символов.',400);
 const salt=random(),cookie=random(),hash=await digest(pw,salt),next=await sha(cookie);
 const r=await env.DB.batch([
  q('UPDATE customers SET salt=?,digest=? WHERE id=? AND EXISTS (SELECT 1 FROM sessions WHERE token=? AND customer=? AND expires>? AND expires<=?)',salt,hash,ownerId,token,ownerId,now,recoveryCutoff+1209600),
  q('DELETE FROM sessions WHERE customer=? AND EXISTS (SELECT 1 FROM customers WHERE id=? AND salt=?)',ownerId,ownerId,salt),
  q('INSERT INTO sessions (token,customer,expires) SELECT ?,id,? FROM customers WHERE id=? AND salt=?',next,Math.max(now,recoveryCutoff+1)+1209600,ownerId,salt)
 ]);
 if(!r[2].meta.changes)return fail('Сеанс уже завершён.');
 return Response.json({ok:true},{headers:{...noStore,'Set-Cookie':'kaso_sid='+cookie+'; Path=/; Max-Age=1209600; Secure; HttpOnly; SameSite=Lax'}})
}
