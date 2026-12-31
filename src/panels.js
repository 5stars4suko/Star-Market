import {EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,StringSelectMenuBuilder,ModalBuilder,TextInputBuilder,TextInputStyle} from 'discord.js';
import {money} from './config.js';
export const eb=(title,description)=>new EmbedBuilder().setColor(0x8F66E9).setTitle(title).setDescription(description).setFooter({text:'STAR DEVELOPMENT  •  5stars4suko'});
export const btn=(cid,label,style=ButtonStyle.Secondary)=>new ButtonBuilder().setCustomId(cid).setLabel(label).setStyle(style);
export const row=(...c)=>new ActionRowBuilder().addComponents(...c);
export const link=(label,url)=>row(new ButtonBuilder().setLabel(label).setStyle(ButtonStyle.Link).setURL(url));
export const modal=(cid,title,fields)=>new ModalBuilder().setCustomId(cid).setTitle(title).addComponents(...fields.map(([k,label,required=true,long=false])=>row(new TextInputBuilder().setCustomId(k).setLabel(label).setStyle(long?TextInputStyle.Paragraph:TextInputStyle.Short).setRequired(required).setMaxLength(long?3500:100))));
export const devPanel=()=>({embeds:[eb('Developer Control Center','Manage your marketplace, releases, customers and server.')],components:[row(btn('dev:product','Create / update product',ButtonStyle.Primary),btn('dev:bundle','Create bundle'),btn('dev:discount','Create discount')),row(btn('dev:grant','Grant access'),btn('dev:stats','Analytics'),btn('dev:release','Publish release')),row(btn('dev:licenses','License manager'),btn('dev:dashboard','Web dashboard'),btn('dev:setup','Repair server'))]});
export const supportPanel=()=>({embeds:[eb('Support Center','Open a private ticket. Describe the product and issue there.')],components:[row(btn('ticket:general','General support',ButtonStyle.Primary),btn('ticket:bug','Report bug'),btn('ticket:purchase','Purchase help'))]});
function paginate(list,page,prefix){let pages=Math.max(1,Math.ceil(list.length/25));page=Math.max(0,Math.min(page,pages-1));return {page,pages,items:list.slice(page*25,page*25+25),nav:pages>1?[row(btn(prefix+(page-1),'Previous').setDisabled(page===0),btn(prefix+(page+1),'Next').setDisabled(page===pages-1))]:[]};}
function select(cid,placeholder,items){return row(new StringSelectMenuBuilder().setCustomId(cid).setPlaceholder(placeholder).addOptions(items));}
export function shopPanel(store,kind='all',page=0){
  let list=store.products(true).filter(p=>kind==='all'||p.kind===kind).map(p=>({...p,type:'p'}));
  if(kind==='all'||kind==='bundle')list.push(...store.bundles(true).map(p=>({...p,type:'b'})));
  const p=paginate(list,page,'shop:'+kind+':'),c=[];
  if(p.items.length)c.push(select('shopselect','Choose a listing',p.items.map(x=>({label:x.name.slice(0,100),value:x.type+':'+x.slug,description:(x.type==='b'?'Bundle':x.kind)+' • '+(x.price?money(x.price):'Free')}))));
  c.push(row(btn('shop:all:0','All'),btn('shop:plugin:0','Plugins'),btn('shop:mod:0','Mods'),btn('shop:bundle:0','Bundles')),...p.nav);
  return {embeds:[eb('Star Marketplace',list.length?'Choose a listing. Page '+(p.page+1)+' of '+p.pages:'Nothing published yet.')],components:c};
}
export function productPanel(store,s,user,bundle=false){
 const p=bundle?store.bundle(s):store.product(s);if(!p||(!p.active&&!(!bundle&&store.entitled(user,s))))throw Error('Listing unavailable.');
 const e=eb(p.name,p.description||'No description.').addFields({name:'Price',value:p.price?money(p.price):'Free',inline:true});
 if(bundle)e.addFields({name:'Includes',value:JSON.parse(p.products).map(x=>store.product(x)?.name||x).join('\n').slice(0,1024)});
 else{e.addFields({name:'Minecraft versions',value:p.versions||'Not specified',inline:true},{name:'License',value:p.license?'Required':'Not required',inline:true},{name:'Latest release',value:store.releases(s)[0]?.version||'Not published'});if(p.image)e.setThumbnail(p.image);}
 const buttons=[];
 if(bundle||!store.entitled(user,s))buttons.push(btn('buy:'+(bundle?'b':'p')+':'+s,'Purchase',ButtonStyle.Primary));
 else{buttons.push(btn('download:'+s,'Download',ButtonStyle.Primary));if(p.license)buttons.push(btn('license:'+s,'Create license'));}
 buttons.push(btn('support','Support'));return {embeds:[e],components:[row(...buttons)]};
}
export function ownedPanel(store,user,page=0){
 const list=[...new Map([...store.owned(user),...store.products(true).filter(p=>!p.price)].map(x=>[x.slug,x])).values()],p=paginate(list,page,'owned:'),c=[];
 if(p.items.length)c.push(select('ownedselect','Choose your product',p.items.map(x=>({label:x.name,value:x.slug,description:x.price?'Purchased':'Free'}))));
 c.push(...p.nav,row(btn('shop:all:0','Browse marketplace')));return {embeds:[eb('My Products',list.length?'Choose a product. Page '+(p.page+1)+' of '+p.pages:'No purchases yet.')],components:c};
}
export function downloadPanel(store,user,s,page=0){
 if(!store.entitled(user,s))throw Error('No access to this product.');const list=store.releases(s);if(!list.length)throw Error('No builds published yet.');
 const p=paginate(list,page,'downloads:'+s+':');return {embeds:[eb(store.product(s).name+' downloads','Select a version. Links expire after five minutes.')],components:[select('downloadselect','Choose a release',p.items.map((r,i)=>({label:r.version,value:r.id,description:(p.page===0&&i===0?'Latest • ':'')+r.filename.slice(0,80)}))),...p.nav]};
}
export function statsPanel(store){const s=store.stats();return {embeds:[eb('Marketplace analytics','Current marketplace snapshot').addFields(...[['Products',s.products],['Paid orders',s.orders],['Gross paid sales',money(s.revenue)],['Customers',s.customers],['Releases',s.releases],['Open tickets',s.tickets]].map(([name,v])=>({name,value:String(v),inline:true})))]};}
