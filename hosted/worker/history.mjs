async function purchaseHistory(q,user,url){
 const cursor=url.searchParams.get('before')
 const reply=(data,status=200)=>Response.json(data,{status,headers:noStore})
 if(!user)return reply({},401)
 if(cursor!==null&&!/^\d{1,12}:\d:\d{1,16}$/.test(cursor))return reply({},400)
 const args=cursor?cursor.split(':').map(Number):[]
 // All three sources are scoped to the current session. A quote alone isn't an order.
 const rows=(await q(`SELECT * FROM (
   SELECT coalesce(paid,created) AS at, 3 AS source,rowid AS seq,id,items,total-discount AS net,
          stage,paid,created,discount,earn,'order' AS kind,0 AS amount
   FROM sales WHERE client=? AND (stage>0 OR paid IS NOT NULL)
   UNION ALL
   SELECT created,2,rowid,NULL,NULL,NULL,NULL,NULL,created,NULL,NULL,action,1
   FROM bonus_log WHERE client=? AND action IN ('add','remove','gift','restore')
   UNION ALL
   SELECT used,1,rowid,NULL,NULL,NULL,NULL,NULL,used,NULL,NULL,'add',amount
   FROM stamps WHERE customer=? AND used IS NOT NULL
 ) ${cursor?'WHERE (at,source,seq)<(?,?,?)':''}
 ORDER BY at DESC,source DESC,seq DESC LIMIT 21`,user.id,user.id,user.id,...args).all()).results
 const end=rows[19]
 const next=rows.length>20?[end.at,end.source,end.seq].join(':'):null
 return reply({next,rows:rows.slice(0,20).map(({seq,source,...entry})=>entry)})
}
