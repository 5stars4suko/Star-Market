import {fileURLToPath} from 'node:url';
import {config} from './config.js';
export const V2=32768;
const bannerFile=fileURLToPath(new URL('../public/star-header.png',import.meta.url));
const bannerName='star-header.png';
const json=x=>typeof x?.toJSON==='function'?x.toJSON():x;
const text=content=>({type:10,content:String(content).slice(0,4000)});
const separator=()=>({type:14,divider:true,spacing:1});
const gallery=(url,description)=>({type:12,items:[{media:{url},description}]});
const https=url=>{try{return new URL(url).protocol==='https:';}catch{return false;}};
export function customMessage({title,body,image,banner,accent,buttonUrl,buttonText}){
 if(!title?.trim()||!body?.trim())throw Error('Title and content are required.');
 if(image&&!https(image)||banner&&!https(banner)||buttonUrl&&!https(buttonUrl))throw Error('Media and button links must use valid HTTPS URLs.');
 if(accent&&!/^#?[0-9a-fA-F]{6}$/.test(accent))throw Error('Accent color must be a hex code, e.g. #9566F4.');
 return {embeds:[{title:title.slice(0,200),description:body.slice(0,3500),color:accent?parseInt(accent.replace('#',''),16):0x9566F4,...(image?{image:{url:image}}:{})}],components:buttonUrl?[{type:1,components:[{type:2,style:5,label:(buttonText||'Learn more').slice(0,80),url:buttonUrl}]}]:[],...(banner?{banner}: {})};
}
export function rich(message,{banner=!!message.embeds?.length,edit=false,legacy=false}={}){
 const e=json(message.embeds?.[0])||{},items=[],files=[];let remaining=4000;
 function take(t){t=String(t||'');const v=t.length>remaining?t.slice(0,Math.max(0,remaining-1))+'…':t;remaining=Math.max(0,remaining-v.length);return v;}
 function add(t){if(remaining>0&&String(t||'').trim())items.push(text(take(t)));}
 if(banner){
   const url=message.banner&&https(message.banner)?message.banner:config.publicUrl.startsWith('https://')?config.publicUrl+'/'+bannerName:'attachment://'+bannerName;
   if(url.startsWith('attachment://'))files.push({attachment:bannerFile,name:bannerName});
   items.push(gallery(url,'Star Development branded header'));
 }
 if(message.content)add(message.content);
 const description=String(e.description||''),descLimit=e.fields?.length?1800:3500;
 const heading=[e.title?'## '+e.title:'',description.length>descLimit?description.slice(0,descLimit-1)+'…':description].filter(Boolean).join('\n');
 if(heading&&remaining){if(e.thumbnail?.url&&https(e.thumbnail.url))items.push({type:9,components:[text(take(heading))],accessory:{type:11,media:{url:e.thumbnail.url}}});else add(heading);}
 if(e.fields?.length){
   items.push(separator());let block='';
   for(const f of e.fields){const part='**'+f.name+'**\n'+f.value;if(block.length+part.length+2>3500){add(block);block='';}block+=(block?'\n\n':'')+part;}add(block);
 }
 if(e.image?.url&&https(e.image.url)){items.push(separator(),gallery(e.image.url,'Product artwork'));}
 if(e.footer?.text)add('-# '+e.footer.text);
 if(message.components?.length){if(items.length>0)items.push(separator());items.push(...message.components.map(json));}
 if(!items.length)add('Done.');
 const payload={flags:V2,components:[{type:17,accent_color:e.color??0x9566F4,components:items}],allowedMentions:message.allowedMentions||{parse:[]}};
 if(files.length)payload.files=files;
 if(edit){payload.attachments=[];if(legacy){payload.content=null;payload.embeds=[];}}
 return payload;
}
