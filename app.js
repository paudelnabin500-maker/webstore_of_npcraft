require("dotenv").config();
const express=require("express"),helmet=require("helmet"),cp=require("cookie-parser"),jwt=require("jsonwebtoken"),crypto=require("crypto"),{createClient}=require("@libsql/client");
const E=process.env,PROD=E.NODE_ENV==="production"||!!E.VERCEL;
const BASE=E.BASE_URL||(E.VERCEL_PROJECT_PRODUCTION_URL?"https://"+E.VERCEL_PROJECT_PRODUCTION_URL:"http://localhost:"+(E.PORT||3000));
if(!E.JWT_SECRET||E.JWT_SECRET.length<32||!E.ADMIN_EMAIL||!E.ADMIN_PASSWORD)throw new Error("Set JWT_SECRET (32+ chars), ADMIN_EMAIL and ADMIN_PASSWORD");
const RATE={INR:+E.RATE_INR||88,NPR:+E.RATE_NPR||140};
const METHODS={"eSewa":"NPR","Khalti":"NPR","IME Pay":"NPR","Fonepay QR (any bank app)":"NPR","ConnectIPS / Bank transfer":"NPR",
"UPI (GPay, PhonePe, Paytm, BHIM)":"INR","Cards, Netbanking, Wallets (Razorpay)":"INR","Paytm Wallet":"INR","NEFT / IMPS / RTGS":"INR"};
const GW=["eSewa","Khalti"],SW=["Paper","Vanilla","Fabric","Forge","NeoForge","Bedrock"],RG=["Mumbai","Singapore","Frankfurt","New York","Los Angeles"];
const KH=E.KHALTI_BASE||"https://dev.khalti.com/api/v2/epayment/";
const ESECRET=E.ESEWA_SECRET||(PROD?"":"8gBm/:&EnhH.1/q"); // eSewa public sandbox secret, only used outside production
const h=s=>crypto.createHash("sha256").update(String(s)).digest();
const same=(a,b)=>crypto.timingSafeEqual(h(a),h(b));

const db=createClient({url:E.TURSO_URL||"file:local.db",authToken:E.TURSO_TOKEN||undefined});
const Q=async(sql,args=[])=>(await db.execute({sql,args})).rows.map(r=>Object.assign({},r));
const X=(sql,args=[])=>db.execute({sql,args});
const DEF=[["Starter",4,"10 slots",["2 GB RAM","10 player slots","20 GB NVMe","Daily backups"],0],
 ["Builder",8,"30 slots",["4 GB RAM","30 player slots","40 GB NVMe","Modpack installer"],0],
 ["Survival",15,"60 slots",["8 GB RAM","60 player slots","80 GB NVMe","Priority support","Free subdomain"],1],
 ["Network",28,"150 slots",["16 GB RAM","150 player slots","160 GB NVMe","Dedicated IP","Proxy / BungeeCord ready"],0]];
let ready;
const init=()=>ready||(ready=(async()=>{
 await db.executeMultiple(`CREATE TABLE IF NOT EXISTS plans(id TEXT PRIMARY KEY,n TEXT,m REAL,s TEXT,f TEXT,o INT,t TEXT,d REAL,b TEXT,active INT,popular INT);
 CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,name TEXT,email TEXT,plan TEXT,billing TEXT,price TEXT,software TEXT,region TEXT,method TEXT,cur TEXT,amt TEXT,txn TEXT,status TEXT,pidx TEXT,ts INT);
 CREATE UNIQUE INDEX IF NOT EXISTS ux_txn ON orders(txn) WHERE txn!='';
 CREATE TABLE IF NOT EXISTS fails(ip TEXT,ts INT);`);
 if(!Number((await Q("SELECT COUNT(*) c FROM plans"))[0].c))
  await db.batch(DEF.map((p,i)=>({sql:"INSERT INTO plans VALUES(?,?,?,?,?,?,?,?,?,?,?)",args:["p"+i+"default",p[0],p[1],p[2],JSON.stringify(p[3]),i,"Minecraft",20,"POPULAR",1,p[4]]})),"write");
})().catch(e=>{ready=null;throw e}));
const pj=p=>({id:p.id,n:p.n,m:p.m,s:p.s,f:JSON.parse(p.f),o:p.o,t:p.t,d:p.d,b:p.b,on:!!p.active,pop:!!p.popular});
const sign=m=>crypto.createHmac("sha256",ESECRET).update(m).digest("base64");
const str=x=>typeof x==="string"?x.trim():"";
const w=f=>(q,r,n)=>Promise.resolve(f(q,r,n)).catch(n);

const app=express();app.set("trust proxy",1);
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'","'unsafe-inline'"],styleSrc:["'self'","'unsafe-inline'"],
 imgSrc:["'self'","data:"],connectSrc:["'self'"],objectSrc:["'none'"],baseUri:["'self'"],frameAncestors:["'none'"],
 formAction:["'self'","https://rc-epay.esewa.com.np","https://epay.esewa.com.np"],upgradeInsecureRequests:PROD?[]:null}}}));
app.use(express.json({limit:"20kb"}));app.use(cp());
app.use("/api",w(async(q,r,n)=>{await init();n()}));
const xr=(q,r,n)=>q.get("x-requested-with")==="fetch"?n():r.status(403).json({error:"Bad request"});
const isAdmin=q=>{try{jwt.verify(q.cookies.tok,E.JWT_SECRET);return true}catch{return false}};
const auth=(q,r,n)=>isAdmin(q)?n():r.status(401).json({error:"Unauthorized"});

app.post("/api/login",xr,w(async(q,r)=>{
 const n=(await Q("SELECT COUNT(*) c FROM fails WHERE ip=? AND ts>?",[q.ip,Date.now()-9e5]))[0].c;
 if(n>=10)return r.status(429).json({error:"Too many attempts. Try again in 15 minutes."});
 const b=q.body||{};
 const ok=typeof b.email==="string"&&typeof b.password==="string"&&same(b.email.toLowerCase(),E.ADMIN_EMAIL.toLowerCase())&same(b.password,E.ADMIN_PASSWORD);
 if(!ok){await X("INSERT INTO fails VALUES(?,?)",[q.ip,Date.now()]);return r.status(401).json({error:"Invalid login"})}
 r.cookie("tok",jwt.sign({a:1},E.JWT_SECRET,{expiresIn:"8h"}),{httpOnly:true,sameSite:"strict",secure:PROD,maxAge:8*3600*1000});r.json({ok:true});
}));
app.post("/api/logout",xr,(q,r)=>{r.clearCookie("tok");r.json({ok:true})});
app.get("/api/me",(q,r)=>r.json({admin:isAdmin(q)}));

app.get("/api/plans",w(async(q,r)=>r.json((await Q("SELECT * FROM plans WHERE active=1 ORDER BY o")).map(pj))));
app.get("/api/plans/all",auth,w(async(q,r)=>r.json((await Q("SELECT * FROM plans ORDER BY o")).map(pj))));
app.put("/api/admin/plans/:id",auth,xr,w(async(q,r)=>{
 const b=q.body||{},id=q.params.id,f=Array.isArray(b.f)?b.f.map(x=>String(x).trim()).filter(Boolean):[];
 if(!/^[a-z0-9]{3,40}$/.test(id)||typeof b.n!=="string"||b.n.trim().length<2||b.n.trim().length>30||!(+b.m>=0&&+b.m<=10000)||f.length<1||f.length>10||f.some(x=>x.length>60))return r.status(400).json({error:"Invalid plan"});
 await X("INSERT OR REPLACE INTO plans VALUES(?,?,?,?,?,?,?,?,?,?,?)",[id,b.n.trim(),+b.m,String(b.s||"").slice(0,30),JSON.stringify(f),parseInt(b.o)||0,String(b.t||"Minecraft").slice(0,24),Math.min(90,Math.max(0,+b.d||0)),String(b.b||"POPULAR").slice(0,16),b.on===false?0:1,b.pop?1:0]);
 r.json({ok:true});
}));
app.delete("/api/admin/plans/:id",auth,xr,w(async(q,r)=>{await X("DELETE FROM plans WHERE id=?",[q.params.id]);r.json({ok:true})}));
app.get("/api/admin/orders",auth,w(async(q,r)=>r.json(await Q("SELECT * FROM orders ORDER BY ts DESC LIMIT 1000"))));

// Price and amount are ALWAYS computed here from the database, never trusted from the browser.
app.post("/api/orders",xr,w(async(q,r)=>{
 const b=q.body||{},name=str(b.name),email=str(b.email).toLowerCase(),plan=(await Q("SELECT * FROM plans WHERE n=? AND active=1",[str(b.plan)]))[0];
 if(!/^[\p{L}\p{N} .'-]{2,60}$/u.test(name)||email.length>100||!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(email)||!plan||!METHODS[b.method]||!SW.includes(b.software)||!RG.includes(b.region)||!["Monthly","Yearly"].includes(b.billing))return r.status(400).json({error:"Invalid order"});
 const gw=GW.includes(b.method),txn=gw?"":str(b.txn);
 if(!gw&&!/^[A-Za-z0-9_\/-]{4,40}$/.test(txn))return r.status(400).json({error:"Invalid transaction ID"});
 if(Number((await Q("SELECT COUNT(*) c FROM orders WHERE (email=? OR name=?) AND ts>?",[email,name,Date.now()-36e5]))[0].c)>=5)return r.status(429).json({error:"Too many orders. Try again later."});
 const cur=METHODS[b.method],y=b.billing==="Yearly",d=Math.min(90,Math.max(0,plan.d==null?20:plan.d));
 const price=(y?plan.m*(1-d/100):plan.m).toFixed(2),amt=(+price*(y?12:1)*RATE[cur]).toFixed(2),id=crypto.randomUUID();
 try{await X("INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",[id,name,email,plan.n,b.billing,price,b.software,b.region,b.method,cur,amt,txn,gw?"Awaiting payment":"Pending verification","",Date.now()]);r.json({id})}
 catch(e){if(/UNIQUE/i.test(String(e.message)))return r.status(409).json({error:"This transaction ID was already used"});throw e}
}));

const getOrder=async(id,m)=>(await Q("SELECT * FROM orders WHERE id=? AND method=? AND status='Awaiting payment'",[String(id),m]))[0];
app.post("/api/pay/khalti/start",xr,w(async(q,r)=>{
 const o=await getOrder((q.body||{}).orderId,"Khalti");if(!o||!E.KHALTI_SECRET)return r.status(400).json({error:"Unavailable"});
 const j=await(await fetch(KH+"initiate/",{method:"POST",headers:{Authorization:"Key "+E.KHALTI_SECRET,"Content-Type":"application/json"},
  body:JSON.stringify({return_url:BASE+"/api/pay/khalti/return",website_url:BASE,amount:Math.round(+o.amt*100),purchase_order_id:o.id,purchase_order_name:o.plan+" hosting"})})).json();
 if(!j.pidx||!j.payment_url)return r.status(502).json({error:"Gateway error"});
 await X("UPDATE orders SET pidx=? WHERE id=?",[j.pidx,o.id]);r.json({url:j.payment_url});
}));
app.get("/api/pay/khalti/return",w(async(q,r)=>{
 let ok=false;
 try{const o=(await Q("SELECT * FROM orders WHERE id=? AND method='Khalti'",[String(q.query.purchase_order_id)]))[0];
  if(o&&o.pidx&&o.pidx===q.query.pidx){
   const j=await(await fetch(KH+"lookup/",{method:"POST",headers:{Authorization:"Key "+E.KHALTI_SECRET,"Content-Type":"application/json"},body:JSON.stringify({pidx:o.pidx})})).json();
   if(j.status==="Completed"&&j.total_amount===Math.round(+o.amt*100)){await X("UPDATE orders SET status='Paid',txn=? WHERE id=?",[String(j.transaction_id||"").slice(0,40),o.id]);ok=true}}
 }catch(e){}
 r.redirect("/?paid="+(ok?1:0));
}));
app.post("/api/pay/esewa/start",xr,w(async(q,r)=>{
 const o=await getOrder((q.body||{}).orderId,"eSewa");if(!o||!ESECRET)return r.status(400).json({error:"Unavailable"});
 const f={amount:o.amt,tax_amount:"0",total_amount:o.amt,transaction_uuid:o.id,product_code:E.ESEWA_CODE||"EPAYTEST",product_service_charge:"0",product_delivery_charge:"0",
  success_url:BASE+"/api/pay/esewa/success",failure_url:BASE+"/?paid=0",signed_field_names:"total_amount,transaction_uuid,product_code"};
 f.signature=sign(`total_amount=${f.total_amount},transaction_uuid=${f.transaction_uuid},product_code=${f.product_code}`);
 r.json({action:E.ESEWA_URL||"https://rc-epay.esewa.com.np/api/epay/main/v2/form",fields:f});
}));
app.get("/api/pay/esewa/success",w(async(q,r)=>{
 let ok=false;
 try{const d=JSON.parse(Buffer.from(String(q.query.data),"base64").toString()),names=String(d.signed_field_names).split(",");
  const o=(await Q("SELECT * FROM orders WHERE id=? AND method='eSewa'",[String(d.transaction_uuid)]))[0];
  if(o&&same(sign(names.map(n=>n+"="+d[n]).join(",")),String(d.signature))&&d.status==="COMPLETE"&&parseFloat(String(d.total_amount).replace(/,/g,""))===parseFloat(o.amt)){
   await X("UPDATE orders SET status='Paid',txn=? WHERE id=?",[String(d.transaction_code||"").slice(0,40),o.id]);ok=true}
 }catch(e){}
 r.redirect("/?paid="+(ok?1:0));
}));
app.use((e,q,r,n)=>{console.error(e);r.status(500).json({error:"Server error"})});
module.exports=app;
