// Collects recent headlines and works out whether they sound good or bad for each price.
// Usage: node scripts/news.mjs news.json
import {writeFileSync} from 'node:fs';
const google=q=>'https://news.google.com/rss/search?q='+encodeURIComponent(q+' when:1d')+'&hl=en-US&gl=US&ceid=US:en';
const ASSETS={
  btc:{match:/\b(bitcoin|btc|crypto\w*)\b/i,feeds:[google('bitcoin'),google('bitcoin price')]},
  eth:{match:/\b(ethereum|ether|eth|crypto\w*)\b/i,feeds:[google('ethereum'),google('ethereum price')]},
  gold:{match:/\bgold\b/i,not:/gold (medal|cup|coast|glove|card|star|rush|standard|diggers?)|golden/i,feeds:[google('gold price'),google('gold prices ounce')]}};
const SHARED=['https://www.coindesk.com/arc/outboundfeeds/rss/','https://cointelegraph.com/rss'];
const UP=/\b(surg\w*|soar\w*|rall(y|ies|ied|ying)|jump\w*|gain(s|ed|ing)?|ris(e|es|ing)|rose|climb\w*|record high|all-time high|bull(s|ish)?|rebound\w*|recover\w*|breakout|inflows?|upgrad\w*|approv\w*|adopt\w*|boost\w*|tops?|higher|optimis\w*|accumulat\w*|outperform\w*|rate cuts?)\b/gi;
const DOWN=/\b(crash\w*|plung\w*|plummet\w*|tumbl\w*|slump\w*|drop\w*|fall(s|ing|en)?|fell|slid(e|es|ing)?|sink\w*|sank|los(s|ses|es|ing)|lower|bear(s|ish)?|outflows?|sell-?off|liquidat\w*|hack\w*|exploit\w*|lawsuit|sues?|ban(s|ned)?|fraud|scam|fears?|warn\w*|risks?|downgrad\w*|recession|hawk\w*|worst|weak\w*|declin\w*|dips?|rate hikes?)\b/gi;
const plain=s=>s.replace(/<!\[CDATA\[|\]\]>/g,'').replace(/<[^>]*>/g,'').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(+n)).replace(/&#x([\da-f]+);/gi,(_,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&(lt|gt|quot|apos|nbsp);/g,(_,k)=>({lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[k]).replace(/&amp;/g,'&').replace(/\s+/g,' ').trim();
async function feed(url){
  for(let k=0;k<2;k++)try{
    const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; rss-reader)'},signal:AbortSignal.timeout(20000)}),x=await r.text();
    const items=x.match(/<item[\s>][\s\S]*?<\/item>/g);
    if(!r.ok||!items)throw Error('HTTP '+r.status+', no headlines');
    const get=(i,t)=>plain(i.match(new RegExp('<'+t+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+t+'>'))?.[1]??'');
    return items.map(i=>({title:get(i,'title'),url:get(i,'link'),at:Date.parse(get(i,'pubDate'))/1000,from:get(i,'source')||new URL(url).hostname.replace('www.','')}));
  }catch(e){console.error(url,e.message);await new Promise(r=>setTimeout(r,2000))}
  return [];
}
export const score=t=>Math.sign((t.match(UP)||[]).length-(t.match(DOWN)||[]).length);
const now=Date.now()/1000,shared=(await Promise.all(SHARED.map(feed))).flat(),assets={};
for(const [k,a] of Object.entries(ASSETS)){
  const seen=new Set(),list=[];
  for(const n of [...(await Promise.all(a.feeds.map(feed))).flat(),...shared]){
    const id=n.title.replace(/ - [^-]*$/,'').toLowerCase().slice(0,60);
    if(!n.title||!a.match.test(n.title)||a.not?.test(n.title)||!(now-n.at<86400&&n.at<now+3600)||!/^https:\/\//.test(n.url)||seen.has(id))continue;
    seen.add(id);list.push({...n,title:n.title.slice(0,160),score:score(n.title)});
  }
  list.sort((x,y)=>y.at-x.at);
  const good=list.filter(n=>n.score>0).length,bad=list.filter(n=>n.score<0).length,mood=good+bad?(good-bad)/(good+bad):0;
  assets[k]={total:list.length,good,bad,mood:+mood.toFixed(2),side:good+bad>=6&&Math.abs(mood)>=.15?Math.sign(mood):0,
    top:[...list.filter(n=>n.score),...list.filter(n=>!n.score)].slice(0,5)};
  console.log(k,list.length,'headlines, good',good,'bad',bad,'side',assets[k].side);
}
if(!Object.values(assets).some(a=>a.total)){console.error('No headlines at all; keeping the previous file.');process.exit(1)}
writeFileSync(process.argv[2]||'news.json',JSON.stringify({updated:Math.round(now),assets}));
