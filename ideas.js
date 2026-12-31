// The mixed bot's 100 rules. Each one can be switched on or off in the app, and the tests use this same file.
// Rules 1-62 vote up (1), down (-1) or nothing (0). Rules 63-81 can stop a trade from starting. Rules 82-100 handle the money and the exits.
(root=>{
const {ema,rsi,bands}=typeof module==='object'?require('./bot.js').Bot:root.Bot;
const sma=(v,n)=>{let s=0;return v.map((x,i)=>{s+=x;if(i>=n)s-=v[i-n];return s/Math.min(i+1,n)})};
const roll=(v,n,f)=>v.map((_,i)=>{let m=v[i];for(let j=Math.max(0,i-n+1);j<i;j++)m=f(m,v[j]);return m});
const prev=(v,n=1)=>v.map((_,i)=>v[Math.max(0,i-n)]),cmp=(a,b)=>a.map((x,i)=>Math.sign(x-(typeof b==='number'?b:b[i])));
const beyond=(v,lo,hi)=>v.map(x=>x>hi?1:x<lo?-1:0),flip=v=>v.map(x=>-x);
const recent=(S,m)=>{let l=0,at=-1e9;return S.map((x,i)=>{if(x){l=x;at=i}return i-at<m?l:0})};
// Everything the rules need, worked out once and only when asked for.
function tools(d){
  const memo={},K=(k,f)=>memo[k]??=f(),c=d.map(p=>p.c),h=d.map(p=>p.h),l=d.map(p=>p.l),o=d.map(p=>p.o),v=d.map(p=>p.v||0),typ=d.map(p=>(p.h+p.l+p.c)/3);
  const T={d,c,h,l,o,v,typ,ema:n=>K('e'+n,()=>ema(c,n)),sma:n=>K('s'+n,()=>sma(c,n)),rsi:n=>K('r'+n,()=>rsi(c,n)),hi:n=>K('h'+n,()=>roll(h,n,Math.max)),lo:n=>K('l'+n,()=>roll(l,n,Math.min)),
    tr:()=>K('tr',()=>d.map((p,i)=>i?Math.max(p.h-p.l,Math.abs(p.h-c[i-1]),Math.abs(p.l-c[i-1])):p.h-p.l)),atr:()=>K('atr',()=>ema(T.tr(),27)),bb:()=>K('bb',()=>bands(c)),
    macd:()=>K('m',()=>{const a=ema(c,12),b=ema(c,26),m=c.map((_,i)=>a[i]-b[i]),g=ema(m,9);return{m,g,x:m.map((q,i)=>q-g[i])}}),
    stoch:()=>K('k',()=>{const H=T.hi(14),L=T.lo(14),k=sma(c.map((x,i)=>H[i]>L[i]?100*(x-L[i])/(H[i]-L[i]):50),3);return{k,d:sma(k,3)}}),
    cci:()=>K('cci',()=>{const m=sma(typ,20),a=sma(typ.map((x,i)=>Math.abs(x-m[i])),20);return typ.map((x,i)=>a[i]?(x-m[i])/(.015*a[i]):0)}),
    vwap:()=>K('vw',()=>{const a=sma(typ.map((x,i)=>x*v[i]),24),b=sma(v,24);return a.map((x,i)=>b[i]?x/b[i]:c[i])}),
    mfi:()=>K('mfi',()=>{const f=typ.map((x,i)=>i?Math.sign(x-typ[i-1])*x*v[i]:0),u=sma(f.map(x=>Math.max(x,0)),14),z=sma(f.map(x=>Math.max(-x,0)),14);return u.map((x,i)=>x+z[i]?100*x/(x+z[i]):50)}),
    adx:()=>K('adx',()=>{const up=[],dn=[];d.forEach((p,i)=>{const a=i?p.h-h[i-1]:0,b=i?l[i-1]-p.l:0;up.push(a>b&&a>0?a:0);dn.push(b>a&&b>0?b:0)});const t=T.atr(),P=ema(up,27).map((x,i)=>t[i]?100*x/t[i]:0),N=ema(dn,27).map((x,i)=>t[i]?100*x/t[i]:0);return{P,N,a:ema(P.map((x,i)=>x+N[i]?100*Math.abs(x-N[i])/(x+N[i]):0),27)}}),
    big:()=>K('big',()=>{const q=[];for(let i=0;i<c.length;i++)if(i%4===3)q.push(c[i]);if(!q.length)return c.map(()=>0);const s=cmp(ema(q,8),ema(q,21));return c.map((_,i)=>i<4?0:s[Math.floor((i+1)/4)-1])}),
    look:n=>K('look'+n,()=>c.map((x,i)=>x-c[Math.max(0,i-n)]))};
  return T;
}
const dir=T=>cmp(T.c,T.o),both=(a,b)=>a.map((x,i)=>x===b[i]?x:0);
const out=(T,n)=>T.c.map((x,i)=>!i?0:x>T.hi(n)[i-1]?1:x<T.lo(n)[i-1]?-1:0);
function supertrend(T){const a=T.atr();let up=-1/0,dn=1/0,s=1;return T.d.map((p,i)=>{const m=(p.h+p.l)/2,x=m-3*a[i],y=m+3*a[i],c=i?T.c[i-1]:p.c;up=c>up?Math.max(x,up):x;dn=c<dn?Math.min(y,dn):y;if(p.c>dn)s=1;else if(p.c<up)s=-1;return s})}
function sar(T){let s=1,ep=T.h[0],x=T.l[0],f=.02;return T.d.map(p=>{x+=f*(ep-x);if(s>0?p.l<x:p.h>x){s=-s;x=ep;ep=s>0?p.h:p.l;f=.02}else if(s>0?p.h>ep:p.l<ep){ep=s>0?p.h:p.l;f=Math.min(.2,f+.02)}return s})}
function heikin(T){let o=T.o[0],c=T.c[0];const s=T.d.map(p=>{const n=(p.o+p.h+p.l+p.c)/4;o=(o+c)/2;c=n;return Math.sign(c-o)});return s.map((x,i)=>i>1&&x===s[i-1]&&x===s[i-2]?x:0)}
const mid=(T,n)=>T.hi(n).map((x,i)=>(x+T.lo(n)[i])/2);
const slope=(v,n)=>v.map((_,i)=>{if(i<n)return 0;let s=0;for(let j=0;j<n;j++)s+=(j-(n-1)/2)*v[i-n+1+j];return Math.sign(s)});
const V=[ // voting rules
['Fast average above slow (9 and 21)',T=>cmp(T.ema(9),T.ema(21))],
['Medium trend (21 and 50 averages)',T=>cmp(T.ema(21),T.ema(50))],
['Long trend (50 and 100 averages)',T=>cmp(T.ema(50),T.ema(100))],
['Price against its 20 average',T=>cmp(T.c,T.ema(20))],
['Price against its 50 average',T=>cmp(T.c,T.ema(50))],
['Price against its 100 average',T=>cmp(T.c,T.ema(100))],
['Simple averages 10 and 30',T=>cmp(T.sma(10),T.sma(30))],
['20 average is rising or falling',T=>cmp(T.sma(20),prev(T.sma(20),5))],
['50 average is rising or falling',T=>cmp(T.sma(50),prev(T.sma(50),5))],
['Very fast averages (5 and 13)',T=>cmp(T.ema(5),T.ema(13))],
['All three averages lined up',T=>both(cmp(T.ema(9),T.ema(21)),cmp(T.ema(21),T.ema(50)))],
['MACD against its signal line',T=>cmp(T.macd().m,T.macd().g)],
['MACD above or below zero',T=>cmp(T.macd().m,0)],
['MACD gaining strength',T=>cmp(T.macd().x,prev(T.macd().x))],
['RSI strength',T=>beyond(T.rsi(14),45,55)],
['Buy an RSI dip, sell an RSI spike',T=>flip(beyond(T.rsi(14),30,70))],
['Fast RSI dip or spike',T=>flip(beyond(T.rsi(7),20,80))],
['RSI turning back from an extreme',T=>{const r=T.rsi(14);return recent(r.map((x,i)=>i&&r[i-1]<30&&x>=30?1:i&&r[i-1]>70&&x<=70?-1:0),5)}],
['Bounce off the Bollinger Bands',T=>T.c.map((x,i)=>x<T.bb()[i][0]?1:x>T.bb()[i][1]?-1:0)],
['Break through the Bollinger Bands',T=>recent(T.c.map((x,i)=>{const b=T.bb();return i<5||b[i][1]-b[i][0]<b[i-5][1]-b[i-5][0]?0:x>b[i][1]?1:x<b[i][0]?-1:0}),6)],
['Middle of the Bollinger Bands',T=>cmp(T.c,T.sma(20))],
['Stochastic direction',T=>cmp(T.stoch().k,T.stoch().d)],
['Stochastic dip or spike',T=>flip(beyond(T.stoch().k,20,80))],
['CCI strength',T=>beyond(T.cci(),-100,100)],
['CCI extreme reversal',T=>flip(beyond(T.cci(),-200,200))],
['Move over the last 10 candles',T=>cmp(T.look(10),0)],
['Move over the last 24 candles',T=>cmp(T.look(24),0)],
['Move over the last 48 candles',T=>cmp(T.look(48),0)],
['Short and long moves agree',T=>both(cmp(T.look(10),0),cmp(T.look(48),0))],
['Fade a move that went too far',T=>T.look(10).map((x,i)=>x>5*T.atr()[i]?-1:x<-5*T.atr()[i]?1:0)],
['Break out of the 20-candle range',T=>recent(out(T,20),12)],
['Break out of the 55-candle range',T=>recent(out(T,55),24)],
['Break out of the 10-candle range',T=>recent(out(T,10),6)],
['Upper or lower half of the range',T=>cmp(T.c,mid(T,50))],
['Failed breakout reversal',T=>recent(T.c.map((x,i)=>!i?0:T.h[i]>T.hi(20)[i-1]&&x<T.hi(20)[i-1]?-1:T.l[i]<T.lo(20)[i-1]&&x>T.lo(20)[i-1]?1:0),4)],
['Supertrend',supertrend],
['Ichimoku cloud',T=>{const m=mid(T,26),a=mid(T,9).map((x,i)=>(x+m[i])/2),b=mid(T,52);return T.c.map((x,i)=>{const p=a[Math.max(0,i-26)],q=b[Math.max(0,i-26)];return x>Math.max(p,q)?1:x<Math.min(p,q)?-1:0})}],
['Ichimoku fast and slow lines',T=>cmp(mid(T,9),mid(T,26))],
['Strong trend direction (ADX)',T=>{const a=T.adx();return a.a.map((x,i)=>x>25?Math.sign(a.P[i]-a.N[i]):0)}],
['Newest high or low (Aroon)',T=>T.c.map((_,i)=>{let a=i,b=i;for(let j=i;j>=Math.max(0,i-25);j--){if(T.h[j]>T.h[a])a=j;if(T.l[j]<T.l[b])b=j}return Math.sign(a-b)})],
['Parabolic SAR',sar],
['Price against the volume average (VWAP)',T=>cmp(T.c,T.vwap())],
['Snap back to the volume average',T=>T.c.map((x,i)=>x-T.vwap()[i]>3*T.atr()[i]?-1:x-T.vwap()[i]<-3*T.atr()[i]?1:0)],
['Volume flow (OBV)',T=>{let s=0;const q=T.v.map((x,i)=>s+=i?x*Math.sign(T.c[i]-T.c[i-1]):0);return cmp(q,ema(q,20))}],
['Money flow direction',T=>beyond(T.mfi(),45,55)],
['Money flow dip or spike',T=>flip(beyond(T.mfi(),20,80))],
['Volume spike direction',T=>{const a=sma(T.v,20),s=dir(T);return recent(T.v.map((x,i)=>x>2*a[i]?s[i]:0),4)}],
['Buying or selling pressure (Chaikin)',T=>{const a=sma(T.d.map(p=>p.h>p.l?(2*p.c-p.h-p.l)/(p.h-p.l)*(p.v||0):0),20);return cmp(a,0)}],
['Smoothed candles (Heikin Ashi)',heikin],
['Three candles the same color',T=>{const s=dir(T);return s.map((x,i)=>i>1&&x===s[i-1]&&x===s[i-2]?x:0)}],
['Engulfing candle',T=>recent(T.c.map((x,i)=>!i?0:x>T.o[i-1]&&T.o[i]<=T.c[i-1]&&T.c[i-1]<T.o[i-1]?1:x<T.o[i-1]&&T.o[i]>=T.c[i-1]&&T.c[i-1]>T.o[i-1]?-1:0),3)],
['Hammer or shooting star',T=>recent(T.d.map(p=>{const b=Math.abs(p.c-p.o),u=p.h-Math.max(p.o,p.c),w=Math.min(p.o,p.c)-p.l;return b&&w>2*b&&u<b?1:b&&u>2*b&&w<b?-1:0}),3)],
['Higher highs or lower lows',T=>T.c.map((_,i)=>{if(i<20)return 0;const a=T.hi(10)[i]-T.hi(10)[i-10],b=T.lo(10)[i]-T.lo(10)[i-10];return a>0&&b>0?1:a<0&&b<0?-1:0})],
['Break out of a small inside candle',T=>recent(T.c.map((x,i)=>i<2||T.h[i-1]>T.h[i-2]||T.l[i-1]<T.l[i-2]?0:x>T.h[i-2]?1:x<T.l[i-2]?-1:0),3)],
['Price against the middle of the last 24',T=>cmp(T.c,mid(T,24))],
['Straight-line slope of the last 20',T=>slope(T.c,20)],
['Bigger candles agree (4 at a time)',T=>T.big()],
['Far from normal, expect a return',T=>{const m=T.sma(50),q=sma(T.c.map((x,i)=>(x-m[i])**2),50);return T.c.map((x,i)=>{const z=q[i]?(x-m[i])/Math.sqrt(q[i]):0;return z>2.5?-1:z<-2.5?1:0})}],
['Break out of the Keltner channel',T=>T.c.map((x,i)=>x>T.ema(20)[i]+2*T.atr()[i]?1:x<T.ema(20)[i]-2*T.atr()[i]?-1:0)],
['News headlines',null],['Kalshi 15-minute round leader',null],['Follow Bitcoin (for Ethereum)',null]];
const S=[ // skip rules: true means do not start this trade
['Skip quiet hours',(T,i)=>{const a=T.q??=sma(T.v,60),b=T.q2??=sma(T.v,4);return b[i]<a[i]/2}],
['Skip wild markets',(T,i)=>T.atr()[i]>2.5*(T.aa??=sma(T.atr(),100))[i]],
['Skip sleepy markets',(T,i)=>T.atr()[i]<.5*(T.aa??=sma(T.atr(),100))[i]],
['Skip weekends',(T,i)=>[0,6].includes(new Date(T.d[i].t*1000).getUTCDay())],
['Never fight the long trend',(T,i,s)=>s!==Math.sign(T.c[i]-T.ema(100)[i])],
['Never fight the bigger candles',(T,i,s)=>s===-T.big()[i]],
['Do not buy the top or sell the bottom',(T,i,s)=>s>0?T.rsi(14)[i]>75:T.rsi(14)[i]<25],
['Do not chase a price that ran away',(T,i,s)=>s*(T.c[i]-T.ema(20)[i])>3*T.atr()[i]],
['Wait after a giant candle',(T,i)=>T.tr()[i]>3*T.atr()[i]],
['Skip when there is no trend',(T,i)=>T.adx().a[i]<15],
['Skip when the range is very tight',(T,i)=>{const b=T.bb(),w=T.bw??=sma(b.map(x=>x[1]-x[0]),60);return b[i][1]-b[i][0]<w[i]/2}],
['Last candle must agree',(T,i,s)=>Math.sign(T.c[i]-T.o[i])!==s],
['Wait for the signal twice in a row',null],
['Need extra agreement',null],
['Skip candles with little volume',(T,i)=>T.v[i]<.5*(T.v2??=sma(T.v,20))[i]],
['Skip late night (12 to 6 AM UTC)',(T,i)=>new Date(T.d[i].t*1000).getUTCHours()<6],
['Only trade up, never down',(T,i,s)=>s<0],
['Do not trade right into a wall',(T,i,s)=>{const m=s>0?T.hi(50)[i]-T.c[i]:T.c[i]-T.lo(50)[i];return m>0&&m<.5*T.atr()[i]}],
['Skip when the news disagrees',null]];
const M=['Only one of Bitcoin or Ethereum at a time','At most two trades open','No new trades in the last 5 minutes','Rest after a loss','Long rest after 3 losses in a row','Stop for the day after losing 10%','Stop for the day after making 5%','At most 20 trades a day','Put half of every win away','Add the other half to the next trade','Half-size trade after a loss','Smaller trades in wild markets','Bigger trades when more rules agree','Break-even protection','Switch sides any time the signal turns','Switch sides only while winning','Trailing stop: keep half the best gain','Close trades that take too long','Ignore news older than 4 hours'];
const LIST=[...V.map(x=>['vote',x[0]]),...S.map(x=>['skip',x[0]]),...M.map(x=>['money',x])].map(([kind,name],i)=>({n:i+1,kind,name}));
const NEWS=60,ROUND=61,LEAD=62,TWICE=75,EXTRA=76;
// How the switched-on rules vote on every candle: share from -1 (all down) to 1 (all up).
function votes(T,on,extra={}){
  const use=V.map((_,k)=>k+1).filter(n=>on.has(n)),A=use.map(n=>V[n-1][1]?(T['v'+n]??=V[n-1][1](T)):null);
  return T.c.map((_,i)=>{let s=0,k=0,up=0,dn=0;A.forEach((a,j)=>{const x=a?a[i]:i===T.c.length-1?extra[use[j]]||0:0;if(x){k++;s+=x;x>0?up++:dn++}});return{share:k?s/k:0,up,dn,k}});
}
// The side to trade at candle i, or 0. `need` is the share of votes that must point the same way (0.2 = 60 to 40).
function decide(T,W,i,on,need){
  const lim=on.has(EXTRA)?need+.15:need,w=x=>Math.abs(x.share)>=lim&&x.k>=2?Math.sign(x.share):0,s=w(W[i]);
  if(!s)return{side:0,why:''};
  if(on.has(TWICE)&&i&&w(W[i-1])!==s)return{side:0,lean:s,why:'Wait for the signal twice in a row'};
  const n=S.findIndex((r,k)=>r[1]&&on.has(63+k)&&r[1](T,i,s));
  return n<0?{side:s,why:''}:{side:0,lean:s,why:S[n][0]};
}
// Should an open trade close at this price? Keeps the best gain seen on the trade itself.
function leave(t,p,o,on){
  const m=t.side*(p-t.entry)/t.entry;
  if(m>=o.tp)return'profit';
  t.best=Math.max(t.best||0,m);
  let stop=-o.sl,why='loss';
  if(t.best>=o.tp/2){if(on.has(95)){stop=0;why='even'}if(on.has(98)||o.trail){stop=t.best/2;why='trail'}}
  return m<=stop?why:'';
}
// The same check for a whole candle, bad side first. Returns [price, reason] or null.
function through(t,c,o,on){
  const x=t.side,best=t.best||0,w=leave(t,x>0?c.l:c.h,o,on);
  if(w&&w!=='profit'){const X=t.entry*(1+x*(w==='loss'?-o.sl:w==='even'?0:best/2));return[x>0?Math.min(X,c.o):Math.max(X,c.o),w]}
  return leave(t,x>0?c.h:c.l,o,on)==='profit'?[t.entry*(1+x*o.tp),'profit']:null;
}
// Switched on to start with: every vote, plus what did best in the tests or limits losses.
const TESTED=[...V.map((_,k)=>k+1),81,84,85,86,87,90,91,97,100];
root.Ideas={through,TESTED,LIST,V,S,M,tools,votes,decide,leave,NEWS,ROUND,LEAD};
})(typeof module==='object'?module.exports:self);
