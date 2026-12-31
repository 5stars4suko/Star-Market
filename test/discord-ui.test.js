import test from 'node:test';
import assert from 'node:assert/strict';
import {rich,V2,customMessage} from '../src/rich.js';
import {welcomeText,welcomeValues,defaultWelcome} from '../src/welcome.js';
import {Store} from '../src/store.js';
test('welcome placeholders expand, unknown placeholders stay literal, content is bounded',()=>{
 const s=new Store(':memory:');s.set('channel.plugins','123456789012345678');s.set('channel.support','234567890123456789');
 const values=welcomeValues({id:'345678901234567890',user:{username:'Hunter'}},{name:'Star Development',memberCount:123},s);
 assert.equal(welcomeText('Hi {username} {user}, welcome to {server}! #{membercount} {shop} {support} {unknown}',values),'Hi Hunter <@345678901234567890>, welcome to Star Development! #123 <#123456789012345678> <#234567890123456789> {unknown}');
 assert.ok(welcomeText(defaultWelcome,values).includes('Star Development'));
 assert.ok(welcomeText('x'.repeat(5000),values).length<=1900);s.db.close();
});
function flat(components){let a=[];for(const x of components||[]){a.push(x);if(x.components)a.push(...flat(x.components));if(x.accessory)a.push(x.accessory);}return a;}
test('rich container keeps gallery, headings, separators, images and button within limits',()=>{
 const custom=customMessage({title:'Product update',body:'News '.repeat(750),image:'https://example.com/product.png',banner:'https://example.com/banner.png',accent:'#9365F6',buttonUrl:'https://example.com/shop',buttonText:'Shop'});
 const m=rich(custom),all=flat(m.components);assert.equal(m.flags,V2);assert.equal(m.components[0].type,17);assert.equal(m.components[0].accent_color,0x9365F6);assert.equal(all.filter(x=>x.type===12).length,2);assert.equal(all.filter(x=>x.type===2).length,1);assert.ok(all.some(x=>x.type===14));assert.ok(all.filter(x=>x.type===10).reduce((n,x)=>n+x.content.length,0)<=4000);assert.ok(all.length<=40);assert.equal(m.embeds,undefined);assert.equal(m.content,undefined);assert.throws(()=>customMessage({title:'x',body:'y',buttonUrl:'javascript:alert(1)'}));
});
test('legacy migration clears old content, V2 edit stays component-only, long product fields are bounded',()=>{
 const msg={embeds:[{title:'Product',description:'x'.repeat(4500),fields:Array.from({length:6},(_,i)=>({name:'Field '+i,value:'v'.repeat(1024)}))}],components:[]};
 const m=rich(msg,{edit:true,legacy:true}),v=rich(msg,{edit:true});assert.equal(m.content,null);assert.deepEqual(m.embeds,[]);assert.equal(v.content,undefined);assert.equal(v.embeds,undefined);assert.ok(flat(v.components).filter(x=>x.type===10).reduce((n,x)=>n+x.content.length,0)<=4000);
});
let discordAvailable=true;
try{await import('discord.js');}catch(e){if(e.code==='ERR_MODULE_NOT_FOUND')discordAvailable=false;else throw e;}
test('Discord command and panel builders serialize with valid component sizes',{skip:!discordAvailable},async()=>{
 const {commands}=await import('../src/commands.js'),panels=await import('../src/panels.js');
 const db=new Store(':memory:'),user='123456789012345678';
 db.saveProduct({slug:'cosmic-gear',name:'Cosmic Gear',kind:'plugin',description:'Powerful server plugin',versions:'1.21.11',price:'0',license:false},user);
 db.addRelease({product:'cosmic-gear',version:'1.0',notes:'Release',filename:'gear.jar',stored:'x.bin',size:1},user);
 for(const cmd of commands)assert.ok(cmd.toJSON().name);
 const all=[...Object.values(panels.communityPanels(db)),...['home','catalog','product','releases','customers','community','analytics'].map(s=>panels.devPanel(db,s)),panels.shopPanel(db),panels.productPanel(db,'cosmic-gear',user),panels.ownedPanel(db,user),panels.downloadPanel(db,user,'cosmic-gear')];
 for(const panel of all){const m=rich(panel);assert.ok(flat(m.components).length<=40);assert.ok(flat(m.components).filter(x=>x.type===10).reduce((n,x)=>n+x.content.length,0)<=4000);}
 db.db.close();
});
