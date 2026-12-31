// The practice bot's trading rules. The app and the tests both use this file, so they behave the same.
(root=>{
const ema=(v,n)=>{let e=v[0];const k=2/(n+1);return v.map(x=>e+=(x-e)*k)};
function rsi(v,n=14){let g=0,l=0;return v.map((x,i)=>{if(!i)return 50;const d=x-v[i-1];g+=(Math.max(d,0)-g)/n;l+=(Math.max(-d,0)-l)/n;return g+l?100*g/(g+l):50})}
function bands(v,n=20){let s=0,q=0;const b=v[0]??0;return v.map((x,i)=>{const y=x-b;s+=y;q+=y*y;if(i>=n){const o=v[i-n]-b;s-=o;q-=o*o}const c=Math.min(i+1,n),m=s/c,sd=Math.sqrt(Math.max(0,q/c-m*m));return[b+m-2*sd,b+m+2*sd]})}
// For each closed candle: 1 = buy (expects up), -1 = sell (expects down), 0 = wait.
function signals(d,rule){
  const c=d.map(p=>p.c);
  if(rule==='trend'){const f=ema(c,9),s=ema(c,21),r=rsi(c);return c.map((_,i)=>i<40?0:f[i]>s[i]&&f[i-1]<=s[i-1]&&r[i]>50?1:f[i]<s[i]&&f[i-1]>=s[i-1]&&r[i]<50?-1:0)}
  // Reads the chart the way the indicator box does: trend (EMA), strength (RSI) and momentum (MACD) must all agree.
  if(rule==='chart'){
    const f=ema(c,9),s=ema(c,21),r=rsi(c),x=ema(c,12),y=ema(c,26),m=c.map((_,i)=>x[i]-y[i]),g=ema(m,9);
    return c.map((_,i)=>i<40?0:f[i]>s[i]&&r[i]>50&&m[i]>g[i]?1:f[i]<s[i]&&r[i]<50&&m[i]<g[i]?-1:0);
  }
  if(rule==='bounce'){const b=bands(c),r=rsi(c);return c.map((x,i)=>i<40?0:x<b[i][0]&&r[i]<30?1:x>b[i][1]&&r[i]>70?-1:0)}
  return c.map((x,i)=>{if(i<40)return 0;let h=-1/0,l=1/0;for(let j=i-20;j<i;j++){h=Math.max(h,d[j].h);l=Math.min(l,d[j].l)}return x>h?1:x<l?-1:0}); // breakout
}
// Profit of a trade as a fraction of the money put in. Fees are paid on the way in and the way out.
const gain=(side,entry,exit,fee)=>side*(exit-entry)/entry-fee*(1+exit/entry);
// Should an open trade close at this price?
const verdict=(t,price,o)=>{const m=t.side*(price-t.entry)/t.entry;return m>=o.tp?'profit':m<=-o.sl?'loss':''};
root.Bot={signals,gain,verdict,ema,rsi,bands};
})(typeof module==='object'?module.exports:self);
