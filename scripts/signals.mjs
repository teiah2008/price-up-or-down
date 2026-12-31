// Turns the collected numbers into signals: each is how unusual today's number is compared with the past year (-3 to 3).
// Only numbers that were already published are used: `late` is how many days after its date a number can be known.
const DAY=864e5,iso=t=>new Date(t).toISOString().slice(0,10);
export const SIGNALS={
  fear:['fear',1,'level'],fearmove:['fear',1,'diff',7],
  stocks5:['stocks',1,'pct',5],stocks20:['stocks',1,'pct',28],vix:['vix',1,'level'],vixmove:['vix',1,'pct',7],goldfear:['goldfear',1,'level'],
  dollar5:['dollar',1,'pct',7],dollar20:['dollar',1,'pct',28],rate:['rate10',2,'diff',28],realrate:['real10',2,'diff',28],
  coins:['coins',1,'pct',30],apps:['apps',1,'pct',7],
  fundbtc:['fundbtc',1,'avg',3],fundeth:['fundeth',1,'avg',3],
  busybtc:['busybtc',2,'trend',7],busyeth:['busyeth',2,'trend',7],valuebtc:['valuebtc',2,'level'],valueeth:['valueeth',2,'level'],
  flowbtc:[['inbtc','outbtc'],2,'flow',7],floweth:[['ineth','outeth'],2,'flow',7]};
// Fill weekends and holidays with the last known number, but never for more than 6 days.
function fill(o,from,to){const out=[];let v=null,age=9;for(let t=from;t<=to;t+=DAY){const x=o?.[iso(t)];if(x!==undefined){v=x;age=0}else age++;out.push(age<=6?v:null)}return out}
export function signals(series,from,to){
  const lead=400*DAY,a=from-lead,out={};
  for(const [name,[src,late,how,n=1]] of Object.entries(SIGNALS)){
    const two=Array.isArray(src),A=fill(series[two?src[0]:src],a,to),B=two?fill(series[src[1]],a,to):null,mean=(v,i,k)=>{let s=0,c=0;for(let j=Math.max(0,i-k+1);j<=i;j++)if(v[j]!=null){s+=v[j];c++}return c>=k*.6?s/c:null};
    const raw=A.map((x,i)=>{
      if(x==null)return null;
      if(how==='level')return x;if(how==='avg')return mean(A,i,n);
      if(how==='trend'){const p=mean(A,i,n),q=mean(A,i,n*6);return p&&q?p/q-1:null}
      if(how==='flow'){const p=mean(A,i,n),q=mean(B,i,n);return p!=null&&q!=null&&p+q?(p-q)/(p+q):null}
      const p=A[i-n];return p==null?null:how==='diff'?x-p:x/p-1});
    for(let i=0,t=a;t<=to;i++,t+=DAY){
      if(t<from)continue;const j=i-late,x=raw[j];let s=0,q=0,c=0;
      for(let k=Math.max(0,j-364);k<=j;k++)if(raw[k]!=null){s+=raw[k];q+=raw[k]**2;c++}
      const m=s/c,sd=Math.sqrt(Math.max(0,q/c-m*m));
      (out[iso(t)]??={})[name]=x==null||c<120||!(sd>0)?0:+Math.max(-3,Math.min(3,(x-m)/sd)).toFixed(3);
    }
  }
  return out; // date -> signals that were known at the start of that day
}
