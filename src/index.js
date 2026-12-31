import path from 'node:path';
import {config,validPublicUrl} from './config.js';
import {Store} from './store.js';
import {Commerce} from './commerce.js';
import {StarBot} from './bot.js';
import {createWeb} from './web.js';
if(!config.token||!config.clientId||!config.guildId){console.error('DISCORD_TOKEN, DISCORD_CLIENT_ID and GUILD_ID must be configured. Copy .env.example to .env.');process.exit(1);}
if(!validPublicUrl())throw Error('PUBLIC_URL must be an HTTPS origin or localhost.');
if(!Number.isFinite(config.maxUpload)||config.maxUpload<1024*1024||config.maxUpload>1024*1024*1024)throw Error('MAX_UPLOAD_MB must be between 1 and 1024.');
const store=new Store(path.join(config.dataDir,'star.sqlite'));
const commerce=new Commerce(store),bot=new StarBot(store,commerce);
const app=createWeb(store,commerce,bot);
await bot.start();
const server=app.listen(config.port,()=>console.log('Star Development web server listening on '+config.port));
setInterval(()=>store.clean(),3600000).unref();
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{server.close();bot.client.destroy();store.db.close();process.exit(0);});
