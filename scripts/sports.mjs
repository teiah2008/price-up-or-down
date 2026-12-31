// Picks likely winners for upcoming games. Usage: node scripts/sports.mjs sports.json
// Every past game is predicted using only the games before it, so the track record is honest.
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const LEAGUES={
  nba:{name:'NBA',path:'basketball/nba',kalshi:'KXNBAGAME',months:[10,11,12,1,2,3,4,5,6],home:60,k:18,scale:12,draw:false},
  nfl:{name:'NFL',path:'football/nfl',kalshi:'KXNFLGAME',months:[9,10,11,12,1,2],home:40,k:24,scale:11},
  nhl:{name:'NHL',path:'hockey/nhl',kalshi:'KXNHLGAME',months:[10,11,12,1,2,3,4,5,6],home:30,k:8,scale:2.2}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
export async function json(url,tries=5){
  for(let k=0;;k++)try{
    const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0'},signal:AbortSignal.timeout(25000)});
    if(!r.ok)throw Error('HTTP '+r.status);return await r.json();
  }catch(e){if(k>=tries-1)throw Error(url.split('?')[0]+' '+e.message);await wait(3000*(k+1))}
}
// Months from the start of last season up to next month.
export function months(l,now){
  const y=now.getUTCFullYear(),m=now.getUTCMonth()+1,first=l.months[0],s=m>=first?y:y-1,out=[];
  for(let q=(s-1)*12+first-1;q<=y*12+m-1+(now.getUTCDate()>25?1:0);q++){const mm=q%12+1;if(l.months.includes(mm))out.push(Math.floor(q/12)+String(mm).padStart(2,'0'))}
  return out;
}
export async function games(l,now=new Date()){
  const seen=new Map();
  for(const m of months(l,now)){
    for(const e of (await json(`https://site.api.espn.com/apis/site/v2/sports/${l.path}/scoreboard?dates=${m}&limit=1000`)).events||[]){
      const c=e.competitions[0],h=c.competitors.find(t=>t.homeAway==='home'),a=c.competitors.find(t=>t.homeAway==='away');
      if(!h||!a||e.season?.type===1||/ALLSTAR/i.test(c.type?.abbreviation||''))continue;
      const side=t=>({id:t.team.id,code:t.team.abbreviation,name:t.team.displayName,record:t.records?.[0]?.summary||'',score:+t.score});
      seen.set(e.id,{id:e.id,at:Date.parse(e.date)/1000,season:e.season?.year,neutral:!!c.neutralSite,state:e.status.type.state,done:e.status.type.completed===true,home:side(h),away:side(a)});
    }
    await wait(250);
  }
  const all=[...seen.values()].sort((x,y)=>x.at-y.at),n={};for(const g of all)for(const t of [g.home.id,g.away.id])n[t]=(n[t]||0)+1;
  return all.filter(g=>n[g.home.id]>=8&&n[g.away.id]>=8);
}
const lg=p=>Math.log(p/(1-p)),sq=x=>1/(1+Math.exp(-x)),clamp=p=>Math.min(.97,Math.max(.03,p));
// Three bots. Each gives the home team's chance of winning.
export function predict(l,all){
  const T={},get=id=>T[id]??={elo:1500,w:0,n:0,last:[],season:0},edge=l.home/400*Math.LN10,out=[];
  for(const g of all){
    const h=get(g.home.id),a=get(g.away.id),e=g.neutral?0:edge;
    for(const t of [h,a])if(t.season!==g.season){t.elo=1500+(t.elo-1500)*.7;t.w=t.n=0;t.last=[];t.season=g.season}
    const rate=t=>(t.w+4)/(t.n+8),form=t=>t.last.reduce((q,m)=>q+m,0)/(t.last.length+4);
    const p={record:clamp(sq(lg(rate(h))-lg(rate(a))+e)),form:clamp(sq((form(h)-form(a))/l.scale*1.7+e)),rating:clamp(sq((h.elo-a.elo)/400*Math.LN10+e))};
    p.all=sq((lg(p.record)+lg(p.form)+lg(p.rating))/3);
    out.push({g,p,ready:Math.min(h.n,a.n)>=5});
    if(!g.done||!(g.home.score>=0)||g.home.score===g.away.score)continue;
    const m=g.home.score-g.away.score,win=m>0?1:0,x=l.k*Math.log(1+Math.abs(m)/l.scale*2)*(win-p.rating);
    h.elo+=x;a.elo-=x;h.n++;a.n++;h.w+=win;a.w+=1-win;
    const cut=l.scale*2,c=Math.max(-cut,Math.min(cut,m));h.last=[...h.last,c].slice(-10);a.last=[...a.last,-c].slice(-10);
  }
  return out;
}
export const finished=x=>x.ready&&x.g.done&&x.g.home.score!==x.g.away.score;
const right=(x,k)=>(x.p[k]>=.5)===(x.g.home.score>x.g.away.score);
export function record(list){
  const rate=(L,k)=>({n:L.length,right:L.filter(x=>right(x,k)).length}),sure=x=>Math.max(x.p.all,1-x.p.all);
  return {record:rate(list,'record'),form:rate(list,'form'),rating:rate(list,'rating'),all:rate(list,'all'),sure:rate(list.filter(x=>sure(x)>=.7),'all'),home:{n:list.length,right:list.filter(x=>x.g.home.score>x.g.away.score).length}};
}
// Kalshi tickers look like KXNBAGAME-27JAN03LALTOR-TOR. Team codes differ a little between the two sites.
const ALIAS={GS:'GSW',NO:'NOP',SA:'SAS',NY:'NYK',UTAH:'UTA',WSH:'WAS',LAR:'LA',JAX:'JAC',TB:'TBL',LA:'LAK',SJ:'SJS',NJ:'NJD',VGK:'VGK',MTL:'MTL',PHX:'PHX',CLS:'CBJ'};
export const codes=c=>[c,ALIAS[c]].filter(Boolean);
export function prices(markets){
  const E={};for(const m of markets){const [,ev,team]=m.ticker.split('-');(E[ev]??={})[team]=m}
  return g=>{
    const d=new Date((g.at-0)*1000).toLocaleDateString('en-US',{timeZone:'America/New_York',year:'2-digit',month:'short',day:'2-digit'}).toUpperCase().match(/(\w+) (\d+), (\d+)/),day=d[3]+d[1]+d[2];
    for(const a of codes(g.away.code))for(const h of codes(g.home.code)){const e=Object.entries(E).find(([k])=>k.startsWith(day)&&k.replace(/^\w{7}(\d{4})?/,'')===a+h);if(e?.[1][h]&&e[1][a])return{event:e[1][h].event_ticker,home:e[1][h],away:e[1][a]}}
    return null;
  };
}
// What a team did in its past games before a given time.
export function past(all,g,id,rival){
  const mine=all.filter(x=>x.season===g.season&&x.at<g.at&&x.done&&x.home.score!==x.away.score&&(x.home.id===id||x.away.id===id)),
    won=x=>(x.home.id===id)===(x.home.score>x.away.score),place=g.home.id===id?'home':'away',there=mine.filter(x=>x[place].id===id),met=mine.filter(x=>x.home.id===rival||x.away.id===rival);
  let run=0;for(const x of mine.slice().reverse()){const w=won(x)?1:-1;if(run&&Math.sign(run)!==w)break;run+=w}
  const margin=x=>(x.home.id===id?1:-1)*(x.home.score-x.away.score),ten=mine.slice(-10);
  return {last5:mine.slice(-5).map(x=>won(x)?'W':'L').join(''),run,place:there.filter(won).length+'-'+there.filter(x=>!won(x)).length,
    met:met.length?met.filter(won).length+'-'+met.filter(x=>!won(x)).length:'',rest:mine.length?Math.max(0,Math.round((g.at-mine.at(-1).at)/86400)-1):null,margin:ten.length?+(ten.reduce((q,x)=>q+margin(x),0)/ten.length).toFixed(1):0};
}
async function main(){
  const now=Date.now()/1000,file=process.argv[2]||'sports.json',out={updated:Math.round(now),leagues:{},games:[],results:{}};
  let old=null;try{old=JSON.parse(readFileSync(file))}catch{}
  if(old&&now-old.updated<3000&&!process.env.FORCE){console.log('Still fresh.');return}
  for(const [key,l] of Object.entries(LEAGUES)){
    try{
      const all=await games(l),pred=predict(l,all),season=Math.max(...pred.map(x=>x.g.season));
      out.leagues[key]={name:l.name,season:record(pred.filter(x=>finished(x)&&x.g.season===season)),last:record(pred.filter(x=>finished(x)&&x.g.season===season-1))};
      for(const {g} of pred)if(g.done&&g.at>now-14*86400)out.results[key+g.id]=g.home.score>g.away.score?'home':g.home.score<g.away.score?'away':'tie';
      let find=()=>null;
      try{find=prices((await json('https://api.elections.kalshi.com/trade-api/v2/markets?series_ticker='+l.kalshi+'&status=open&limit=1000',8)).markets)}catch(e){console.error('no Kalshi prices for',key,e.message)}
      const soon=pred.filter(x=>x.g.state==='pre'&&x.g.at>now-600&&x.g.at<now+(key==='nfl'?7:2)*86400);let priced=0;
      for(const {g,p} of soon){
        const k=find(g),cents=m=>{const b=+m.yes_bid_dollars,a=+m.yes_ask_dollars;return a>0&&a<1&&a-b<=.1?{mid:(a+b)/2,ask:a}:null},h=k&&cents(k.home),a=k&&cents(k.away);if(h&&a)priced++;
        const r=v=>Math.round(v*1000)/1000;
        out.games.push({id:key+g.id,league:key,at:g.at,home:{name:g.home.name,record:g.home.record,...past(all,g,g.home.id,g.away.id)},away:{name:g.away.name,record:g.away.record,...past(all,g,g.away.id,g.home.id)},
          p:{record:r(p.record),form:r(p.form),rating:r(p.rating),all:r(p.all)},kalshi:h&&a?{home:r(h.mid/(h.mid+a.mid)),askHome:h.ask,askAway:a.ask,event:k.event,series:l.kalshi,tickHome:k.home.ticker,tickAway:k.away.ticker}:null});
      }
      console.log(key,'finished',out.leagues[key].season.all,'last',out.leagues[key].last.all,'upcoming',soon.length,'with Kalshi price',priced);
    }catch(e){console.error(key,e.message)}
  }
  if(!Object.keys(out.leagues).length){console.error('No leagues loaded; keeping the previous file.');process.exit(1)}
  out.games.sort((x,y)=>x.at-y.at);writeFileSync(file,JSON.stringify(out));
}
if(import.meta.url===pathToFileURL(process.argv[1]||'').href)await main();
