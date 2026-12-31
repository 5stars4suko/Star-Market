import {ChannelType,PermissionFlagsBits as P} from 'discord.js';
import {config} from './config.js';
import {communityPanels} from './panels.js';
import {rich,V2} from './rich.js';
export const staffKeys=['developer','manager','moderator','support'];
export const roleDefinitions=[
 ['owner','Founder',0xC4A7FF,true],['developer','Developer',0x9A71F7,true],
 ['manager','Community Manager',0xFFB86C,true],['moderator','Moderator',0x73B5FF,true],['support','Support Team',0x57CEBC,true],
 ['customer','Customer',0xA68BFF,true],['beta','Beta Tester',0xDE92FA,false],['contributor','Contributor',0xE6C57D,false],['creator','Content Creator',0xF48AC5,false],['partner','Partner',0x8AB8EB,false],['member','Community Member',0xA9A9B7,false],['notifications','Release Notifications',0x8271AE,false]
];
const text=(key,name,topic,write=false)=>({key,name,topic,write,type:ChannelType.GuildText});
const voice=(key,name)=>({key,name,write:true,type:ChannelType.GuildVoice});
const cats=[
 ['information','START HERE',[text('welcome','start-here','Welcome to Star Development. Discover products, rules and links.'),text('member-welcome','welcome','Welcome new community members.'),text('rules','rules','Community guidelines and expectations.'),text('faq','faq','Frequently asked questions about purchases, downloads and licenses.'),text('roles','roles','Community role guide and notification preferences.'),text('announcements','announcements','Official development and community announcements.')]],
 ['marketplace','MARKETPLACE',[text('plugins','plugins','Browse Minecraft server plugins.'),text('mods','mods','Browse Minecraft mods.'),text('bundles','bundles','Browse product bundles and offers.'),text('changelogs','release-notes','Official releases, changelogs and compatibility updates.'),text('reviews','customer-reviews','Verified product reviews.')]],
 ['community','COMMUNITY',[text('general','general','Chat with the Star Development community.',true),text('suggestions','suggestions','Suggest improvements and future products.',true),text('showcases','showcase','Share your builds, servers, and projects.',true),voice('community-lounge','Community Lounge')]],
 ['support','SUPPORT',[text('support','support-center','Create a private support ticket.'),text('bug-reports','bug-reports','Report issues with plugins or mods.'),text('purchase-help','purchase-help','Get assistance with payments, access and licenses.')]],
 ['customers','CUSTOMER AREA',[text('customer-chat','customer-lounge','Private community for product customers.',true),text('premium-downloads','my-downloads','Secure access to your product library and releases.')]],
 ['staff','STAFF AREA',[text('staff-chat','staff-chat','Internal staff communication.',true),text('ticket-queue','ticket-queue','Support activity and ticket changes.'),voice('staff-voice','Staff Lounge')]],
 ['development','DEVELOPMENT',[text('developer-panel','control-center','Developer controls for the marketplace and server.'),text('sales-logs','sales-log','Private payment and customer entitlement log.'),text('bot-logs','activity-log','Bot operations and audit activity.')]],
 ['tickets','SUPPORT TICKETS',[]]
];
const readOnlyPerms=[P.ViewChannel,P.ReadMessageHistory,P.UseApplicationCommands];
const common=[...readOnlyPerms,P.SendMessages,P.AttachFiles,P.EmbedLinks];
const vc=[P.ViewChannel,P.Connect,P.Speak];
export const staffRoleIds=db=>staffKeys.map(k=>db.setting('role.'+k)).filter(Boolean);
export function staffAccess(member,db){return !!member?.roles?.cache&&staffRoleIds(db).some(r=>member.roles.cache.has(r));}
export async function refreshPanels(bot,keys=null){
 const db=bot.store,posts=communityPanels(db);
 for(const [key,payload] of Object.entries(posts)){if(keys&&!keys.includes(key))continue;const ch=await bot.channel(key);if(!ch?.isTextBased())continue;const saved=db.setting('panel.'+key);let m=saved?await ch.messages.fetch(saved).catch(()=>null):null;if(m){try{m=await m.edit(rich(payload,{edit:true,legacy:!m.flags.has(V2)}));}catch(e){if(m.flags.has(V2))throw e;const previous=m;m=await ch.send(rich(payload));db.set('panel.'+key,m.id);if(previous.author.id===bot.client.user.id)await previous.delete().catch(console.warn);}}else m=await ch.send(rich(payload));db.set('panel.'+key,m.id);}
}
export async function setup(bot,g,actor){
 const db=bot.store;if(config.guildId&&g.id!==config.guildId||db.setting('guild_id')&&db.setting('guild_id')!==g.id)throw Error('Installation is locked to another server.');
 if(bot.setupBusy)throw Error('Setup is already running. Please wait.');bot.setupBusy=true;
 try{
 const me=await g.members.fetchMe();if(!me.permissions.has([P.ManageChannels,P.ManageRoles,P.SendMessages,P.ViewChannel]))throw Error('Bot needs Manage Channels, Manage Roles, View Channel and Send Messages.');
 db.set('guild_id',g.id);await g.roles.fetch();await g.channels.fetch();
 const roles={};for(const [k,name,color,hoist] of roleDefinitions){
   let r=g.roles.cache.get(db.setting('role.'+k));if(!r)r=await g.roles.create({name,color,hoist,mentionable:false,reason:'Star Development setup'});
   else if(r.editable)r=await r.edit({name,color,hoist,mentionable:false,reason:'Star Development branding upgrade'});
   db.set('role.'+k,r.id);roles[k]=r;
 }
 // Reorder only the managed roles among their existing slots. Do not grant native admin permissions.
 try{const ordered=roleDefinitions.map(x=>roles[x[0]]).filter(r=>r.editable),slots=ordered.map(r=>r.position).sort((a,b)=>b-a);if(ordered.length)await g.roles.setPositions(ordered.map((r,i)=>({role:r.id,position:slots[i]})));}catch(e){console.warn('Managed role ordering skipped:',e.message);}
 const owner=await g.members.fetch(g.ownerId).catch(()=>null);if(owner&&roles.owner.editable)await owner.roles.add(roles.owner.id).catch(console.warn);
 for(const uid of config.developers){const m=await g.members.fetch(uid).catch(()=>null);if(m&&roles.developer.editable)await m.roles.add(roles.developer.id).catch(console.warn);}
 const botAllow=[...common,...vc,P.ManageChannels,P.ManageRoles];
 for(const [idx,[key,name,children]] of cats.entries()){
   const priv=['customers','staff','development','tickets'].includes(key);
   const allowed=key==='customers'?['customer']:key==='development'?['developer','owner']:['tickets','staff'].includes(key)?[...staffKeys,'owner']:[];
   const over=[{id:g.roles.everyone.id,allow:priv?[]:common,deny:priv?[P.ViewChannel]:[]},{id:me.id,allow:botAllow},...allowed.map(k=>({id:roles[k].id,allow:common}))];
   let cat=g.channels.cache.get(db.setting('category.'+key));if(!cat)cat=await g.channels.create({name,type:ChannelType.GuildCategory,position:idx,permissionOverwrites:over});else await cat.edit({name,position:idx,permissionOverwrites:over});
   db.set('category.'+key,cat.id);
   for(const [index,item] of children.entries()){
     const co=over.map(x=>({...x,allow:[...x.allow],deny:[...(x.deny||[])]}));
     if(item.type===ChannelType.GuildVoice){for(const x of co){if(x.id===me.id||x.id!==g.roles.everyone.id||!priv)x.allow=[...x.allow,...vc];}}
     else if(!item.write){for(const x of co.filter(x=>x.id!==me.id)){x.allow=x.allow.filter(p=>p!==P.SendMessages&&p!==P.AttachFiles&&p!==P.EmbedLinks);x.deny.push(P.SendMessages);}}
     let ch=g.channels.cache.get(db.setting('channel.'+item.key));const opts={name:item.name,parent:cat.id,position:index,permissionOverwrites:co,...(item.type===ChannelType.GuildText?{topic:item.topic}:{})};
     if(!ch)ch=await g.channels.create({...opts,type:item.type});else await ch.edit(opts);
     db.set('channel.'+item.key,ch.id);
   }
 }
 // Existing tracked ticket channels keep their original permissions and gain the new staff roles.
 for(const t of db.all('SELECT channel FROM tickets')){const ch=await g.channels.fetch(t.channel).catch(()=>null);if(ch?.type===ChannelType.GuildText){for(const rid of staffRoleIds(db))await ch.permissionOverwrites.edit(rid,{ViewChannel:true,ReadMessageHistory:true,SendMessages:true,AttachFiles:true}).catch(console.warn);}}
 if(!db.setting('welcome.channel'))db.set('welcome.channel',db.setting('channel.member-welcome'));
 if(!db.setting('welcome.message'))db.set('welcome.message','Welcome {user} to **{server}**! You are member **#{membercount}**. Explore {shop} and ask for help in {support}.');
 if(db.setting('welcome.enabled')===undefined)db.set('welcome.enabled','0');
 await refreshPanels(bot);
 db.audit(actor,'server.setup',g.id);await bot.register();
 }finally{bot.setupBusy=false;}
}
