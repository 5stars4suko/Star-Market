import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {config,esc,hash,random,releasePath,safeName,snowflake} from './config.js';
import {layout,market,listing,account,adminPage} from './views.js';
const publicDir=fileURLToPath(new URL('../public/',import.meta.url));
const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(x=>x.trim().split(/=(.*)/s).slice(0,2)).filter(x=>x.length===2));
const cookieOpt={httpOnly:true,sameSite:'lax',secure:config.publicUrl.startsWith('https:'),path:'/'};
const rate=(max,period)=>{const map=new Map();return (req,res,next)=>{const key=req.ip,time=Date.now();let r=map.get(key);if(!r||r.end<time){r={n:0,end:time+period};map.set(key,r);}if(++r.n>max)return res.status(429).json({error:'Too many requests'});if(map.size>5000){for(const [k,v] of map)if(v.end<time)map.delete(k);if(map.size>10000)map.clear();}next();};};
export function createWeb(store,commerce,bot){
 const app=express();app.disable('x-powered-by');
 app.use((req,res,next)=>{res.set({'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; img-src 'self' https:; style-src 'self'; script-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.stripe.com"});next();});
 app.post('/stripe/webhook',express.raw({type:'application/json',limit:'1mb'}),async(req,res)=>{try{await commerce.handle(req.body,req.headers['stripe-signature']);res.sendStatus(200);}catch(e){console.error('Webhook rejected:',e.message);res.sendStatus(400);}});
 app.use(express.urlencoded({extended:false,limit:'100kb'}),express.json({limit:'32kb'}));
 app.use(express.static(publicDir,{index:false}));
 app.use((req,res,next)=>{req.session=store.getSession(cookies(req).star_session);res.set('Cache-Control','no-store');next();});
 const render=async(req,res,title,body,status=200)=>res.status(status).send(layout(title,body,{user:req.session?.user,admin:req.session?await bot.isDeveloper(req.session.user):false,csrf:req.session?.csrf}));
 const logged=(req,res,next)=>req.session?next():res.redirect('/login');
 const admin=async(req,res,next)=>{if(!req.session)return res.redirect('/login');if(!await bot.isDeveloper(req.session.user))return render(req,res,'Forbidden','<h1>Developer access required</h1>',403);next();};
 const csrf=(req,res,next)=>{if(!req.session||req.body.csrf!==req.session.csrf)return res.status(403).send('Invalid request token. Reload and try again.');next();};
 const redirect=(res,tab)=>res.redirect(303,'/admin?tab='+tab);
 app.get('/health',(req,res)=>res.json({status:bot.client.isReady()?'ready':'starting',version:'1.1.0',checkout:!!commerce.stripe}));
 app.get('/',(req,res)=>render(req,res,'Marketplace',market(store,req.session)));
 app.get('/listing/:kind/:item',(req,res)=>{const p=req.params.kind==='bundle'?store.bundle(req.params.item):req.params.kind==='product'?store.product(req.params.item):null;if(!p?.active)return render(req,res,'Not found','<h1>Listing not found</h1>',404);return render(req,res,p.name,listing(store,p,req.params.kind,req.session));});
 const oauthLimit=rate(20,60000);
 app.get('/login',oauthLimit,(req,res)=>{
   if(!config.clientSecret)return render(req,res,'Sign in','<section class="panel"><h1>Discord sign-in is not configured</h1><p>Use Discord slash commands or configure the application client secret and OAuth callback.</p></section>',503);
   const state=store.state();res.cookie('star_state',state,{...cookieOpt,maxAge:600000});
   const q=new URLSearchParams({client_id:config.clientId,response_type:'code',redirect_uri:config.publicUrl+'/auth/discord/callback',scope:'identify',state});res.redirect('https://discord.com/oauth2/authorize?'+q);
 });
 app.get('/auth/discord/callback',oauthLimit,async(req,res)=>{
   const {code,state}=req.query;if(typeof code!=='string'||typeof state!=='string'||state!==cookies(req).star_state||!store.consumeState(state))throw Error('Invalid or expired login state.');
   res.clearCookie('star_state',cookieOpt);
   const token=await fetch('https://discord.com/api/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:config.clientId,client_secret:config.clientSecret,grant_type:'authorization_code',code,redirect_uri:config.publicUrl+'/auth/discord/callback'}),signal:AbortSignal.timeout(15000)});
   if(!token.ok)throw Error('Discord authentication failed.');const t=await token.json();
   const ur=await fetch('https://discord.com/api/users/@me',{headers:{Authorization:'Bearer '+t.access_token},signal:AbortSignal.timeout(15000)});
   if(!ur.ok)throw Error('Could not verify Discord identity.');const u=await ur.json(),session=store.session(snowflake(u.id));
   res.cookie('star_session',session.token,{...cookieOpt,maxAge:7*86400000});res.redirect(await bot.isDeveloper(u.id)?'/admin':'/account');
 });
 app.post('/logout',logged,csrf,(req,res)=>{store.run('DELETE FROM sessions WHERE tokenhash=?',hash(cookies(req).star_session));res.clearCookie('star_session',cookieOpt);res.redirect(303,'/');});
 app.get('/account',logged,(req,res)=>render(req,res,'My library',account(store,req.session)));
 app.post('/checkout',logged,csrf,rate(15,60000),async(req,res)=>{if(!['product','bundle'].includes(req.body.kind))throw Error('Invalid item type.');res.redirect(303,await commerce.checkout(req.session.user,req.body.kind,req.body.item,req.body.discount));});
 app.get('/purchase/success',(req,res)=>render(req,res,'Payment received','<section class="panel"><h1>Thanks for your purchase!</h1><p>Your access appears after Stripe verifies the payment. This page by itself does not confirm payment.</p><a class="button" href="/account">View your library</a></section>'));
 app.get('/purchase/cancel',(req,res)=>render(req,res,'Checkout canceled','<section class="panel"><h1>Checkout canceled</h1><a class="button" href="/">Return to marketplace</a></section>'));
 app.post('/account/download',logged,csrf,(req,res)=>res.redirect(303,'/download/'+store.download(req.session.user,req.body.release)));
 app.get('/download/:token',rate(100,60000),(req,res)=>{const r=store.resolveDownload(req.params.token);if(!r)return res.status(403).send('Download expired or access denied. Request a new link.');res.download(releasePath(r.stored),r.filename,{acceptRanges:false},e=>{if(e&&!res.headersSent)res.sendStatus(404);});});
 app.post('/api/license/validate',rate(150,60000),(req,res)=>{const {key,product,device,activate}=req.body||{};if(typeof product!=='string'||product.length>40)return res.status(400).json({valid:false});res.json(store.validateLicense(key,product,device,activate!==false));});
 app.get('/admin',admin,(req,res)=>{let tab=String(req.query.tab||'overview');if(!['overview','products','releases','bundles','discounts','customers','licenses','tickets','orders','audit','settings'].includes(tab))tab='overview';return render(req,res,'Developer dashboard',adminPage(store,req.session,tab,req.query));});
 app.post('/admin/welcome',admin,csrf,async(req,res)=>{await bot.setWelcome(await bot.guild(),req.body.channel,req.body.message,req.body.enabled==='on',req.session.user);redirect(res,'settings');});
 app.post('/admin/product',admin,csrf,async(req,res)=>{store.saveProduct({...req.body,active:req.body.active==='on',license:req.body.license==='on'},req.session.user);await bot.refresh(['plugins','mods','bundles','developer-panel']);redirect(res,'products');});
 app.post('/admin/bundle',admin,csrf,async(req,res)=>{store.saveBundle({...req.body,active:req.body.active==='on'},req.session.user);await bot.refresh(['bundles','developer-panel']);redirect(res,'bundles');});
 app.post('/admin/discount',admin,csrf,(req,res)=>{store.discount({...req.body,active:req.body.active==='on'},req.session.user);redirect(res,'discounts');});
 const upload=multer({storage:multer.diskStorage({destination:(req,file,cb)=>cb(null,path.join(config.dataDir,'releases')),filename:(req,file,cb)=>cb(null,random()+'.bin')}),limits:{fileSize:config.maxUpload,files:1,fields:4,fieldSize:10000}});
 app.post('/admin/release',admin,upload.single('file'),async(req,res)=>{
   if(!req.file)throw Error('Build file required.');
   let r;try{if(req.body.csrf!==req.session.csrf)throw Error('Invalid request token.');r=store.addRelease({product:req.body.product,version:req.body.version,notes:req.body.notes,filename:safeName(req.file.originalname),stored:req.file.filename,size:req.file.size},req.session.user);}catch(e){await fs.unlink(req.file.path).catch(()=>{});throw e;}
   await bot.announceRelease(r).catch(console.error);redirect(res,'releases');
 });
 app.post('/admin/access',admin,csrf,async(req,res)=>{const {user,product,mode}=req.body;snowflake(user);if(mode==='grant')store.grant(user,product);else if(mode==='revoke')store.revoke(user,product);else throw Error('Invalid action.');store.audit(req.session.user,'access.'+mode,user+' '+product);await bot.syncCustomer(user,false);redirect(res,'customers');});
 app.post('/admin/license/issue',admin,csrf,async(req,res)=>{const u=snowflake(req.body.user),key=store.issueLicense(u,req.body.product,req.body.devices);store.audit(req.session.user,'license.issue',u+' '+req.body.product);let sent=false;try{const recipient=await bot.client.users.fetch(u);await recipient.send('Your Star Development license: `'+key+'`');sent=true;}catch{}return render(req,res,'License issued','<section class="panel"><h1>License issued</h1><p>'+ (sent?'Delivered by Discord DM.':'DM failed. Give this key to the customer securely.')+'</p><p>Key shown once:</p><p class="key">'+esc(key)+'</p><a class="button" href="/admin?tab=licenses">Back to licenses</a></section>');});
 app.post('/admin/license/manage',admin,csrf,(req,res)=>{const {id,mode}=req.body;if(mode==='revoke')store.run('UPDATE licenses SET active=0 WHERE id=?',id);else if(mode==='reset')store.run('DELETE FROM activations WHERE license=?',id);else throw Error('Invalid action.');store.audit(req.session.user,'license.'+mode,id);redirect(res,'licenses');});
 app.use((req,res)=>render(req,res,'Not found','<h1>Page not found</h1>',404));
 app.use((err,req,res,next)=>{console.error('Web request:',err.message);if(res.headersSent)return next(err);return render(req,res,'Request failed','<section class="panel"><h1>Request failed</h1><p>'+esc(String(err.message).slice(0,500))+'</p><a class="button" href="/">Return to marketplace</a></section>',400);});
 return app;
}
