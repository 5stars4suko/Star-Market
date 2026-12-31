import {Client,GatewayIntentBits,Events,REST,Routes,ChannelType,PermissionFlagsBits as P,ButtonStyle,MessageFlags} from 'discord.js';
import fs from 'node:fs/promises';
import {config,random,now,id,safeName,releasePath,snowflake} from './config.js';
import {commands} from './commands.js';
import {setup} from './setup.js';
import {eb,btn,row,link,modal,devPanel,supportPanel,shopPanel,productPanel,ownedPanel,downloadPanel,statsPanel} from './panels.js';
const ephemeral=MessageFlags.Ephemeral;
export class StarBot{
 constructor(store,commerce){this.store=store;this.commerce=commerce;this.client=new Client({intents:[GatewayIntentBits.Guilds]});this.client.on(Events.InteractionCreate,i=>this.handle(i).catch(e=>this.fail(i,e)));this.client.once(Events.ClientReady,async()=>{console.log('Star Development ready as '+this.client.user.tag);await this.register().catch(e=>console.error('Command registration:',e.message));});commerce.onChange=(u,p)=>this.syncCustomer(u,p);}
 guildId(){return config.guildId||this.store.setting('guild_id');}
 async guild(){const g=this.guildId();return g?await this.client.guilds.fetch(g).catch(()=>null):null;}
 isDev(user,guild){return !!guild&&(user===guild.ownerId||config.developers.has(user));}
 async isDeveloper(user){return this.isDev(user,await this.guild());}
 async register(){const rest=new REST({version:'10'}).setToken(config.token),guild=this.guildId(),body=commands.map(c=>c.toJSON());if(guild)await rest.put(Routes.applicationGuildCommands(config.clientId,guild),{body});else await rest.put(Routes.applicationCommands(config.clientId),{body});}
 async start(){await this.client.login(config.token);}
 async fail(i,e){console.error('Interaction:',e.message);const content='⚠️ '+String(e.message||'Something went wrong.').slice(0,1800);try{if(i.deferred&&!i.replied)await i.editReply({content,embeds:[],components:[]});else if(i.replied)await i.followUp({content,flags:ephemeral});else await i.reply({content,flags:ephemeral});}catch{}}
 async say(i,content,more={}){const message=typeof content==='string'?{content,...more}:content;if(i.deferred)await i.editReply(message);else await i.reply({...message,flags:ephemeral});}
 async channel(key){const c=this.store.setting('channel.'+key);return c?await this.client.channels.fetch(c).catch(()=>null):null;}
 async log(key,description){const c=await this.channel(key);if(c?.isTextBased())await c.send({embeds:[eb('Star Development',description.slice(0,4000))],allowedMentions:{parse:[]}}).catch(console.error);}
 async syncCustomer(user,notify,log=true){
   const g=await this.guild(),rid=this.store.setting('role.customer'),member=g&&rid?await g.members.fetch(user).catch(()=>null):null;
   if(member){if(this.store.owned(user).length&&!member.roles.cache.has(rid))await member.roles.add(rid).catch(console.error);else if(!this.store.owned(user).length&&member.roles.cache.has(rid))await member.roles.remove(rid).catch(console.error);}
   if(notify&&member)await member.send('Your Star Development purchase is ready! Use /myproducts to access your files.').catch(()=>{});
   if(log)await this.log('sales-logs','Customer entitlement updated for '+user+'.');
 }
 async announceRelease(r){const p=this.store.product(r.product),ch=await this.channel('changelogs');if(ch)await ch.send({embeds:[eb(p.name+' — '+r.version,r.notes||'New version available.').addFields({name:'Downloads',value:'Use /download or My Products.'})],components:[row(btn('product:'+p.slug,'View product',ButtonStyle.Primary))],allowedMentions:{parse:[]}});
   const owners=this.store.all('SELECT DISTINCT user FROM grants WHERE product=? AND active=1',r.product).filter(x=>this.store.setting('updates.'+x.user)==='1');
   void (async()=>{for(const x of owners){try{const u=await this.client.users.fetch(x.user);await u.send(p.name+' '+r.version+' is available! Use /myproducts in Star Development to download.');}catch{} await new Promise(resolve=>setTimeout(resolve,250));}})();
 }
 async openTicket(i,type){
   const g=i.guild,db=this.store,existing=db.get("SELECT * FROM tickets WHERE user=? AND type=? AND status='open'",i.user.id,type);
   if(existing){const c=await g.channels.fetch(existing.channel).catch(()=>null);if(c)return 'You already have a ticket: <#'+c.id+'>';db.run("UPDATE tickets SET status='closed',closed=? WHERE id=?",now(),existing.id);}
   const tid=id(),parent=db.setting('category.tickets');if(!parent)throw Error('Run /setup first.');
   const allow=[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.AttachFiles],over=[{id:g.roles.everyone.id,deny:[P.ViewChannel]},{id:i.user.id,allow},{id:this.client.user.id,allow:[...allow,P.ManageChannels,P.EmbedLinks]}];
   for(const k of ['developer','support']){const r=db.setting('role.'+k);if(r)over.push({id:r,allow});}
   const ch=await g.channels.create({name:'ticket-'+type+'-'+tid.slice(0,6),type:ChannelType.GuildText,parent,permissionOverwrites:over});
   db.run('INSERT INTO tickets(id,channel,user,product,type,status,created) VALUES(?,?,?,?,?,?,?)',tid,ch.id,i.user.id,'',type,'open',now());
   await ch.send({content:'<@'+i.user.id+'>',embeds:[eb('Private '+type+' ticket','Tell us the product, version and details.')],components:[row(btn('ticketclaim','Claim ticket',ButtonStyle.Primary),btn('ticketclose','Close ticket',ButtonStyle.Danger))],allowedMentions:{users:[i.user.id]}});
   return 'Ticket created: <#'+ch.id+'>';
 }
 async ticketAction(i,action){
   const db=this.store,t=db.get("SELECT * FROM tickets WHERE channel=? AND status='open'",i.channelId);if(!t)throw Error('Ticket closed or missing.');
   const staff=this.isDev(i.user.id,i.guild)||i.member.roles.cache?.has(db.setting('role.support'))||i.member.roles.cache?.has(db.setting('role.developer'));
   if(action==='claim'){if(!staff)throw Error('Only support staff can claim tickets.');if(t.claimed&&t.claimed!==i.user.id)throw Error('Already claimed.');db.run('UPDATE tickets SET claimed=? WHERE id=?',i.user.id,t.id);return 'Claimed by <@'+i.user.id+'>.';}
   if(!staff&&i.user.id!==t.user)throw Error('Only the ticket owner or staff can close this ticket.');
   await i.channel.permissionOverwrites.edit(t.user,{ViewChannel:false,SendMessages:false});db.run("UPDATE tickets SET status='closed',closed=? WHERE id=?",now(),t.id);await i.channel.setName('closed-'+t.id.slice(0,6));await this.log('bot-logs','Ticket '+t.id+' closed by '+i.user.id+'.');return 'Ticket closed. Staff retain access to history.';
 }
 async uploadAttachment(a,product,version,notes,actor){
   if(a.size>config.maxUpload)throw Error('File too large.');
   const u=new URL(a.url);if(u.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname))throw Error('Only Discord attachments accepted.');
   const res=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(120000)});if(!res.ok)throw Error('Attachment download failed.');
   const chunks=[];let n=0;for await(const c of res.body){n+=c.length;if(n>config.maxUpload)throw Error('File too large.');chunks.push(c);}
   const stored=random()+'.bin';await fs.writeFile(releasePath(stored),Buffer.concat(chunks));let r;
   try{r=this.store.addRelease({product,version,notes,filename:safeName(a.name),stored,size:n},actor);}catch(e){await fs.unlink(releasePath(stored)).catch(()=>{});throw e;}
   await this.announceRelease(r).catch(console.error);return r;
 }
 async handle(i){
  if(!i.inGuild())return this.say(i,'Use the official Star Development Discord.');
  const name=i.commandName,db=this.store;
  if(this.guildId()&&i.guildId!==this.guildId())return this.say(i,'This installation is dedicated to another server.');
  if(!this.guildId()&&name!=='setup')return this.say(i,'The owner must run /setup first.');
  const dev=this.isDev(i.user.id,i.guild),o=i.options,sub=()=>o.getSubcommand(),s=n=>o.getString(n),u=n=>o.getUser(n).id;
  if(i.isChatInputCommand()){
   if(['setup','devpanel','product','release','bundle','discount','access','licenseadmin','stats'].includes(name)&&!dev)throw Error('Server owner or configured developer only.');
   await i.deferReply({flags:ephemeral});
   if(name==='setup'){await setup(this,i.guild,i.user.id);return this.say(i,'Server setup complete. Marketplace and support panels are ready.');}
   if(name==='devpanel')return this.say(i,devPanel());
   if(name==='shop')return this.say(i,shopPanel(db));
   if(name==='myproducts'){await this.syncCustomer(i.user.id,false,false);return this.say(i,ownedPanel(db,i.user.id));}
   if(name==='download')return this.say(i,downloadPanel(db,i.user.id,s('product')));
   if(name==='support')return this.say(i,supportPanel());
   if(name==='updates'){const enabled=o.getBoolean('enabled');db.set('updates.'+i.user.id,enabled?'1':'0');return this.say(i,enabled?'Release DMs enabled for your owned products.':'Release DMs disabled. Public changelogs remain available.');}
   if(name==='stats')return this.say(i,statsPanel(db));
   if(name==='buy'){const url=await this.commerce.checkout(i.user.id,o.getBoolean('bundle')?'bundle':'product',s('item'),s('discount'));return this.say(i,'Complete checkout securely through Stripe.',{components:[link('Open checkout',url)]});}
   if(name==='review'){const p=db.product(s('product'));if(!p||!db.entitled(i.user.id,p.slug))throw Error('Access required to review.');const c=await this.channel('reviews');if(!c)throw Error('Reviews channel not configured.');const k='review.'+i.user.id+'.'+p.slug;if(db.setting(k))throw Error('You already reviewed this product.');await c.send({embeds:[eb(p.name+' — '+('★'.repeat(o.getInteger('rating'))),s('text').slice(0,3500)).setAuthor({name:i.user.username})],allowedMentions:{parse:[]}});db.set(k,'1');return this.say(i,'Review published.');}
   if(name==='product'){if(sub()==='archive'){db.run('UPDATE products SET active=0 WHERE slug=?',s('slug'));db.audit(i.user.id,'product.archive',s('slug'));}else db.saveProduct({slug:s('slug'),name:s('name'),kind:s('kind'),price:s('price'),description:s('description'),versions:s('versions'),license:o.getBoolean('license'),image:s('image')},i.user.id);return this.say(i,'Product saved.');}
   if(name==='release'){const r=await this.uploadAttachment(o.getAttachment('file'),s('product'),s('version'),s('notes'),i.user.id);return this.say(i,'Published '+r.version+'.');}
   if(name==='bundle'){if(sub()==='archive')db.run('UPDATE bundles SET active=0 WHERE slug=?',s('slug'));else db.saveBundle({slug:s('slug'),name:s('name'),price:s('price'),products:s('products'),description:s('description')},i.user.id);return this.say(i,'Bundle saved.');}
   if(name==='discount'){if(sub()==='disable')db.run('UPDATE discounts SET active=0 WHERE code=?',s('code').toUpperCase());else db.discount({code:s('code'),percent:o.getInteger('percent'),expires:s('expires')},i.user.id);return this.say(i,'Discount updated.');}
   if(name==='access'){const customer=u('customer'),p=s('product');if(sub()==='grant')db.grant(customer,p);else db.revoke(customer,p);db.audit(i.user.id,'access.'+sub(),customer+' '+p);await this.syncCustomer(customer,false);return this.say(i,'Access updated.');}
   if(name==='license'){if(sub()==='create')return this.say(i,'Your license (shown once; save it securely):\n`'+db.issueLicense(i.user.id,s('product'))+'`');const ls=db.all('SELECT preview,product,active,max_devices FROM licenses WHERE user=?'+(s('product')?' AND product=?':''),i.user.id,...(s('product')?[s('product')]:[]));return this.say(i,ls.length?ls.slice(0,15).map(l=>l.product+' • '+l.preview+' • '+(l.active?'Active':'Revoked')+' • '+l.max_devices+' devices').join('\n'):'No licenses.');}
   if(name==='licenseadmin'){if(sub()==='issue'){const key=db.issueLicense(u('customer'),s('product'),o.getInteger('devices'));const member=await this.client.users.fetch(u('customer'));const sent=await member.send('Your Star Development license (save securely): `'+key+'`').then(()=>true).catch(()=>false);db.audit(i.user.id,'license.issue',u('customer')+' '+s('product'));return this.say(i,sent?'License delivered privately.':'DM failed. Key shown once: `'+key+'`');}if(sub()==='revoke')db.run('UPDATE licenses SET active=0 WHERE id=?',s('id'));else db.run('DELETE FROM activations WHERE license=?',s('id'));db.audit(i.user.id,'license.'+sub(),s('id'));return this.say(i,'License updated.');}
  }
  if(i.isButton()){
   const [a,b,c]=i.customId.split(':');if(a==='dev'&&!dev)throw Error('Developer access only.');
   if(a==='buy')return i.showModal(modal('checkout:'+b+':'+c,'Secure checkout',[['discount','Discount code (optional)',false]]));
   if(a==='dev'&&b==='product')return i.showModal(modal('devproduct','Create / update product',[['slug','Product slug'],['name','Product name'],['details','Type, price, license (e.g. mod,4.99,yes)'],['versions','Minecraft versions'],['description','Description',true,true]]));
   if(a==='dev'&&b==='bundle')return i.showModal(modal('devbundle','Create bundle',[['slug','Bundle slug'],['name','Bundle name'],['price','USD price'],['products','Comma-separated product slugs'],['description','Description',true,true]]));
   if(a==='dev'&&b==='discount')return i.showModal(modal('devdiscount','Discount code',[['code','Code'],['percent','Percent off (1–95)'],['expires','Expiry ISO UTC (optional)',false]]));
   if(a==='dev'&&b==='grant')return i.showModal(modal('devgrant','Grant customer access',[['user','Discord customer ID'],['product','Product slug']]));
   await i.deferReply({flags:ephemeral});
   if(a==='shop')return this.say(i,shopPanel(db,b,Number(c)));
   if(a==='owned'){await this.syncCustomer(i.user.id,false,false);return this.say(i,ownedPanel(db,i.user.id,Number(b)||0));}
   if(a==='product')return this.say(i,productPanel(db,b,i.user.id));
   if(a==='download')return this.say(i,downloadPanel(db,i.user.id,b));
   if(a==='downloads')return this.say(i,downloadPanel(db,i.user.id,b,Number(c)));
   if(a==='license')return this.say(i,'License (shown once): `'+db.issueLicense(i.user.id,b)+'`');
   if(a==='support')return this.say(i,supportPanel());
   if(a==='ticket')return this.say(i,await this.openTicket(i,b));
   if(a==='ticketclaim'||a==='ticketclose')return this.say(i,await this.ticketAction(i,a==='ticketclaim'?'claim':'close'));
   if(a==='dev'){if(b==='stats')return this.say(i,statsPanel(db));if(b==='setup'){await setup(this,i.guild,i.user.id);return this.say(i,'Server repaired.');}if(b==='release')return this.say(i,'Use /release publish with your build attachment, or upload from the dashboard.');if(b==='licenses')return this.say(i,'Use /licenseadmin issue, revoke or reset. Dashboard lists license IDs and device limits.');if(b==='dashboard')return this.say(i,'Open '+config.publicUrl+'/admin to manage your marketplace.');}
  }
  if(i.isStringSelectMenu()){
   await i.deferReply({flags:ephemeral});const v=i.values[0];
   if(i.customId==='shopselect'){const [kind,item]=v.split(':');return this.say(i,productPanel(db,item,i.user.id,kind==='b'));}
   if(i.customId==='ownedselect')return this.say(i,productPanel(db,v,i.user.id));
   if(i.customId==='downloadselect'){const t=db.download(i.user.id,v);return this.say(i,'Private download link (expires in five minutes; do not share).',{components:[link('Download file',config.publicUrl+'/download/'+t)]});}
  }
  if(i.isModalSubmit()){
   await i.deferReply({flags:ephemeral});const f=k=>i.fields.getTextInputValue(k),[a,b,c]=i.customId.split(':');
   if(a==='checkout'){const url=await this.commerce.checkout(i.user.id,b==='b'?'bundle':'product',c,f('discount'));return this.say(i,'Complete your payment securely.',{components:[link('Checkout',url)]});}
   if(!dev)throw Error('Developer access only.');
   if(a==='devproduct'){const [kind,price,license]=f('details').split(',').map(x=>x.trim());db.saveProduct({slug:f('slug'),name:f('name'),kind,price,license:license==='yes',versions:f('versions'),description:f('description')},i.user.id);}
   if(a==='devbundle')db.saveBundle({slug:f('slug'),name:f('name'),price:f('price'),products:f('products'),description:f('description')},i.user.id);
   if(a==='devdiscount')db.discount({code:f('code'),percent:f('percent'),expires:f('expires')},i.user.id);
   if(a==='devgrant'){const customer=snowflake(f('user'));db.grant(customer,f('product'));db.audit(i.user.id,'access.grant',customer);await this.syncCustomer(customer,false);}
   return this.say(i,'Saved successfully.');
  }
 }
}
