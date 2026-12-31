export const defaultWelcome='Welcome {user} to **{server}**! You are member **#{membercount}**. Explore {shop} and ask for help in {support}.';
export const welcomeKeys=['user','username','server','membercount','shop','support','rules'];
export function welcomeText(template,values){
 return String(template||defaultWelcome).replace(/\{([a-z]+)\}/g,(match,key)=>welcomeKeys.includes(key)?String(values[key]??match):match).slice(0,1900);
}
export function welcomeValues(member,guild,db){
 const ch=(k,fallback)=>db.setting('channel.'+k)?'<#'+db.setting('channel.'+k)+'>':fallback;
 return {user:'<@'+member.id+'>',username:member.user?.username||'new member',server:guild.name,membercount:guild.memberCount,shop:ch('plugins','#plugins'),support:ch('support','#support-center'),rules:ch('rules','#rules')};
}
