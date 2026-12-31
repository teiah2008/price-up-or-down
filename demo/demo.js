// Trades Kalshi's 15-minute Bitcoin and Ethereum rounds on Kalshi's DEMO site, with fake money only.
// It can only talk to the demo addresses below. It has no way to reach a real Kalshi account.
const fs=require('fs'),path=require('path'),crypto=require('crypto'),rl=require('readline');
const {Bot}=require('./bot.js');
const TEST=process.env.DEMO_TEST; // a stand-in on this computer, used only by the automatic checks
if(TEST&&!/^http:\/\/127\.0\.0\.1:\d+$/.test(TEST))throw Error('Test address must be this computer');
const READ=TEST||'https://external-api-read.demo.kalshi.co',WRITE=TEST||'https://external-api.demo.kalshi.co',COIN=TEST||'https://api.exchange.coinbase.com',API='/trade-api/v2';
const K=Bot.KALSHI,PACE=TEST?200:5000,HERE=process.argv[2]||__dirname,COINS={BTC:'KXBTC15M',ETH:'KXETH15M'},NAME={BTC:'Bitcoin',ETH:'Ethereum'};
const now=()=>Date.now()/1000,wait=ms=>new Promise(r=>setTimeout(r,ms)),money=n=>(n<0?'-':'')+'$'+Math.abs(n).toFixed(2),say=t=>console.log(new Date().toLocaleTimeString()+'  '+t);
let key,id,stopping=false;
async function call(method,p,body){
  const t=String(Date.now()),full=API+p,msg=Buffer.from(t+method+full.split('?')[0]);
  const sig=key.asymmetricKeyType==='ed25519'?crypto.sign(null,msg,key):crypto.sign('sha256',msg,{key,padding:crypto.constants.RSA_PKCS1_PSS_PADDING,saltLength:crypto.constants.RSA_PSS_SALTLEN_DIGEST});
  const r=await fetch((method==='GET'?READ:WRITE)+full,{method,signal:AbortSignal.timeout(15000),headers:{'Content-Type':'application/json','KALSHI-ACCESS-KEY':id,'KALSHI-ACCESS-TIMESTAMP':t,'KALSHI-ACCESS-SIGNATURE':sig.toString('base64')},body:body&&JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok){const e=d.error||d,x=Error(e.message||e.code||'error '+r.status);x.code=e.code;x.status=r.status;throw x}
  return d;
}
const get=async u=>{const r=await fetch(u,{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('error '+r.status);return r.json()};
const held=async ticker=>+((await call('GET','/portfolio/positions?ticker='+ticker)).market_positions||[]).find(p=>p.ticker===ticker)?.position_fp||0;
// Buy or sell right away at the price shown or not at all. Side 1 = up (YES), -1 = down (NO).
// Kalshi quotes everything as the YES price, so buying NO means selling YES.
async function order(ticker,side,buy,count,yes){
  const before=await held(ticker),bid=buy===(side>0);
  const body={ticker,client_order_id:crypto.randomUUID(),side:bid?'bid':'ask',count:count.toFixed(2),price:yes.toFixed(4),time_in_force:'immediate_or_cancel',self_trade_prevention_type:'taker_at_cross',...(buy?{}:{reduce_only:true})};
  try{const r=await call('POST','/portfolio/events/orders',body),n=+r.fill_count,p=+(r.average_fill_price??yes);return{n,price:side>0?p:1-p,fee:n*+(r.average_fee_paid??Bot.kalshiFee(yes))}}
  catch(e){
    if(e.status&&e.status<500&&e.status!==408)throw e;
    // No clear answer from Kalshi: never send it again, look at what we really hold instead.
    await wait(TEST?100:3000);const n=Math.abs(await held(ticker)-before);return{n,price:side>0?yes:1-yes,fee:n*Bot.kalshiFee(yes)};
  }
}
// The 15-minute rounds keep their money in a separate part of the account. Move fake money there if it is short.
async function fund(shard,need){
  const b=(await call('GET','/portfolio/balance')).balance_breakdown||[],have=b.find(x=>x.exchange_index===shard);
  if(!b.length||have&&+have.balance>=need)return true;
  const from=b.filter(x=>x.exchange_index!==shard).sort((x,y)=>y.balance-x.balance)[0],give=Math.min(Math.max(need*5,25),Math.floor(+from?.balance||0));
  if(give<need)return false;
  await call('POST','/portfolio/intra_exchange_instance_transfer',{source:'event_contract',destination:'event_contract',amount:Math.round(give*1e4),source_exchange_shard:from.exchange_index,destination_exchange_shard:shard,client_transfer_id:crypto.randomUUID()});
  say('Moved '+money(give)+' of demo money to where the 15-minute rounds are traded.');
  for(let i=0;i<10;i++){await wait(TEST?50:2000);const x=((await call('GET','/portfolio/balance')).balance_breakdown||[]).find(x=>x.exchange_index===shard);if(x&&+x.balance>=need)return true}
  return false;
}
async function vol(c){ // how jumpy the price has been over the last 45 minutes
  const e=Math.floor(now()/60)*60,d=(await get(COIN+'/products/'+c+'-USD/candles?granularity=60&start='+(e-2700)+'&end='+e)).filter(x=>x[0]<e).sort((a,b)=>a[0]-b[0]),m=d.slice(1).map((x,i)=>Math.log(x[4]/d[i][4]));
  return m.length>15?Math.sqrt(m.reduce((s,y)=>s+y*y,0)/m.length):0;
}
const S={n:0,won:0,sum:0,open:{},cool:{},vol:{}};
function done(c,t,n,out,fee,why){
  const share=n/t.n,g=n*(out-t.entry)-t.fee*share-fee;t.fee-=t.fee*share;t.n-=n;t.gain+=g;S.sum+=g;
  say(NAME[c]+': sold at '+Math.round(out*100)+'¢, '+why+'. '+money(g)+' after fees. Total so far '+money(S.sum));
  if(t.n<.005){S.n++;if(t.gain>0)S.won++;delete S.open[c];if(why==='cut the loss')S.cool[c]=now()+K.cool}
}
const market=async c=>{const r=await get(READ+API+'/markets?series_ticker='+COINS[c]+'&status=open&limit=5');return(r.markets||[]).filter(m=>Date.parse(m.close_time)/1000>now()).sort((a,b)=>Date.parse(a.close_time)-Date.parse(b.close_time))[0]};
async function sell(c,t,m,why){
  const yes=t.side>0?+m.yes_bid_dollars:+m.yes_ask_dollars;if(!(yes>0&&yes<1))return;
  const r=await order(t.ticker,t.side,false,t.n,yes);if(r.n>0)done(c,t,Math.min(r.n,t.n),r.price,r.fee,why);
}
async function look(c,bet,end){
  let t=S.open[c];
  if(t&&now()>=t.close){ // the round is over: Kalshi pays $1 or nothing
    const m=(await get(READ+API+'/markets/'+t.ticker)).market;if(m?.result==='yes'||m?.result==='no')done(c,t,t.n,(m.result==='yes')===(t.side>0)?1:0,0,'round finished');return;
  }
  const m=await market(c);if(!m)return;
  const bid=+m.yes_bid_dollars,ask=+m.yes_ask_dollars,left=Date.parse(m.close_time)/1000-now(),beat=+m.floor_strike;
  if(!(beat>0))return;
  const min=Math.floor(now()/60);if(S.vol[c]?.min!==min)S.vol[c]={min,v:await vol(c)};
  if(!S.vol[c].v)return;
  const price=+(await get(COIN+'/products/'+c+'-USD/ticker')).price,up=Bot.odds(price,beat,left,S.vol[c].v),side=Bot.kalshiSide(up);
  if(t){
    if(t.ticker!==m.ticker)return;
    const mine=t.side>0?bid:1-ask,why=stopping||now()>=end?'time was up':{profit:'took profit',loss:'cut the loss',even:'broke even',turn:'price turned'}[Bot.kalshiVerdict(t,mine,side)];
    if(mine-t.entry>=K.tp/2)t.lock=1;if(why)await sell(c,t,m,why);return;
  }
  if(stopping||now()>=end||!side||left<K.last||left>900-K.first||now()<(S.cool[c]||0)||S.sum<=-5*bet)return;
  const yes=side>0?ask:bid,cost=side>0?ask:1-bid,chance=side>0?up:1-up;
  if(!(yes>0&&yes<1)||cost<K.min-.05||cost>Math.min(K.max,chance+.03))return; // nobody selling at a fair price
  const n=Math.floor(bet/cost*100)/100;if(!await fund(m.exchange_index||0,bet*1.1)){say('Not enough demo money. Add some on demo.kalshi.co.');stopping=true;return}
  const r=await order(m.ticker,side,true,n,yes);
  if(r.n>0){S.open[c]={ticker:m.ticker,side,n:r.n,entry:r.price,fee:r.fee,gain:0,close:Date.parse(m.close_time)/1000};say(NAME[c]+': bought '+(side>0?'UP':'DOWN')+' at '+Math.round(r.price*100)+'¢, '+r.n+' contracts, about '+money(r.n*r.price)+'. Our estimate: '+Math.round(chance*100)+'% to win.')}
}
async function main(){
  console.log('\n  KALSHI DEMO BOT - fake money only\n  Not connected to any real account. Demo results do not predict real ones.\n');
  const ask=q=>new Promise(r=>{const i=rl.createInterface({input:process.stdin,output:process.stdout});i.question(q,a=>{i.close();r(a.trim())})});
  const file=fs.readdirSync(HERE).find(f=>/\.(txt|key|pem)$/i.test(f)&&/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(fs.readFileSync(path.join(HERE,f),'utf8')));
  if(!file)throw Error('I cannot find your DEMO key file. Put the file Kalshi downloaded into this folder:\n  '+HERE);
  key=crypto.createPrivateKey(fs.readFileSync(path.join(HERE,file)));
  const f=path.join(HERE,'key-id.txt');id=fs.existsSync(f)?fs.readFileSync(f,'utf8').trim():'';
  const isNew=!id;if(isNew)id=await ask('Paste your DEMO key ID, then press Enter: ');
  let b;try{b=await call('GET','/portfolio/balance')}catch(e){if(e.status===401)try{fs.unlinkSync(f)}catch{}throw Error(e.status===401?'Kalshi demo did not accept that key. Make the key on demo.kalshi.co, not on the real site, and check the computer clock is right.':'Cannot reach Kalshi demo: '+e.message)}
  if(isNew)fs.writeFileSync(f,id);
  console.log('Connected. Demo balance: '+money(+b.balance_dollars)+'\n');
  const num=(v,d,lo,hi)=>{const n=parseFloat(v);return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):d};
  const mins=num(process.env.DEMO_MINUTES??await ask('How many minutes should it run? (Enter = 60) '),60,.05,1440),bet=num(process.env.DEMO_BET??await ask('Fake dollars per trade, 1 to 50? (Enter = 5) '),5,1,50);
  const end=now()+mins*60;
  process.on('SIGINT',()=>{if(stopping)process.exit(1);stopping=true;say('Stopping. Closing open trades…')});
  say('Running for '+mins+' minutes with '+money(bet)+' per trade. Press Ctrl+C to stop. It also stops buying after losing '+money(5*bet)+'.');
  let bad=0;
  while(true){
    for(const c in COINS)try{await look(c,bet,end);bad=0}catch(e){if(++bad%6===1)say('Problem: '+e.message+'. Trying again…')}
    if((stopping||now()>=end)&&(!Object.keys(S.open).length||now()>=end+1200))break;
    await wait(PACE);
  }
  console.log('\nFinished. '+S.n+' trades, '+S.won+' won, '+money(S.sum)+' after fees.'+(Object.keys(S.open).length?' Some trades are still open; Kalshi demo will settle them.':'')+'\nThis was fake money.');
}
main().catch(e=>{console.log('\n'+e.message);process.exitCode=1});
