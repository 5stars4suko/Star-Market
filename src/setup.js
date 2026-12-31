import {ChannelType,PermissionFlagsBits as P,ButtonStyle} from 'discord.js';
import {config} from './config.js';
import {eb,btn,row,devPanel,supportPanel} from './panels.js';
const cats=[
 ['information','✦ INFORMATION',['welcome','rules','announcements']],
 ['marketplace','✦ MARKETPLACE',['plugins','mods','changelogs','reviews']],
 ['community','✦ COMMUNITY',['general','suggestions','showcases']],
 ['support','✦ SUPPORT',['support','bug-reports','purchase-help']],
 ['customers','✦ CUSTOMERS',['customer-chat','premium-downloads']],
 ['development','✦ DEVELOPMENT',['developer-panel','sales-logs','bot-logs']],
 ['tickets','✦ OPEN TICKETS',[]]
];
const readonly=new Set(['welcome','rules','announcements','plugins','mods','changelogs','reviews','support','bug-reports','purchase-help','premium-downloads','developer-panel','sales-logs','bot-logs']);
export async function setup(bot,g,actor){
 const db=bot.store;if(config.guildId&&g.id!==config.guildId||db.setting('guild_id')&&db.setting('guild_id')!==g.id)throw Error('Installation is locked to another server.');
 const me=await g.members.fetchMe();if(!me.permissions.has([P.ManageChannels,P.ManageRoles,P.SendMessages,P.ViewChannel]))throw Error('Bot needs Manage Channels, Manage Roles, View Channel and Send Messages.');
 db.set('guild_id',g.id);await g.roles.fetch();await g.channels.fetch();
 const roles={};for(const [k,name,color] of [['customer','Customer',0x9d7bff],['support','Support Team',0x42b8bd],['developer','Developer',0x8f66e9]]){
   let r=g.roles.cache.get(db.setting('role.'+k));if(!r)r=await g.roles.create({name,color,reason:'Star Development setup'});db.set('role.'+k,r.id);roles[k]=r;
 }
 for(const [key,name,children] of cats){
   const priv=['customers','development','tickets'].includes(key);
   const common=[P.ViewChannel,P.ReadMessageHistory,P.SendMessages];
   const over=[{id:g.roles.everyone.id,allow:priv?[]:[P.ViewChannel,P.ReadMessageHistory,P.SendMessages],deny:priv?[P.ViewChannel]:[]},{id:me.id,allow:[...common,P.ManageChannels,P.EmbedLinks,P.AttachFiles]}];
   if(key==='customers')over.push({id:roles.customer.id,allow:common});
   if(key==='development'||key==='tickets')over.push({id:roles.developer.id,allow:common});
   if(key==='tickets')over.push({id:roles.support.id,allow:common});
   let cat=g.channels.cache.get(db.setting('category.'+key));if(!cat)cat=await g.channels.create({name,type:ChannelType.GuildCategory,permissionOverwrites:over});else await cat.permissionOverwrites.set(over);
   db.set('category.'+key,cat.id);
   for(const ck of children){
     const co=over.map(x=>({...x,allow:[...x.allow],deny:[...(x.deny||[])]}));
     if(readonly.has(ck)){co[0].allow=co[0].allow.filter(p=>p!==P.SendMessages);co[0].deny.push(P.SendMessages);for(const x of co.slice(2)){x.allow=x.allow.filter(p=>p!==P.SendMessages);x.deny.push(P.SendMessages);}}
     let ch=g.channels.cache.get(db.setting('channel.'+ck));if(!ch)ch=await g.channels.create({name:ck,type:ChannelType.GuildText,parent:cat.id,permissionOverwrites:co});else await ch.edit({parent:cat.id,permissionOverwrites:co});
     db.set('channel.'+ck,ch.id);
   }
 }
 const posts={
   welcome:{embeds:[eb('Welcome to Star Development','Explore Minecraft plugins and mods by **5stars4suko**. Browse the marketplace, get updates, or open a support ticket.')],components:[row(btn('shop:all:0','Browse products',ButtonStyle.Primary),btn('owned','My products'),btn('support','Get support'))]},
   rules:{embeds:[eb('Community rules','1. Be respectful and keep discussions appropriate.\n2. Do not share paid files, license keys or personal details.\n3. No spam, harassment, scams or unauthorized advertising.\n4. Use private support tickets for bugs and purchase issues.\n5. Follow Discord’s Terms and Community Guidelines.')]},
   announcements:{embeds:[eb('Official announcements','News, events, development progress and important updates will appear here.')]},
   plugins:{embeds:[eb('Minecraft Plugins','Browse plugin listings, supported versions, prices and downloads.')],components:[row(btn('shop:plugin:0','Browse plugins',ButtonStyle.Primary))]},
   mods:{embeds:[eb('Minecraft Mods','Browse client and server mods, versions, prices and downloads.')],components:[row(btn('shop:mod:0','Browse mods',ButtonStyle.Primary))]},
   support:supportPanel(),
   'bug-reports':{embeds:[eb('Bug reports','Include your Minecraft version, product version and relevant error logs.')],components:[row(btn('ticket:bug','Report a bug',ButtonStyle.Primary))]},
   'purchase-help':{embeds:[eb('Purchase help','For payments, downloads, licenses or refunds, open a private ticket. Never share payment credentials.')],components:[row(btn('ticket:purchase','Purchase assistance',ButtonStyle.Primary))]},
   'premium-downloads':{embeds:[eb('Your downloads','Access your purchased products and updates privately.')],components:[row(btn('owned','My products',ButtonStyle.Primary))]},
   'developer-panel':devPanel()
 };
 for(const [key,payload] of Object.entries(posts)){const ch=await bot.channel(key);if(!ch)continue;const saved=db.setting('panel.'+key);let m=saved?await ch.messages.fetch(saved).catch(()=>null):null;m=m?await m.edit(payload):await ch.send(payload);db.set('panel.'+key,m.id);}
 db.audit(actor,'server.setup',g.id);await bot.register();
}
