// The collector bots. Each one gathers free public daily numbers that can move Bitcoin, Ethereum or gold.
// Usage: node scripts/data.mjs data.json history.json
// data.json is small (last 60 days, for the app). history.json has everything (for testing).
import {readFileSync,writeFileSync} from 'node:fs';
const DAY=86400,now=Math.floor(Date.now()/1000),day=t=>new Date(t*1000).toISOString().slice(0,10),nap=ms=>new Promise(r=>setTimeout(r,ms));
async function get(url,kind='json'){
  let last;
  for(let k=0;k<2;k++)try{
    const r=await fetch(url,{headers:{'User-Agent':'Mozilla/5.0 (compatible; data-reader)',Accept:'*/*'},signal:AbortSignal.timeout(12000)});
    if(!r.ok)throw Error('HTTP '+r.status);
    return await r[kind]();
  }catch(e){last=e;await nap(1500*(k+1))}
  throw Error(new URL(url).hostname+': '+last.message);
}
const daily=(rows,how='last')=>{const m={};for(const [t,v] of rows)if(Number.isFinite(v)){const d=day(t);(m[d]??=[]).push(v)}return Object.fromEntries(Object.entries(m).map(([d,v])=>[d,how==='mean'?v.reduce((a,b)=>a+b,0)/v.length:v.at(-1)]))};
const fred=async id=>Object.fromEntries((await get('https://fred.stlouisfed.org/graph/fredgraph.csv?cosd=2016-01-01&id='+id,'text')).trim().split('\n').slice(1).map(l=>l.split(',')).filter(x=>x[1]&&Number.isFinite(+x[1])).map(([d,v])=>[d,+v]));
async function deribit(path,step,from,read){ // walks through the history in pieces
  const out=[];for(let s=from;s<now;s+=step){const r=await get('https://www.deribit.com/api/v2/public/'+path+'&start_timestamp='+s*1000+'&end_timestamp='+Math.min(now,s+step)*1000);out.push(...read(r.result));await nap(120)}return out}
// Two sources for the same thing: use the second when the first fails.
const either=(...f)=>async()=>{let e;for(const x of f)try{return await x()}catch(q){e=q;console.log('trying the next source:',q.message)}throw e};
const cboe=id=>async()=>Object.fromEntries((await get('https://cdn.cboe.com/api/global/us_indices/daily_prices/'+id+'_History.csv','text')).trim().split('\n').slice(1).map(l=>l.trim().split(',')).map(x=>[x[0].replace(/(\d+)\/(\d+)\/(\d+)/,'$3-$1-$2'),+x.at(-1)]).filter(x=>x[0]>='2016'&&x[1]>0));
const euro=async()=>Object.fromEntries(Object.entries((await get('https://api.frankfurter.dev/v1/2016-01-01..?base=USD&symbols=EUR')).rates).map(([d,v])=>[d,v.EUR]));
const START=Date.parse('2019-05-01')/1000,quick=process.env.QUICK==='1',since=quick?now-70*DAY:START;
const fund=a=>async()=>daily(await deribit('get_funding_rate_history?instrument_name='+a+'-PERPETUAL',28*DAY,since,r=>r.map(x=>[x.timestamp/1000-1,x.interest_8h])),'mean');
const jump=a=>async()=>daily(await deribit('get_volatility_index_data?currency='+a+'&resolution=1D',300*DAY,Math.max(since,Date.parse('2021-03-24')/1000),r=>r.data.map(x=>[x[0]/1000,x[4]])));
const chain=(a,m)=>async()=>{
  let url='https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets='+a+'&metrics='+m+'&frequency=1d&page_size=10000&start_time='+day(quick?now-90*DAY:Date.parse('2016-01-01')/1000),o={};
  while(url){const r=await get(url);for(const x of r.data)if(x[m])o[x.time.slice(0,10)]=+x[m];url=r.next_page_url;await nap(700)}return o};
const BOTS={
  mood:{name:'Mood bot',says:'How scared or greedy crypto traders feel',series:{
    fear:async()=>daily((await get('https://api.alternative.me/fng/?limit='+(quick?90:0))).data.map(x=>[+x.timestamp,+x.value]).reverse())}},
  traders:{name:'Big traders bot',says:'What traders using borrowed money pay, and how big a move options expect',series:{fundbtc:fund('BTC'),fundeth:fund('ETH'),jumpbtc:jump('BTC'),jumpeth:jump('ETH')}},
  world:{name:'Stocks and dollar bot',says:'US stocks, stock market fear, the dollar and interest rates',series:{
    stocks:either(cboe('SPX'),()=>fred('SP500')),vix:either(cboe('VIX'),()=>fred('VIXCLS')),goldfear:cboe('GVZ'),dollar:euro,rate10:()=>fred('DGS10'),real10:()=>fred('DFII10')}},
  chain:{name:'Blockchain bot',says:'How busy the Bitcoin and Ethereum networks are, and coins moving to exchanges',series:Object.fromEntries(['btc','eth'].flatMap(a=>[['busy','AdrActCnt'],['in','FlowInExNtv'],['out','FlowOutExNtv'],['value','CapMVRVCur']].map(([k,m])=>[k+a,chain(a,m)])))},
  cash:{name:'Crypto money bot',says:'Digital dollars waiting to buy crypto, and money inside crypto apps',series:{
    coins:async()=>daily((await get('https://stablecoins.llama.fi/stablecoincharts/all')).map(x=>[+x.date,+x.totalCirculatingUSD.peggedUSD])),
    apps:async()=>daily((await get('https://api.llama.fi/v2/historicalChainTvl')).map(x=>[+x.date,+x.tvl]))}}};
const [small='data.json',big='history.json']=process.argv.slice(2);
let old={};try{old=JSON.parse(readFileSync(big,'utf8')).series||{}}catch{}
const series={},bots={},END=Date.now()+150000; // never hold up the news and sports
await Promise.all(Object.entries(BOTS).map(async([k,b])=>{
  let ok=0;const n=Object.keys(b.series).length;
  for(const [s,f] of Object.entries(b.series)){
    try{const v=await Promise.race([f(),nap(Math.max(1000,Math.min(75000,END-Date.now()))).then(()=>{throw Error('took too long')})]);if(!Object.keys(v).length)throw Error('empty');series[s]={...old[s],...v};ok++}
    catch(e){console.log('::warning::'+s+' '+e.message);if(old[s])series[s]=old[s]} // keep the last good numbers
    const q=Object.keys(series[s]||{}).sort();console.log(k,s,q.length,q[0],q.at(-1),series[s]?.[q.at(-1)]);
  }
  bots[k]={name:b.name,says:b.says,ok,of:n};
}));
if(!Object.values(bots).some(b=>b.ok)){console.error('No data at all; keeping the previous files.');process.exit(1)}
const round=o=>Object.fromEntries(Object.keys(o).sort().map(d=>[d,+o[d].toPrecision(7)])),cut=day(now-60*DAY);
for(const s in series)series[s]=round(series[s]);
writeFileSync(big,JSON.stringify({updated:now,series}));
writeFileSync(small,JSON.stringify({updated:now,bots,series:Object.fromEntries(Object.entries(series).map(([s,o])=>[s,Object.fromEntries(Object.entries(o).filter(([d])=>d>=cut))]))}));
process.exit(0);
