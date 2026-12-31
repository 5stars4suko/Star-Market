import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
export const config = {
  token: process.env.DISCORD_TOKEN || '', clientId: process.env.DISCORD_CLIENT_ID || '',
  clientSecret: process.env.DISCORD_CLIENT_SECRET || '', guildId: process.env.GUILD_ID || '',
  memberEvents: /^(true|1|yes)$/i.test(process.env.ENABLE_MEMBER_EVENTS||''),
  developers: new Set((process.env.DEVELOPER_IDS || '').split(',').map(x=>x.trim()).filter(Boolean)),
  publicUrl: (process.env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
  port: Number(process.env.PORT || 3000), dataDir: path.resolve(process.env.DATA_DIR || './data'),
  stripeKey: process.env.STRIPE_SECRET_KEY || '', webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
  maxUpload: Number(process.env.MAX_UPLOAD_MB || 100) * 1024 * 1024
};
fs.mkdirSync(config.dataDir,{recursive:true});
fs.mkdirSync(path.join(config.dataDir,'releases'),{recursive:true});
export const random = (n=24) => crypto.randomBytes(n).toString('base64url');
export const hash = s => crypto.createHash('sha256').update(String(s)).digest('hex');
export const now = ()=>Date.now();
export const id = ()=>crypto.randomUUID();
export const slug = s => {
  s=String(s||'').trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(s)) throw Error('Use a 2–40 character slug with letters, numbers and hyphens.');
  return s;
};
export const snowflake = s => {
  if(!/^\d{16,22}$/.test(String(s))) throw Error('Enter a valid Discord user ID.');
  return String(s);
};
export const cents = s => {
  if(!/^\d+(\.\d{1,2})?$/.test(String(s))) throw Error('Enter a USD amount with at most two decimal places.');
  let n=Math.round(Number(s)*100);
  if(!Number.isSafeInteger(n)||n<0||n>10000000||(n>0&&n<50)) throw Error('Price must be free or between $0.50 and $100,000.');
  return n;
};
export const money = n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
export function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
export function safeName(s){return path.basename(String(s)).replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,150)||'download.bin';}
export function releasePath(stored){return path.join(config.dataDir,'releases',path.basename(stored));}
export function validPublicUrl(){try{const u=new URL(config.publicUrl);return u.origin===config.publicUrl&&(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname)));}catch{return false;}}
