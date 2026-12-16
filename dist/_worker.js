const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
const cookie=(name,value,age)=>`${name}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;
const clearCookie=name=>`${name}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
const random=(n=32)=>{const b=new Uint8Array(n);crypto.getRandomValues(b);return [...b].map(x=>x.toString(16).padStart(2,'0')).join('')};
const hash=async s=>{const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')};
const passwordHash=async p=>{const salt=random(16),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:Uint8Array.from(salt.match(/../g).map(x=>parseInt(x,16))),iterations:180000,hash:'SHA-256'},key,256);return `${salt}:${[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('')}`};
const verifyPassword=async(p,s)=>{const [salt,want]=s.split(':');const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:Uint8Array.from(salt.match(/../g).map(x=>parseInt(x,16))),iterations:180000,hash:'SHA-256'},key,256);const got=[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('');return got===want};
const body=async req=>{if(!req.headers.get('content-type')?.includes('application/json'))throw Error('JSON request required');return req.json()};
const emailOk=s=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
async function sendEmail(env,to,subject,html){if(!env.RESEND_API_KEY||!env.FROM_EMAIL)return false;const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({from:env.FROM_EMAIL,to:[to],subject,html})});return r.ok}
async function admin(req,env){const token=(req.headers.get('cookie')||'').match(/ff_admin=([^;]+)/)?.[1];if(!token)return null;return await env.DB.prepare('SELECT a.id,a.email FROM admin_sessions s JOIN admins a ON a.id=s.admin_id WHERE s.token_hash=? AND s.expires_at>?').bind(await hash(token),new Date().toISOString()).first()}
async function trackSession(req,env,id){const token=(req.headers.get('cookie')||'').match(/ff_track=([^;]+)/)?.[1];if(!token)return false;return !!await env.DB.prepare('SELECT request_id FROM track_sessions WHERE token_hash=? AND request_id=? AND expires_at>?').bind(await hash(token),id,new Date().toISOString()).first()}
const validStatuses=['Pending','In Progress','Completed','Rejected'];
export default {async fetch(req,env){
 const url=new URL(req.url),path=url.pathname,method=req.method;
 if(path.startsWith('/api/')){
 try{
 if(method==='POST'&&path==='/api/requests'){
 const d=await body(req);const playerName=String(d.playerName||'').trim(),uid=String(d.uid||'').trim(),region=String(d.region||''),category=String(d.category||''),contactEmail=String(d.contactEmail||'').trim().toLowerCase(),registeredEmail=String(d.registeredEmail||'').trim().toLowerCase(),description=String(d.description||'').trim(),additionalInfo=String(d.additionalInfo||'').trim();
 const cats=['Account Hacked','Lost Account Access','Account Login Problem','Email Change Problem','Facebook Login Problem','Google Login Problem','Account Recovery','Other Issues'];
 if(playerName.length<2||playerName.length>60||!/^[0-9]{5,20}$/.test(uid)||!region||!cats.includes(category)||!emailOk(contactEmail)||registeredEmail&&!emailOk(registeredEmail)||description.length<20||description.length>4000||additionalInfo.length>2000)return json({error:'Please check the required fields and try again.'},400);
 if(/password|otp|one.time.password|recovery code|login credential/i.test(description+' '+additionalInfo))return json({error:'For your safety, do not submit passwords, OTPs, recovery codes or login credentials.'},400);
 const now=new Date(),day=now.toISOString().slice(0,10).replaceAll('-','');
 const seqRow=await env.DB.prepare("INSERT INTO request_sequences(day,sequence) VALUES(?,1) ON CONFLICT(day) DO UPDATE SET sequence=sequence+1 RETURNING sequence").bind(day).first();
 const requestId=`FF-${day}-${String(seqRow.sequence).padStart(3,'0')}`;
 const deadline=new Date(now.getTime()+15*60*1000).toISOString(),userId=crypto.randomUUID();
 await env.DB.batch([
 env.DB.prepare('INSERT INTO users(id,name,email,created_at) VALUES(?,?,?,?)').bind(userId,playerName,contactEmail,now.toISOString()),
 env.DB.prepare(`INSERT INTO support_requests(request_id,user_id,player_name,uid,region,category,registered_email,contact_email,description,additional_info,status,admin_response,internal_notes,created_at,updated_at,response_deadline) VALUES(?,?,?,?,?,?,?,?,?,?, 'Pending','','',?,?,?)`).bind(requestId,userId,playerName,uid,region,category,registeredEmail,contactEmail,description,additionalInfo,now.toISOString(),now.toISOString(),deadline),
 env.DB.prepare('INSERT INTO request_history(request_id,previous_status,new_status,changed_by,timestamp) VALUES(?,?,?,?,?)').bind(requestId,'','Pending','System',now.toISOString())
 ]);
 await sendEmail(env,contactEmail,'Your player support request was received',`<p>Your request <b>${requestId}</b> has been received.</p><p>Status: Pending. Estimated response window: 15 minutes.</p><p>Never share your password, OTP or recovery codes.</p>`);
 return json({requestId,responseDeadline:deadline,createdAt:now.toISOString()},201);
 }
 if(method==='POST'&&path==='/api/track/request-code'){
 const d=await body(req),id=String(d.requestId||'').trim().toUpperCase(),email=String(d.email||'').trim().toLowerCase();if(!emailOk(email))return json({error:'Enter a valid contact email.'},400);
 const r=await env.DB.prepare('SELECT request_id FROM support_requests WHERE request_id=? AND contact_email=?').bind(id,email).first();
 if(r){const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0'),expires=new Date(Date.now()+10*60*1000).toISOString();await env.DB.prepare('INSERT INTO tracking_codes(request_id,code_hash,expires_at) VALUES(?,?,?) ON CONFLICT(request_id) DO UPDATE SET code_hash=excluded.code_hash,expires_at=excluded.expires_at').bind(id,await hash(code),expires).run();await sendEmail(env,email,'Your support tracking verification code',`<p>Your one-time verification code is <b style="font-size:24px">${code}</b>.</p><p>It expires in 10 minutes. Do not share this code.</p>`)}
 return json({message:'If the request details match, a verification code has been sent.'});
 }
 if(method==='POST'&&path==='/api/track/verify'){
 const d=await body(req),id=String(d.requestId||'').trim().toUpperCase(),code=String(d.code||'');const row=await env.DB.prepare('SELECT code_hash,expires_at FROM tracking_codes WHERE request_id=?').bind(id).first();if(!row||new Date(row.expires_at)<new Date()||await hash(code)!==row.code_hash)return json({error:'Invalid or expired verification code.'},401);
 const token=random(),expires=new Date(Date.now()+60*60*1000).toISOString();await env.DB.prepare('INSERT INTO track_sessions(token_hash,request_id,expires_at) VALUES(?,?,?)').bind(await hash(token),id,expires).run();return json({verified:true},200,{'set-cookie':cookie('ff_track',token,3600)});
 }
 if(method==='GET'&&path.startsWith('/api/track/')){
 const id=decodeURIComponent(path.slice('/api/track/'.length)).toUpperCase();if(!await trackSession(req,env,id))return json({error:'Please verify your contact email first.'},401);
 const r=await env.DB.prepare('SELECT request_id AS requestId,category,status,admin_response AS adminResponse,created_at AS createdAt,updated_at AS updatedAt,response_deadline AS responseDeadline FROM support_requests WHERE request_id=?').bind(id).first();return r?json(r):json({error:'Request not found.'},404);
 }
 if(method==='POST'&&path==='/api/admin/setup'){
 if(!env.ADMIN_SETUP_TOKEN)return json({error:'Admin setup is disabled. Configure ADMIN_SETUP_TOKEN first.'},503);const d=await body(req);if(d.setupToken!==env.ADMIN_SETUP_TOKEN)return json({error:'Invalid setup token.'},403);const email=String(d.email||'').trim().toLowerCase(),password=String(d.password||'');if(!emailOk(email)||password.length<14)return json({error:'Use a valid email and a password of at least 14 characters.'},400);const existing=await env.DB.prepare('SELECT id FROM admins LIMIT 1').first();if(existing)return json({error:'An administrator already exists. Setup is one-time only.'},409);await env.DB.prepare('INSERT INTO admins(id,email,password_hash,created_at) VALUES(?,?,?,?)').bind(crypto.randomUUID(),email,await passwordHash(password),new Date().toISOString()).run();return json({created:true},201);
 }
 if(method==='POST'&&path==='/api/admin/login'){
 const d=await body(req),email=String(d.email||'').trim().toLowerCase(),password=String(d.password||'');const a=await env.DB.prepare('SELECT id,email,password_hash AS passwordHash FROM admins WHERE email=?').bind(email).first();if(!a||!await verifyPassword(password,a.passwordHash))return json({error:'Invalid email or password.'},401);const token=random(),expires=new Date(Date.now()+8*60*60*1000).toISOString();await env.DB.prepare('INSERT INTO admin_sessions(token_hash,admin_id,expires_at) VALUES(?,?,?)').bind(await hash(token),a.id,expires).run();return json({email:a.email},200,{'set-cookie':cookie('ff_admin',token,28800)});
 }
 if(path.startsWith('/api/admin/')){
 const a=await admin(req,env);if(!a)return json({error:'Unauthorized. Please sign in again.'},401);
 if(method==='GET'&&path==='/api/admin/me')return json({email:a.email});
 if(method==='POST'&&path==='/api/admin/logout'){const t=(req.headers.get('cookie')||'').match(/ff_admin=([^;]+)/)?.[1];if(t)await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(await hash(t)).run();return json({ok:true},200,{'set-cookie':clearCookie('ff_admin')})}
 if(method==='GET'&&path==='/api/admin/stats'){const rows=await env.DB.prepare("SELECT status,COUNT(*) n FROM support_requests GROUP BY status").all();const m=Object.fromEntries((rows.results||[]).map(x=>[x.status,x.n]));const total=Object.values(m).reduce((x,y)=>x+y,0);return json({total,pending:m.Pending||0,inProgress:m['In Progress']||0,completed:m.Completed||0,rejected:m.Rejected||0,awaitingResponse:(await env.DB.prepare("SELECT COUNT(*) n FROM support_requests WHERE status IN ('Pending','In Progress') AND admin_response=''").first()).n})}
 if(method==='GET'&&path==='/api/admin/requests'){const rows=await env.DB.prepare('SELECT request_id AS requestId,player_name AS playerName,uid,category,contact_email AS contactEmail,status,created_at AS createdAt,response_deadline AS responseDeadline FROM support_requests ORDER BY created_at DESC LIMIT 500').all();return json({requests:rows.results||[]})}
 if(path.startsWith('/api/admin/requests/')){
 const id=decodeURIComponent(path.slice('/api/admin/requests/'.length));if(method==='GET'){const r=await env.DB.prepare('SELECT request_id AS requestId,player_name AS playerName,uid,region,category,registered_email AS registeredEmail,contact_email AS contactEmail,description,additional_info AS additionalInfo,status,admin_response AS adminResponse,internal_notes AS internalNotes,created_at AS createdAt,updated_at AS updatedAt,response_deadline AS responseDeadline FROM support_requests WHERE request_id=?').bind(id).first();if(!r)return json({error:'Request not found.'},404);const h=await env.DB.prepare('SELECT previous_status AS previousStatus,new_status AS newStatus,changed_by AS changedBy,timestamp FROM request_history WHERE request_id=? ORDER BY timestamp DESC').bind(id).all();return json({...r,history:h.results||[]})}
 if(method==='PATCH'){const d=await body(req),r=await env.DB.prepare('SELECT status FROM support_requests WHERE request_id=?').bind(id).first();if(!r)return json({error:'Request not found.'},404);if(!validStatuses.includes(d.status)||String(d.adminResponse||'').length>3000||String(d.internalNotes||'').length>4000)return json({error:'Invalid status or field length.'},400);const now=new Date().toISOString();await env.DB.prepare('UPDATE support_requests SET status=?,admin_response=?,internal_notes=?,updated_at=? WHERE request_id=?').bind(d.status,String(d.adminResponse||''),String(d.internalNotes||''),now,id).run();if(r.status!==d.status)await env.DB.prepare('INSERT INTO request_history(request_id,previous_status,new_status,changed_by,timestamp) VALUES(?,?,?,?,?)').bind(id,r.status,d.status,a.email,now).run();const detail=await env.DB.prepare('SELECT contact_email AS email,player_name AS name FROM support_requests WHERE request_id=?').bind(id).first();if(d.adminResponse)await sendEmail(env,detail.email,`Support update for ${id}`,`<p>Hello ${detail.name},</p><p>${String(d.adminResponse).replace(/[<>&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;'}[c]))}</p><p>Status: ${d.status}</p>`);return json({saved:true})}
 }
 return json({error:'Not found.'},404);
 }
 return json({error:'Not found.'},404);
 }catch(e){return json({error:e.message||'Server error.'},500)}
 }
 return env.ASSETS.fetch(req);
}};
