import {Client,GatewayIntentBits,Events,REST,Routes,ChannelType,PermissionFlagsBits as P,ButtonStyle,MessageFlags} from 'discord.js';
import fs from 'node:fs/promises';
import {config,random,now,id,safeName,releasePath,snowflake} from './config.js';
import {commands} from './commands.js';
import {setup,refreshPanels,staffAccess,staffRoleIds} from './setup.js';
import {welcomeText,welcomeValues,defaultWelcome} from './welcome.js';
import {rich,V2,customMessage} from './rich.js';
import {eb,btn,row,link,modal,brandIcon,devPanel,supportPanel,shopPanel,productPanel,ownedPanel,downloadPanel,statsPanel} from './panels.js';
const ephemeral=MessageFlags.Ephemeral;
export class StarBot{
 constructor(store,commerce){this.store=store;this.commerce=commerce;this.client=new Client({intents:[GatewayIntentBits.Guilds,...(config.memberEvents?[GatewayIntentBits.GuildMembers]:[])]});this.ticketLocks=new Set();this.client.on(Events.GuildMemberAdd,m=>this.onJoin(m).catch(e=>console.error('Welcome:',e.message)));this.client.on(Events.InteractionCreate,i=>this.handle(i).catch(e=>this.fail(i,e)));this.client.once(Events.ClientReady,async()=>{console.log('Star Development ready as '+this.client.user.tag);brandIcon(this.client.user.displayAvatarURL());await this.register().catch(e=>console.error('Command registration:',e.message));});commerce.onChange=(u,p)=>this.syncCustomer(u,p);}
 guildId(){return config.guildId||this.store.setting('guild_id');}
 async guild(){const g=this.guildId();return g?await this.client.guilds.fetch(g).catch(()=>null):null;}
 isDev(user,guild){return !!guild&&(user===guild.ownerId||config.developers.has(user));}
 async isDeveloper(user){return this.isDev(user,await this.guild());}
 async register(){const rest=new REST({version:'10'}).setToken(config.token),guild=this.guildId(),body=commands.map(c=>c.toJSON());if(guild)await rest.put(Routes.applicationGuildCommands(config.clientId,guild),{body});else await rest.put(Routes.applicationCommands(config.clientId),{body});console.log('Registered '+body.length+' slash commands for '+(guild||'global'));}
 async start(){await this.client.login(config.token);}
 async fail(i,e){console.error('Interaction:',e.message);const content='⚠️ '+String(e.message||'Something went wrong.').slice(0,1800);try{if(i.deferred&&!i.replied)await i.editReply(rich({content},{edit:true,legacy:!!i.starLegacyUpdate}));else if(i.replied)await i.followUp({...rich({content}),flags:V2|ephemeral});else await i.reply({...rich({content}),flags:V2|ephemeral});}catch(err){console.error('Interaction error reply:',err.message);}}
 async say(i,content,more={}){const message=typeof content==='string'?{content,...more}:content;if(i.deferred)await i.editReply(rich(message,{edit:true,legacy:!!i.starLegacyUpdate}));else await i.reply({...rich(message),flags:V2|ephemeral});}
 async navigate(i){if(i.message?.flags?.has(MessageFlags.Ephemeral)){i.starLegacyUpdate=!i.message.flags.has(V2);await i.deferUpdate();}else await i.deferReply({flags:ephemeral});}
 async refresh(keys){await refreshPanels(this,keys).catch(e=>console.error('Panel refresh:',e.message));}
 async setWelcome(guild,channelId,message,enabled,actor){
   if(!guild||guild.id!==this.guildId())throw Error('Official server required.');const channel=await guild.channels.fetch(snowflake(channelId)).catch(()=>null);if(!channel||channel.type!==ChannelType.GuildText)throw Error('Choose a text channel in this server.');const me=await guild.members.fetchMe();if(!channel.permissionsFor(me)?.has([P.ViewChannel,P.SendMessages,P.EmbedLinks]))throw Error('Bot needs View Channel, Send Messages and Embed Links in that channel.');message=String(message||'').trim();if(!message||message.length>1800)throw Error('Welcome message must contain 1–1800 characters.');this.store.set('welcome.channel',channel.id);this.store.set('welcome.message',message);this.store.set('welcome.enabled',enabled?'1':'0');this.store.audit(actor,'welcome.configure',channel.id+' '+(enabled?'enabled':'disabled'));await this.refresh(['developer-panel']);return 'Welcome settings saved.'+(!config.memberEvents&&enabled?' Enable Server Members Intent in the Discord Developer Portal and set ENABLE_MEMBER_EVENTS=true in Railway, then redeploy.':'');
 }
 welcomePreview(member,guild){const message=welcomeText(this.store.setting('welcome.message')||defaultWelcome,welcomeValues(member,guild,this.store));return {embeds:[eb('Welcome to '+guild.name.slice(0,100),message).setThumbnail(member.user.displayAvatarURL())],components:[row(btn('shop:all:0','Marketplace',ButtonStyle.Primary),btn('support','Support'))]};}
 async onJoin(member){if(member.guild.id!==this.guildId()||member.user.bot)return;const db=this.store,rid=db.setting('role.member');if(rid)await member.roles.add(rid).catch(e=>console.warn('Member role:',e.message));if(db.owned(member.id).length)await this.syncCustomer(member.id,false,false);if(db.setting('welcome.enabled')!=='1')return;const cid=db.setting('welcome.channel');const ch=cid?await member.guild.channels.fetch(cid).catch(()=>null):null;if(ch?.type!==ChannelType.GuildText)return;const template=db.setting('welcome.message')||defaultWelcome;await ch.send(rich({...this.welcomePreview(member,member.guild),allowedMentions:{parse:[],users:[member.id]}}));}
 async notifyPreference(member,enabled){const user=member.id||member.user.id;this.store.set('updates.'+user,enabled?'1':'0');const rid=this.store.setting('role.notifications');if(rid){if(enabled)await member.roles.add(rid).catch(console.warn);else await member.roles.remove(rid).catch(console.warn);}return enabled?'Release DMs enabled for your free and owned products.':'Release DMs disabled. Public release notes remain available.';}
 async channel(key){const c=this.store.setting('channel.'+key);return c?await this.client.channels.fetch(c).catch(()=>null):null;}
 async log(key,description){const c=await this.channel(key);if(c?.isTextBased())await c.send(rich({embeds:[eb('Activity log',description.slice(0,3800))]},{banner:false})).catch(console.error);}
 async syncCustomer(user,notify,log=true){
   const g=await this.guild(),rid=this.store.setting('role.customer'),member=g&&rid?await g.members.fetch(user).catch(()=>null):null;
   if(member){if(this.store.owned(user).length&&!member.roles.cache.has(rid))await member.roles.add(rid).catch(console.error);else if(!this.store.owned(user).length&&member.roles.cache.has(rid))await member.roles.remove(rid).catch(console.error);}
   if(notify&&member)await member.send('Your Star Development purchase is ready! Use /myproducts to access your files.').catch(()=>{});
   if(log)await this.log('sales-logs','Customer entitlement updated for '+user+'.');
 }
 async announceRelease(r){const p=this.store.product(r.product),ch=await this.channel('changelogs');if(ch)await ch.send(rich({embeds:[eb(p.name+' — '+r.version,r.notes||'New version available.').addFields({name:'Downloads',value:'Use /download or My Library.'})],components:[row(btn('product:'+p.slug,'View product',ButtonStyle.Primary),btn('owned','My library'))]}));
   const owners=this.store.all("SELECT key FROM settings WHERE key LIKE 'updates.%' AND value='1'").map(x=>({user:x.key.slice(8)})).filter(x=>this.store.entitled(x.user,r.product));
   void (async()=>{for(const x of owners){try{const u=await this.client.users.fetch(x.user);await u.send(p.name+' '+r.version+' is available! Use /myproducts in Star Development to download.');}catch{} await new Promise(resolve=>setTimeout(resolve,250));}})();
 }
 async openTicket(i,type,product,subject,details){
   if(!['general','bug','purchase'].includes(type))throw Error('Invalid ticket category.');const lock=i.user.id+':'+type;if(this.ticketLocks.has(lock))throw Error('Ticket creation already in progress.');this.ticketLocks.add(lock);try{
   const g=i.guild,db=this.store,existing=db.get("SELECT * FROM tickets WHERE user=? AND type=? AND status='open'",i.user.id,type);
   if(existing){const c=await g.channels.fetch(existing.channel).catch(()=>null);if(c)return 'You already have a ticket: <#'+c.id+'>';db.run("UPDATE tickets SET status='closed',closed=? WHERE id=?",now(),existing.id);}
   const tid=id(),parent=db.setting('category.tickets');if(!parent)throw Error('Run /setup first.');
   const allow=[P.ViewChannel,P.SendMessages,P.ReadMessageHistory,P.AttachFiles],over=[{id:g.roles.everyone.id,deny:[P.ViewChannel]},{id:i.user.id,allow},{id:this.client.user.id,allow:[...allow,P.ManageChannels,P.EmbedLinks]}];
   for(const r of staffRoleIds(db))over.push({id:r,allow});
   const ch=await g.channels.create({name:type+'-'+String(i.user.username).toLowerCase().replace(/[^a-z0-9-]/g,'').slice(0,20)+'-'+tid.slice(0,4),type:ChannelType.GuildText,parent,permissionOverwrites:over});
   db.run('INSERT INTO tickets(id,channel,user,product,type,status,created) VALUES(?,?,?,?,?,?,?)',tid,ch.id,i.user.id,String(product||'').slice(0,100),type,'open',now());
   db.set('ticket.meta.'+tid,JSON.stringify({subject:subject.slice(0,140),details:details.slice(0,1800),product:product||'Not specified'}));const m=await ch.send(rich(this.ticketPanel(db.get('SELECT * FROM tickets WHERE id=?',tid),true)));db.set('ticket.panel.'+tid,m.id);await this.log('ticket-queue','New **'+type+'** ticket: <#'+ch.id+'> — '+subject.slice(0,100));
   return 'Your private support ticket: <#'+ch.id+'>';
   }finally{this.ticketLocks.delete(lock);}
 }
 ticketPanel(t,ping=false){const meta=JSON.parse(this.store.setting('ticket.meta.'+t.id)||'{}');return {embeds:[eb('Support ticket | '+(meta.subject||t.type),meta.details||'Private support conversation.',0x6D8AF2).addFields({name:'Customer',value:'<@'+t.user+'>',inline:true},{name:'Category',value:t.type,inline:true},{name:'Product',value:meta.product||t.product||'Not specified',inline:true},{name:'Status',value:t.status==='closed'?'Closed':t.claimed?'Claimed by <@'+t.claimed+'>':'Waiting for staff',inline:true})],components:t.status==='closed'?[]:[row(btn('ticketclaim',t.claimed?'Claimed':'Claim ticket',t.claimed?ButtonStyle.Secondary:ButtonStyle.Primary).setDisabled(!!t.claimed),btn('ticketclose','Close ticket',ButtonStyle.Danger))],allowedMentions:{parse:[],users:ping?[t.user]:[]}};}
 async updateTicketPanel(t){const cid=t.channel,mid=this.store.setting('ticket.panel.'+t.id);if(!mid)return;const ch=await this.client.channels.fetch(cid).catch(()=>null),m=await ch?.messages.fetch(mid).catch(()=>null);if(m)await m.edit(rich(this.ticketPanel(t),{edit:true,legacy:!m.flags.has(V2)})).catch(console.warn);}
 async ticketAction(i,action){
   const db=this.store,t=db.get("SELECT * FROM tickets WHERE channel=? AND status='open'",i.channelId);if(!t)throw Error('Ticket closed or missing.');
   const staff=this.isDev(i.user.id,i.guild)||staffAccess(i.member,db);
   if(action==='claim'){if(!staff)throw Error('Only support staff can claim tickets.');if(t.claimed&&t.claimed!==i.user.id)throw Error('Already claimed.');db.run('UPDATE tickets SET claimed=? WHERE id=?',i.user.id,t.id);await this.updateTicketPanel({...t,claimed:i.user.id});await this.log('ticket-queue','Ticket <#'+t.channel+'> claimed by <@'+i.user.id+'>.');return 'Ticket claimed.';}
   if(!staff&&i.user.id!==t.user)throw Error('Only the ticket owner or staff can close this ticket.');
   await i.channel.permissionOverwrites.edit(t.user,{ViewChannel:false,SendMessages:false});db.run("UPDATE tickets SET status='closed',closed=? WHERE id=?",now(),t.id);await i.channel.setName('closed-'+t.id.slice(0,6));await this.updateTicketPanel({...t,status:'closed'});await this.log('bot-logs','Ticket '+t.id+' closed by '+i.user.id+'.');await this.log('ticket-queue','Ticket <#'+t.channel+'> closed by <@'+i.user.id+'>.');return 'Ticket closed. Staff retain access to history.';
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
   if(['setup','devpanel','product','release','bundle','discount','access','licenseadmin','stats','welcome','embed'].includes(name)&&!dev)throw Error('Server owner or configured developer only.');
   await i.deferReply({flags:ephemeral});
   if(name==='setup'){await setup(this,i.guild,i.user.id);return this.say(i,{embeds:[eb('Server setup complete','Your Star Development community has been upgraded. Existing managed channels, roles, products, releases and customer data were preserved.').addFields({name:'Next steps',value:'Open the Developer Control Center to configure welcome messages, publish products, and manage the community.'})],components:[row(btn('dev:home','Open control center',ButtonStyle.Primary))]});}
   if(name==='embed'){const ch=o.getChannel('channel');const msg=await ch.send(rich(customMessage({title:s('title'),body:s('body'),banner:s('banner'),image:s('image'),accent:s('accent'),buttonUrl:s('button-url'),buttonText:s('button-text')})));db.audit(i.user.id,'embed.publish',msg.id);return this.say(i,'Custom panel published: '+msg.url);}
   if(name==='devpanel')return this.say(i,devPanel(db));
   if(name==='shop')return this.say(i,shopPanel(db));
   if(name==='myproducts'){await this.syncCustomer(i.user.id,false,false);return this.say(i,ownedPanel(db,i.user.id));}
   if(name==='download')return this.say(i,downloadPanel(db,i.user.id,s('product')));
   if(name==='support')return this.say(i,supportPanel(db));
   if(name==='updates')return this.say(i,await this.notifyPreference(i.member,o.getBoolean('enabled')));
   if(name==='welcome'){if(sub()==='configure')return this.say(i,await this.setWelcome(i.guild,o.getChannel('channel').id,s('message'),o.getBoolean('enabled')??true,i.user.id));if(sub()==='preview')return this.say(i,this.welcomePreview(i.member,i.guild));if(sub()==='toggle'){const enabled=o.getBoolean('enabled');db.set('welcome.enabled',enabled?'1':'0');db.audit(i.user.id,'welcome.toggle',String(enabled));await this.refresh(['developer-panel']);return this.say(i,'Welcome messages '+(enabled?'enabled':'disabled')+(!config.memberEvents&&enabled?'. Enable member events in Railway and Discord first.':'.'));}return this.say(i,'Channel: '+(db.setting('welcome.channel')?'<#'+db.setting('welcome.channel')+'>':'Not configured')+'\nEnabled: '+(db.setting('welcome.enabled')==='1'?'Yes':'No')+'\nMember events: '+(config.memberEvents?'Enabled':'Disabled')+'\nMessage: '+(db.setting('welcome.message')||defaultWelcome));}
   if(name==='stats')return this.say(i,statsPanel(db));
   if(name==='buy'){const url=await this.commerce.checkout(i.user.id,o.getBoolean('bundle')?'bundle':'product',s('item'),s('discount'));return this.say(i,'Complete checkout securely through Stripe.',{components:[link('Open checkout',url)]});}
   if(name==='review'){const p=db.product(s('product'));if(!p||!db.entitled(i.user.id,p.slug))throw Error('Access required to review.');const c=await this.channel('reviews');if(!c)throw Error('Reviews channel not configured.');const k='review.'+i.user.id+'.'+p.slug;if(db.setting(k))throw Error('You already reviewed this product.');await c.send({embeds:[eb(p.name+' — '+('★'.repeat(o.getInteger('rating'))),s('text').slice(0,3500)).setAuthor({name:i.user.username})],allowedMentions:{parse:[]}});db.set(k,'1');return this.say(i,'Review published.');}
   if(name==='product'){if(sub()==='archive'){db.run('UPDATE products SET active=0 WHERE slug=?',s('slug'));db.audit(i.user.id,'product.archive',s('slug'));}else db.saveProduct({slug:s('slug'),name:s('name'),kind:s('kind'),price:s('price'),description:s('description'),versions:s('versions'),license:o.getBoolean('license'),image:s('image')},i.user.id);await this.refresh(['plugins','mods','bundles','developer-panel']);return this.say(i,'Product saved and marketplace refreshed.');}
   if(name==='release'){const r=await this.uploadAttachment(o.getAttachment('file'),s('product'),s('version'),s('notes'),i.user.id);return this.say(i,'Published '+r.version+'.');}
   if(name==='bundle'){if(sub()==='archive')db.run('UPDATE bundles SET active=0 WHERE slug=?',s('slug'));else db.saveBundle({slug:s('slug'),name:s('name'),price:s('price'),products:s('products'),description:s('description')},i.user.id);await this.refresh(['bundles','developer-panel']);return this.say(i,'Bundle saved and marketplace refreshed.');}
   if(name==='discount'){if(sub()==='disable')db.run('UPDATE discounts SET active=0 WHERE code=?',s('code').toUpperCase());else db.discount({code:s('code'),percent:o.getInteger('percent'),expires:s('expires')},i.user.id);return this.say(i,'Discount updated.');}
   if(name==='access'){const customer=u('customer'),p=s('product');if(sub()==='grant')db.grant(customer,p);else db.revoke(customer,p);db.audit(i.user.id,'access.'+sub(),customer+' '+p);await this.syncCustomer(customer,false);return this.say(i,'Access updated.');}
   if(name==='license'){if(sub()==='create')return this.say(i,'Your license (shown once; save it securely):\n`'+db.issueLicense(i.user.id,s('product'))+'`');const ls=db.all('SELECT preview,product,active,max_devices FROM licenses WHERE user=?'+(s('product')?' AND product=?':''),i.user.id,...(s('product')?[s('product')]:[]));return this.say(i,ls.length?ls.slice(0,15).map(l=>l.product+' • '+l.preview+' • '+(l.active?'Active':'Revoked')+' • '+l.max_devices+' devices').join('\n'):'No licenses.');}
   if(name==='licenseadmin'){if(sub()==='issue'){const key=db.issueLicense(u('customer'),s('product'),o.getInteger('devices'));const member=await this.client.users.fetch(u('customer'));const sent=await member.send('Your Star Development license (save securely): `'+key+'`').then(()=>true).catch(()=>false);db.audit(i.user.id,'license.issue',u('customer')+' '+s('product'));return this.say(i,sent?'License delivered privately.':'DM failed. Key shown once: `'+key+'`');}if(sub()==='revoke')db.run('UPDATE licenses SET active=0 WHERE id=?',s('id'));else db.run('DELETE FROM activations WHERE license=?',s('id'));db.audit(i.user.id,'license.'+sub(),s('id'));return this.say(i,'License updated.');}
  }
  if(i.isButton()){
   const [a,b,c]=i.customId.split(':');if(a==='dev'&&!dev)throw Error('Developer access only.');
   if(a==='buy')return i.showModal(modal('checkout:'+b+':'+c,'Secure checkout',[['discount','Discount code (optional)',false]]));
   if(a==='dev'&&b==='create'&&['plugin','mod'].includes(c))return i.showModal(modal('devproduct:'+c,'Create / update '+c,[['slug','Product slug'],['name','Product name'],['price','USD price (0 for free)'],['versions','Minecraft versions'],['description','Description',true,true]]));
   if(a==='dev'&&b==='productsettings')return i.showModal(modal('devproductsettings','Product listing settings',[['slug','Product slug'],['license','Require license (yes or no)'],['active','Visible in marketplace (yes or no)'],['image','Artwork HTTPS URL (optional)',false,true]]));
   if(a==='dev'&&b==='bundle')return i.showModal(modal('devbundle','Create bundle',[['slug','Bundle slug'],['name','Bundle name'],['price','USD price'],['products','Comma-separated product slugs'],['description','Description',true,true]]));
   if(a==='dev'&&b==='discount')return i.showModal(modal('devdiscount','Discount code',[['code','Code'],['percent','Percent off (1–95)'],['expires','Expiry ISO UTC (optional)',false]]));
   if(a==='dev'&&(b==='grant'||b==='revoke'))return i.showModal(modal('dev'+b,b==='grant'?'Grant customer access':'Revoke customer access',[['user','Discord customer ID'],['product','Product slug']]));
   if(a==='dev'&&b==='archive')return i.showModal(modal('devarchive','Archive listing',[['type','Listing type: product or bundle'],['slug','Listing slug']]));
   if(a==='dev'&&b==='embed')return i.showModal(modal('devembed','Publish custom panel',[['channel','Destination text channel ID'],['title','Panel title'],['body','Panel text (Markdown supported)',true,true],['banner','Custom header image HTTPS (optional)',false],['image','Extra image HTTPS (optional)',false]]));
   if(a==='dev'&&b==='welcome')return i.showModal(modal('devwelcome','Configure welcome',[['channel','Discord text channel ID',true,false,db.setting('welcome.channel')],['message','Message (placeholders supported)',true,true,db.setting('welcome.message')||defaultWelcome],['enabled','Enabled: yes or no',true,false,db.setting('welcome.enabled')==='1'?'yes':'no']]));
   if(a==='ticket')return i.showModal(modal('ticketform:'+b,'Create support ticket',[['product','Product name or slug (optional)',false],['subject','Brief issue summary'],['details','Describe your issue and versions',true,true]]));
   if(['shop','owned','product','download','downloads','support'].includes(a)||(a==='dev'&&['home','catalog','product','releases','customers','community','analytics'].includes(b)))await this.navigate(i);else await i.deferReply({flags:ephemeral});
   if(a==='shop')return this.say(i,shopPanel(db,b,Number(c)));
   if(a==='owned'){await this.syncCustomer(i.user.id,false,false);return this.say(i,ownedPanel(db,i.user.id,Number(b)||0));}
   if(a==='product')return this.say(i,productPanel(db,b,i.user.id));
   if(a==='download')return this.say(i,downloadPanel(db,i.user.id,b));
   if(a==='downloads')return this.say(i,downloadPanel(db,i.user.id,b,Number(c)));
   if(a==='license')return this.say(i,'License (shown once): `'+db.issueLicense(i.user.id,b)+'`');
   if(a==='support')return this.say(i,supportPanel(db));
   if(a==='notify')return this.say(i,await this.notifyPreference(i.member,b==='on'));
   if(a==='ticketclaim')return this.say(i,await this.ticketAction(i,'claim'));
   if(a==='ticketclose')return this.say(i,{embeds:[eb('Close this ticket?','Your private ticket will be hidden from you. Staff will retain the conversation for support history.')],components:[row(btn('ticketconfirm','Confirm close',ButtonStyle.Danger),btn('ticketcancel','Cancel'))]});
   if(a==='ticketconfirm')return this.say(i,await this.ticketAction(i,'close'));
   if(a==='ticketcancel')return this.say(i,'Ticket remains open.');
   if(a==='dev'){if(['home','catalog','product','releases','customers','community','analytics'].includes(b))return this.say(i,devPanel(db,b));if(b==='refresh'){await this.refresh();return this.say(i,'All managed panels refreshed.');}if(b==='welcome-preview')return this.say(i,this.welcomePreview(i.member,i.guild));if(b==='welcome-toggle'){const enabled=db.setting('welcome.enabled')!=='1';db.set('welcome.enabled',enabled?'1':'0');db.audit(i.user.id,'welcome.toggle',String(enabled));await this.refresh(['developer-panel']);return this.say(i,'Welcome messages '+(enabled?'enabled':'disabled')+(!config.memberEvents&&enabled?'. Enable member events in Railway and Discord first.':'.'));}if(b==='stats')return this.say(i,statsPanel(db));if(b==='setup'){await setup(this,i.guild,i.user.id);return this.say(i,'Server repaired.');}if(b==='release')return this.say(i,'Use /release publish with your build attachment, or upload from the dashboard.');if(b==='licenses')return this.say(i,'Use /licenseadmin issue, revoke or reset. Dashboard lists license IDs and device limits.');if(b==='dashboard')return this.say(i,{embeds:[eb('Web dashboard','Manage the full marketplace from your browser.')],components:[link('Open developer dashboard',config.publicUrl+'/admin'),row(btn('dev:home','Back'))]});}
  }
  if(i.isStringSelectMenu()){
   if(i.customId==='downloadselect')await i.deferReply({flags:ephemeral});else await this.navigate(i);const v=i.values[0];
   if(i.customId==='shopselect'){const [kind,item]=v.split(':');return this.say(i,productPanel(db,item,i.user.id,kind==='b'));}
   if(i.customId==='ownedselect')return this.say(i,productPanel(db,v,i.user.id));
   if(i.customId==='downloadselect'){const t=db.download(i.user.id,v);return this.say(i,'Private download link (expires in five minutes; do not share).',{components:[link('Download file',config.publicUrl+'/download/'+t)]});}
  }
  if(i.isModalSubmit()){
   await i.deferReply({flags:ephemeral});const f=k=>i.fields.getTextInputValue(k),[a,b,c]=i.customId.split(':');
   if(a==='checkout'){const url=await this.commerce.checkout(i.user.id,b==='b'?'bundle':'product',c,f('discount'));return this.say(i,'Complete your payment securely.',{components:[link('Checkout',url)]});}
   if(a==='ticketform')return this.say(i,await this.openTicket(i,b,f('product'),f('subject'),f('details')));
   if(!dev)throw Error('Developer access only.');
   if(a==='devembed'){const ch=await i.guild.channels.fetch(snowflake(f('channel').trim())).catch(()=>null);if(ch?.type!==ChannelType.GuildText)throw Error('Choose a text channel in this server.');const msg=await ch.send(rich(customMessage({title:f('title'),body:f('body'),banner:f('banner'),image:f('image')})));db.audit(i.user.id,'embed.publish',msg.id);return this.say(i,'Custom panel published: '+msg.url);} 
   if(a==='devwelcome'){const v=f('enabled').trim().toLowerCase();if(!['yes','no','true','false'].includes(v))throw Error('Enabled must be yes or no.');return this.say(i,await this.setWelcome(i.guild,f('channel').trim(),f('message'),v==='yes'||v==='true',i.user.id));}
   if(a==='devarchive'){const kind=f('type').trim().toLowerCase();if(!['product','bundle'].includes(kind))throw Error('Enter product or bundle.');const result=db.run('UPDATE '+(kind==='product'?'products':'bundles')+' SET active=0 WHERE slug=?',f('slug').trim());if(!result.changes)throw Error('Listing not found.');db.audit(i.user.id,'listing.archive',f('slug'));}
   if(a==='devproduct'){const existing=db.product(f('slug').trim().toLowerCase());db.saveProduct({slug:f('slug'),name:f('name'),kind:b,price:f('price'),license:!!existing?.license,active:existing?!!existing.active:true,image:existing?.image,versions:f('versions'),description:f('description')},i.user.id);}
   if(a==='devproductsettings'){const product=db.product(f('slug').trim().toLowerCase());if(!product)throw Error('Product not found.');const license=f('license').trim().toLowerCase(),active=f('active').trim().toLowerCase();if(!['yes','no'].includes(license)||!['yes','no'].includes(active))throw Error('License and visibility must be yes or no.');db.saveProduct({...product,price:(product.price/100).toFixed(2),license:license==='yes',active:active==='yes',image:f('image')},i.user.id);}
   if(a==='devbundle')db.saveBundle({slug:f('slug'),name:f('name'),price:f('price'),products:f('products'),description:f('description')},i.user.id);
   if(a==='devdiscount')db.discount({code:f('code'),percent:f('percent'),expires:f('expires')},i.user.id);
   if(a==='devgrant'||a==='devrevoke'){const customer=snowflake(f('user'));if(a==='devgrant')db.grant(customer,f('product'));else db.revoke(customer,f('product'));db.audit(i.user.id,a==='devgrant'?'access.grant':'access.revoke',customer);await this.syncCustomer(customer,false);}
   if(['devproduct','devproductsettings','devbundle','devarchive'].includes(a))await this.refresh(['plugins','mods','bundles','developer-panel']);
   return this.say(i,'Saved successfully.',{components:[row(btn('dev:home','Back to control center'))]});
  }
 }
}
