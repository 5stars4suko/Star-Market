import { DatabaseSync } from 'node:sqlite';
import { random, hash, now, id, slug, cents, snowflake } from './config.js';
const schema = `
PRAGMA foreign_keys=ON;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products(slug TEXT PRIMARY KEY,name TEXT NOT NULL,kind TEXT NOT NULL,description TEXT NOT NULL,versions TEXT NOT NULL,price INTEGER NOT NULL,license INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1,image TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS releases(id TEXT PRIMARY KEY,product TEXT REFERENCES products(slug),version TEXT NOT NULL,notes TEXT NOT NULL,filename TEXT NOT NULL,stored TEXT NOT NULL,size INTEGER NOT NULL,created INTEGER NOT NULL,UNIQUE(product,version));
CREATE TABLE IF NOT EXISTS bundles(slug TEXT PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL,products TEXT NOT NULL,price INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS discounts(code TEXT PRIMARY KEY,percent INTEGER NOT NULL,expires INTEGER,active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY,user TEXT NOT NULL,kind TEXT NOT NULL,item TEXT NOT NULL,products TEXT NOT NULL,amount INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'pending',session TEXT UNIQUE,payment TEXT,created INTEGER NOT NULL,paid INTEGER);
CREATE TABLE IF NOT EXISTS grants(id TEXT PRIMARY KEY,user TEXT NOT NULL,product TEXT REFERENCES products(slug),origin TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,UNIQUE(user,product,origin));
CREATE TABLE IF NOT EXISTS licenses(id TEXT PRIMARY KEY,user TEXT NOT NULL,product TEXT REFERENCES products(slug),keyhash TEXT UNIQUE NOT NULL,preview TEXT NOT NULL,max_devices INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activations(license TEXT REFERENCES licenses(id),device TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(license,device));
CREATE TABLE IF NOT EXISTS download_tokens(tokenhash TEXT PRIMARY KEY,user TEXT NOT NULL,release TEXT REFERENCES releases(id),expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(tokenhash TEXT PRIMARY KEY,user TEXT NOT NULL,csrf TEXT NOT NULL,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS oauth_states(tokenhash TEXT PRIMARY KEY,expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tickets(id TEXT PRIMARY KEY,channel TEXT UNIQUE,user TEXT NOT NULL,product TEXT NOT NULL,type TEXT NOT NULL,status TEXT NOT NULL,claimed TEXT,created INTEGER NOT NULL,closed INTEGER);
CREATE TABLE IF NOT EXISTS audits(id TEXT PRIMARY KEY,actor TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL,created INTEGER NOT NULL);
`;
export class Store {
  constructor(file){this.db=new DatabaseSync(file);this.db.exec(schema);}
  get(sql,...p){return this.db.prepare(sql).get(...p);}
  all(sql,...p){return this.db.prepare(sql).all(...p);}
  run(sql,...p){return this.db.prepare(sql).run(...p);}
  tx(fn){this.db.exec('BEGIN IMMEDIATE');try{const x=fn();this.db.exec('COMMIT');return x;}catch(e){this.db.exec('ROLLBACK');throw e;}}
  setting(k){return this.get('SELECT value FROM settings WHERE key=?',k)?.value;}
  set(k,v){this.run('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',k,String(v));}
  audit(actor,action,detail){this.run('INSERT INTO audits VALUES(?,?,?,?,?)',id(),String(actor),action,String(detail).slice(0,1000),now());}
  product(s){return this.get('SELECT * FROM products WHERE slug=?',s);}
  products(active=false){return this.all('SELECT * FROM products '+(active?'WHERE active=1 ':'')+'ORDER BY created DESC');}
  saveProduct(data,actor){
    const s=slug(data.slug), name=String(data.name||'').trim().slice(0,100);
    const kind=String(data.kind||'plugin'); if(!['plugin','mod'].includes(kind)||!name) throw Error('Name and valid product type required.');
    const price=cents(data.price), image=String(data.image||'').trim().slice(0,500);
    if(image&&!/^https:\/\//i.test(image))throw Error('Product image must use HTTPS.');
    this.run(`INSERT INTO products VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,kind=excluded.kind,description=excluded.description,versions=excluded.versions,price=excluded.price,license=excluded.license,active=excluded.active,image=excluded.image`,s,name,kind,String(data.description||'').slice(0,3500),String(data.versions||'').slice(0,300),price,data.license?1:0,data.active===false?0:1,image,now());
    this.audit(actor,'product.save',s);return this.product(s);
  }
  release(r){return this.get('SELECT * FROM releases WHERE id=?',r);}
  releases(p){return this.all('SELECT * FROM releases WHERE product=? ORDER BY created DESC',p);}
  addRelease(data,actor){
    const p=this.product(data.product);if(!p)throw Error('Product not found.');
    const v=String(data.version||'').trim().slice(0,60);if(!v)throw Error('Version required.');
    const rid=id();this.run('INSERT INTO releases VALUES(?,?,?,?,?,?,?,?)',rid,p.slug,v,String(data.notes||'').slice(0,4000),data.filename,data.stored,data.size,now());
    this.audit(actor,'release.publish',p.slug+' '+v);return this.release(rid);
  }
  saveBundle(data,actor){
    const s=slug(data.slug), name=String(data.name||'').trim().slice(0,100), items=[...new Set(String(data.products||'').split(',').map(x=>x.trim()).filter(Boolean))];
    if(!name||items.length<2||items.length>20||items.some(x=>!this.product(x)?.active))throw Error('Bundle requires a name and 2–20 existing active products.');
    const price=cents(data.price);if(!price)throw Error('Bundle price must be paid.');
    this.run('INSERT INTO bundles VALUES(?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET name=excluded.name,description=excluded.description,products=excluded.products,price=excluded.price,active=excluded.active',s,name,String(data.description||'').slice(0,3500),JSON.stringify(items),price,data.active===false?0:1);
    this.audit(actor,'bundle.save',s);return this.bundle(s);
  }
  bundle(s){return this.get('SELECT * FROM bundles WHERE slug=?',s);}
  bundles(active=false){return this.all('SELECT * FROM bundles '+(active?'WHERE active=1 ':'')+'ORDER BY name');}
  discount(data,actor){
    const code=String(data.code||'').trim().toUpperCase(), pct=Number(data.percent);
    if(!/^[A-Z0-9-]{3,30}$/.test(code)||!Number.isInteger(pct)||pct<1||pct>95)throw Error('Code must be 3–30 letters/numbers/hyphens, percent 1–95.');
    const exp=data.expires?Date.parse(data.expires):null;
    if(exp!==null&&!Number.isFinite(exp))throw Error('Invalid expiry.');
    this.run('INSERT INTO discounts VALUES(?,?,?,?) ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,expires=excluded.expires,active=excluded.active',code,pct,exp,data.active===false?0:1);this.audit(actor,'discount.save',code);
  }
  quote(kind,item,code){
    const p=kind==='bundle'?this.bundle(item):this.product(item);
    if(!p?.active)throw Error('Listing unavailable.');
    const products=kind==='bundle'?JSON.parse(p.products):[p.slug];
    if(products.some(s=>!this.product(s)?.active))throw Error('A product in this listing is unavailable.');
    let amount=p.price;
    if(code){const d=this.get('SELECT * FROM discounts WHERE code=?',String(code).trim().toUpperCase());if(!d?.active||(d.expires&&d.expires<=now()))throw Error('Invalid or expired discount code.');amount=Math.max(50,Math.round(amount*(100-d.percent)/100));}
    if(!p.price)throw Error('This product is free: use Download instead.');
    return {name:p.name,products,amount};
  }
  order(user,kind,item,code){
    const q=this.quote(kind,item,code), oid=id();
    if(q.products.every(p=>this.entitled(user,p)))throw Error('You already have access to every product in this listing.');
    this.run('INSERT INTO orders(id,user,kind,item,products,amount,created) VALUES(?,?,?,?,?,?,?)',oid,snowflake(user),kind,item,JSON.stringify(q.products),q.amount,now());return {...q,id:oid,user};
  }
  fulfill(orderId,session,payment,amount,currency){
    return this.tx(()=>{
      const o=this.get('SELECT * FROM orders WHERE id=?',orderId);
      if(!o||o.session!==session||o.amount!==amount||currency!=='usd')throw Error('Payment does not match recorded order.');
      if(o.status==='paid'||o.status==='refunded')return {user:o.user,changed:false};
      if(o.status!=='pending')throw Error('Order is not payable.');
      this.run("UPDATE orders SET status='paid',payment=?,paid=? WHERE id=?",payment||null,now(),o.id);
      for(const p of JSON.parse(o.products))this.grant(o.user,p,'order:'+o.id);
      this.audit(o.user,'order.paid',o.id);return {user:o.user,changed:true};
    });
  }
  refund(payment){
    return this.tx(()=>{
      const o=this.get("SELECT * FROM orders WHERE payment=? AND status='paid'",payment);if(!o)return null;
      this.run("UPDATE orders SET status='refunded' WHERE id=?",o.id);this.run('UPDATE grants SET active=0 WHERE origin=?','order:'+o.id);
      this.audit('stripe','order.refunded',o.id);return o.user;
    });
  }
  grant(user,product,origin='manual'){
    snowflake(user);if(!this.product(product))throw Error('Product not found.');
    this.run('INSERT INTO grants VALUES(?,?,?,?,?,?) ON CONFLICT(user,product,origin) DO UPDATE SET active=1',id(),user,product,origin,1,now());
  }
  revoke(user,p){this.run('UPDATE grants SET active=0 WHERE user=? AND product=?',user,p);this.run('UPDATE licenses SET active=0 WHERE user=? AND product=?',user,p);}
  entitled(user,p){const item=this.product(p);return !!item&&(item.price===0||!!this.get('SELECT id FROM grants WHERE user=? AND product=? AND active=1',user,p));}
  owned(user){return this.all('SELECT DISTINCT p.* FROM products p JOIN grants g ON g.product=p.slug WHERE g.user=? AND g.active=1 ORDER BY p.name',user);}
  issueLicense(user,p,max=1){
    const item=this.product(p);if(!item?.license||!this.entitled(user,p))throw Error('A license-enabled entitled product is required.');
    max=Number(max);if(!Number.isInteger(max)||max<1||max>25)throw Error('Device limit must be 1–25.');
    if(this.get('SELECT id FROM licenses WHERE user=? AND product=? AND active=1',user,p))throw Error('An active license already exists. Contact support to reset it.');
    const key='STAR-'+random(32);this.run('INSERT INTO licenses VALUES(?,?,?,?,?,?,?,?)',id(),user,p,hash(key),key.slice(0,12)+'…',max,1,now());return key;
  }
  validateLicense(key,product,device,activate=true){
    if(typeof key!=='string'||key.length>150||typeof device!=='string'||device.length<1||device.length>256)return {valid:false};
    return this.tx(()=>{
      const l=this.get('SELECT * FROM licenses WHERE keyhash=? AND product=? AND active=1',hash(key),product);
      if(!l||!this.entitled(l.user,l.product))return {valid:false};
      const d=hash(device), exists=this.get('SELECT device FROM activations WHERE license=? AND device=?',l.id,d);
      if(!exists){if(!activate)return {valid:false,reason:'not_activated'};const n=this.get('SELECT COUNT(*) n FROM activations WHERE license=?',l.id).n;if(n>=l.max_devices)return {valid:false,reason:'device_limit'};this.run('INSERT INTO activations VALUES(?,?,?)',l.id,d,now());}
      return {valid:true,product:l.product};
    });
  }
  download(user,releaseId){
    const r=this.release(releaseId);if(!r||!this.entitled(user,r.product))throw Error('No access to that release.');
    const token=random();this.run('INSERT INTO download_tokens VALUES(?,?,?,?)',hash(token),user,r.id,now()+5*60_000);return token;
  }
  resolveDownload(token){const t=this.get('SELECT * FROM download_tokens WHERE tokenhash=? AND expires>?',hash(token),now());if(!t)return null;const r=this.release(t.release);return r&&this.entitled(t.user,r.product)?r:null;}
  session(user){const token=random(),csrf=random();this.run('INSERT INTO sessions VALUES(?,?,?,?)',hash(token),user,csrf,now()+7*86400000);return {token,csrf};}
  getSession(token){return token?this.get('SELECT * FROM sessions WHERE tokenhash=? AND expires>?',hash(token),now()):null;}
  state(){const token=random();this.run('INSERT INTO oauth_states VALUES(?,?)',hash(token),now()+600000);return token;}
  consumeState(token){return !!this.run('DELETE FROM oauth_states WHERE tokenhash=? AND expires>?',hash(token),now()).changes;}
  clean(){for(const t of ['download_tokens','oauth_states','sessions'])this.run('DELETE FROM '+t+' WHERE expires<?',now());}
  stats(){return {products:this.get('SELECT COUNT(*) n FROM products WHERE active=1').n,orders:this.get("SELECT COUNT(*) n FROM orders WHERE status='paid'").n,revenue:this.get("SELECT COALESCE(SUM(amount),0) n FROM orders WHERE status='paid'").n,customers:this.get('SELECT COUNT(DISTINCT user) n FROM grants WHERE active=1').n,tickets:this.get("SELECT COUNT(*) n FROM tickets WHERE status='open'").n,releases:this.get('SELECT COUNT(*) n FROM releases').n};}
}
