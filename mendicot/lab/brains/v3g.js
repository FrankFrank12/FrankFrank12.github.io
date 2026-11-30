const F=/*F*/{"teach":1,"guard":1,"exact":0,"belief":1,"thr":0.25}/*F*/;
const SUITS=[{sym:'♠',color:'black'},{sym:'♥',color:'red'},{sym:'♣',color:'black'},{sym:'♦',color:'red'}];
const RANKS=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const rv=r=>RANKS.indexOf(r);
const seatOrder=['bottom','left','top','right'];
const TEAM={bottom:'A',top:'A',left:'B',right:'B'};
function buildDeck(){ const d=[]; for(const s of SUITS) for(const r of RANKS) d.push({rank:r,suit:s.sym,color:s.color,id:r+s.sym}); return d; }
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
let hands,jokerCard,jokerRevealed,ultimateSuit,twelveSeat,trick,ledSuit,tensCap,handsWon;
function legalMoves(seat){ if(trick.length===0) return hands[seat].slice(); const m=hands[seat].filter(c=>c.suit===ledSuit); return m.length?m:hands[seat].slice(); }
function canReveal(seat){ if(jokerRevealed||seat===twelveSeat||trick.length===0) return false; return hands[seat].length>0&&!hands[seat].some(c=>c.suit===ledSuit); }
/* ================= bot brain: memory + determinized Monte-Carlo search =================
   Bots only use what a real player could know: their own hand, every card thrown so far,
   who has shown they are out of a suit, the Joker (once revealed) and Teach signals. */
const mem={played:new Set(), voids:{}, teach:[]};
function memReset(){ mem.played=new Set(); mem.voids={bottom:new Set(),left:new Set(),top:new Set(),right:new Set()}; mem.teach=[]; }
memReset();
const PARTNER={bottom:'top',top:'bottom',left:'right',right:'left'};
const FULLDECK=buildDeck();
const strengthOf=(c,led,ult)=> (ult&&c.suit===ult)?200+rv(c.rank) : (c.suit===led?100+rv(c.rank):0);
function topRankUnplayed(S){ let t=-1; for(const c of FULLDECK) if(c.suit===S&&!mem.played.has(c.id)&&rv(c.rank)>t) t=rv(c.rank); return t; }

/* --- guess the hidden hands, consistent with voids, card counts and teach signals --- */
function teachOK(res,seat){
  for(const t of mem.teach){
    if(t.seat===seat||!res[t.seat]) continue;
    const mine=res[t.seat].filter(c=>c.suit===t.suit);
    if(!mine.length||mine.some(c=>c.rank==='10')) continue;
    const top=topRankUnplayed(t.suit);
    if(mine.some(c=>rv(c.rank)===top)) continue;
    if(Math.random()<(F.belief?.92:.65)) return false;
  }
  return true;
}
function aiSample(seat){
  const mine=new Set(hands[seat].map(c=>c.id));
  let pool=FULLDECK.filter(c=>!mine.has(c.id)&&!mem.played.has(c.id));
  const others=seatOrder.filter(s=>s!==seat), need={}, out={};
  others.forEach(s=>{ need[s]=hands[s].length; out[s]=[]; });
  if(jokerRevealed && jokerCard && pool.some(c=>c.id===jokerCard.id)){
    if(twelveSeat!==seat){ out[twelveSeat].push(jokerCard); need[twelveSeat]--; }
    pool=pool.filter(c=>c.id!==jokerCard.id);
  }
  const hidden=!jokerRevealed;
  for(let attempt=0;attempt<16;attempt++){
    const relax=attempt>=13, cap={}; others.forEach(s=>cap[s]=need[s]);
    let jcap=hidden?1:0, joker=null; const res={}; others.forEach(s=>res[s]=out[s].slice());
    const cards=shuffle(pool.slice()).map(c=>({c,e:relax?4:others.filter(s=>!mem.voids[s].has(c.suit)).length+(hidden?1:0)}));
    cards.sort((a,b)=>a.e-b.e);
    let ok=true;
    for(const {c} of cards){
      const el=others.filter(s=>cap[s]>0&&(relax||!mem.voids[s].has(c.suit)));
      if(!el.length&&!jcap){ ok=false; break; }
      let tot=jcap; el.forEach(s=>tot+=cap[s]);
      let r=Math.random()*tot, pick=null;
      for(const s of el){ r-=cap[s]; if(r<0){ pick=s; break; } }
      if(pick===null){ if(jcap){ joker=c; jcap=0; continue; } pick=el[el.length-1]; }
      res[pick].push(c); cap[pick]--;
    }
    if(!ok) continue;
    if(!relax && attempt<12 && !teachOK(res,seat)) continue;
    return {hands:res, joker:hidden?joker:jokerCard};
  }
  return null;
}

/* --- fast simulation of the rest of the round with perfect-information heuristics --- */
function simInit(seat,smp){
  const hs={}; hs[seat]=hands[seat].slice(); for(const s of seatOrder) if(s!==seat) hs[s]=smp.hands[s].slice();
  return {hs,trick:trick.map(p=>({seat:p.seat,card:p.card})),led:ledSuit,ult:ultimateSuit,rev:jokerRevealed,joker:smp.joker,twelve:twelveSeat,
          tens:{A:tensCap.A.length,B:tensCap.B.length},hw:{A:handsWon.A,B:handsWon.B},cur:seat};
}
function simBest(st){ let b=st.trick[0], bs=strengthOf(b.card,st.led,st.ult); for(const p of st.trick){ const x=strengthOf(p.card,st.led,st.ult); if(x>bs){ bs=x; b=p; } } return {p:b,s:bs}; }
function lowJunk(arr,ult){
  let pick=null,ps=1e9;
  for(const c of arr){ let v=rv(c.rank); if(c.rank==='10') v+=100; if(ult&&c.suit===ult) v+=50; if(v<ps){ ps=v; pick=c; } }
  return pick;
}
function lowWin(arr,led,ult){ let pick=null,ps=1e9; for(const c of arr){ const v=strengthOf(c,led,ult); if(v<ps){ ps=v; pick=c; } } return pick; }
function simLead(st,seat){
  const hand=st.hs[seat], ult=st.ult, team=TEAM[seat], opps=seatOrder.filter(s=>TEAM[s]!==team);
  let bm=null,bs=-1;
  for(const c of hand){
    let master=true;
    for(const o of seatOrder){
      if(o===seat) continue; const oh=st.hs[o];
      if(oh.some(x=>x.suit===c.suit&&rv(x.rank)>rv(c.rank))){ master=false; break; }
      if(TEAM[o]!==team&&ult&&c.suit!==ult&&!oh.some(x=>x.suit===c.suit)&&oh.some(x=>x.suit===ult)){ master=false; break; }
    }
    if(master){ const sc=opps.reduce((a,o)=>a+st.hs[o].filter(x=>x.suit===c.suit&&x.rank==='10').length,0)*4+rv(c.rank)*.01-(c.suit===ult?1:0); if(sc>bs){ bs=sc; bm=c; } }
  }
  if(bm) return bm;
  const partner=st.hs[PARTNER[seat]]; let pick=null,ps=1e9;
  for(const c of hand){
    if(c.rank==='10'||(ult&&c.suit===ult)) continue;
    let top=-1; for(const o of seatOrder) for(const x of st.hs[o]) if(x.suit===c.suit&&rv(x.rank)>top) top=rv(x.rank);
    const pt=partner.some(x=>x.suit===c.suit&&rv(x.rank)===top);
    const v=rv(c.rank)-(pt?4:0)+hand.filter(x=>x.suit===c.suit).length*.05;
    if(v<ps){ ps=v; pick=c; }
  }
  return pick||lowJunk(hand,ult);
}
function simPick(st,seat){
  const hand=st.hs[seat];
  if(st.trick.length===0) return {card:simLead(st,seat)};
  const led=st.led, ult=st.ult, team=TEAM[seat];
  const follow=hand.filter(c=>c.suit===led), legal=follow.length?follow:hand;
  const bst=simBest(st), bs=bst.s, partnerWin=TEAM[bst.p.seat]===team;
  const tensIn=st.trick.filter(p=>p.card.rank==='10').length;
  const idx=seatOrder.indexOf(seat), n=3-st.trick.length+1-1; const later=[]; for(let i=1;i<=4-st.trick.length-1;i++) later.push(seatOrder[(idx+i)%4]);
  const oppLater=later.filter(s=>TEAM[s]!==team);
  const beaten=(str)=>{
    for(const o of oppLater){
      const oh=st.hs[o], of=oh.filter(c=>c.suit===led), pl=of.length?of:oh;
      for(const c of pl) if(strengthOf(c,led,ult)>str) return true;
      if(!st.rev&&o!==st.twelve&&!of.length&&st.joker&&oh.some(c=>c.suit===st.joker.suit&&200+rv(c.rank)>str)) return true;
    }
    return false;
  };
  const wins=legal.filter(c=>strengthOf(c,led,ult)>bs);
  const noTen=(a)=>{ const f=a.filter(c=>c.rank!=='10'); return f.length?f:a; };
  if(partnerWin){
    if(!beaten(bs)){ const t=legal.filter(c=>c.rank==='10'); return {card:t.length?t[0]:lowJunk(legal,ult)}; }
    const sv=wins.filter(c=>!beaten(strengthOf(c,led,ult)));
    if(sv.length) return {card:lowWin(sv,led,ult)};
    return {card:lowJunk(noTen(legal),ult)};
  }
  const sv=wins.filter(c=>!beaten(strengthOf(c,led,ult)));
  if(sv.length) return {card:lowWin(sv,led,ult)};
  if(!st.rev&&seat!==st.twelve&&!follow.length&&st.joker){
    const js=st.joker.suit, uc=hand.filter(c=>c.suit===js&&!oppLater.some(o=>st.hs[o].some(x=>x.suit===js&&rv(x.rank)>rv(c.rank))));
    if(uc.length&&(tensIn>0||bs>=100+rv('Q'))) return {card:lowWin(uc,led,js),reveal:true};
  }
  return {card:lowJunk(noTen(legal),ult)};
}
function simRun(st,first){
  let mv=first, guard=0;
  for(;;){
    if(++guard>80) break;
    const seat=st.cur;
    if(!st.rev&&seat===st.twelve&&st.hs[seat].length===0&&st.joker&&st.trick.length===0){ st.rev=true; st.ult=st.joker.suit; st.hs[seat].push(st.joker); }
    if(!st.hs[seat].length) break;
    const m=mv||simPick(st,seat); mv=null;
    if(m.reveal&&!st.rev){ st.rev=true; st.ult=st.joker.suit; st.hs[st.twelve].push(st.joker); }
    const h=st.hs[seat], i=h.findIndex(c=>c.id===m.card.id); if(i<0) break; h.splice(i,1);
    if(st.trick.length===0) st.led=m.card.suit;
    st.trick.push({seat,card:m.card});
    if(st.trick.length===4){
      const b=simBest(st), t=TEAM[b.p.seat];
      st.hw[t]++; for(const p of st.trick) if(p.card.rank==='10') st.tens[t]++;
      st.trick=[]; st.led=null; st.cur=b.p.seat;
      if(seatOrder.every(x=>!st.hs[x].length)) break;
    } else st.cur=seatOrder[(seatOrder.indexOf(seat)+1)%4];
  }
}
function simValue(st,team){
  const o=team==='A'?'B':'A', td=st.tens[team]-st.tens[o], hd=st.hw[team]-st.hw[o];
  const win=td!==0?td>0:hd>0;
  return (win?1:0)+0.02*td+0.002*hd;
}

/* ---- certain / near-certain 10 captures: partner is winning the trick, so put a 10 on it ---- */
function laterOpps(st,seat){ const idx=seatOrder.indexOf(seat), out=[]; for(let i=1;i<=3-st.trick.length;i++){ const o=seatOrder[(idx+i)%4]; if(TEAM[o]!==TEAM[seat]) out.push(o); } return out; }
function beatenSt(st,seat,str){
  const led=st.led, ult=st.ult;
  for(const o of laterOpps(st,seat)){
    const oh=st.hs[o], of=oh.filter(c=>c.suit===led), pl=of.length?of:oh;
    for(const c of pl) if(strengthOf(c,led,ult)>str) return true;
    if(!st.rev&&o!==st.twelve&&!of.length&&st.joker&&oh.some(c=>c.suit===st.joker.suit)) return true;
  }
  return false;
}
function safeTen(seat,team){
  if(!trick.length) return null;
  const lg=legalMoves(seat).filter(c=>c.rank==='10'); if(!lg.length) return null;
  let b=trick[0], bs=strengthOf(b.card,ledSuit,ultimateSuit);
  for(const p of trick){ const x=strengthOf(p.card,ledSuit,ultimateSuit); if(x>bs){ bs=x; b=p; } }
  if(TEAM[b.seat]!==team) return null;
  let pick=lg[0]; if(lg.length>1){ pick=lg.reduce((a,c)=>(ultimateSuit&&c.suit===ultimateSuit)?a:c,lg[0]); }
  if(trick.length===3) return {card:pick,reveal:false};                 // I am last and my side is winning: certain capture
  let bad=0, tot=0;
  for(let n=0;n<14;n++){ const smp=aiSample(seat); if(!smp) continue; tot++; if(beatenSt(simInit(seat,smp),seat,bs)) bad++; }
  if(tot&&bad/tot<=(F.thr||0.12)) return {card:pick,reveal:false};
  return null;
}
/* ---- exact perfect-information search for a sampled world (used when few cards are left) ---- */
const SUITIX=['♠','♥','♣','♦'];
const CIX=c=>SUITIX.indexOf(c.suit)*13+rv(c.rank);
function exactAll(st,cand,team){
  const J=st.joker?CIX(st.joker):-1, JS=J>=0?(J/13)|0:-1, tw=seatOrder.indexOf(st.twelve); let nodes=0; const tt=new Map(); const LIM=250000;
  const sa=s=>s===0||s===2;
  const fin=(td,hd)=>((td!==0?td>0:hd>0)?10000:-10000)+100*td+hd;
  function srch(h,tr,led,rev,ult,td,hd,cur,alpha,beta){
    if(++nodes>LIM) throw 'budget';
    if(cur===tw&&!h[cur].length&&!rev&&J>=0){ h=h.slice(); h[cur]=[J]; rev=true; ult=JS; }
    if(!h[cur].length) return fin(td,hd);
    const k=h[0].join()+'|'+h[1].join()+'|'+h[2].join()+'|'+h[3].join()+'|'+tr.map(p=>p[0]+':'+p[1]).join()+'|'+(rev?1:0)+'|'+td+'|'+hd+'|'+cur;
    const hit=tt.get(k), a0=alpha, b0=beta;
    if(hit!==undefined){ if(hit.f===0) return hit.v; if(hit.f===1){ if(hit.v>=beta) return hit.v; if(hit.v>alpha) alpha=hit.v; } else { if(hit.v<=alpha) return hit.v; if(hit.v<beta) beta=hit.v; } if(alpha>=beta) return hit.v; }
    const mine=h[cur]; let lg=mine; if(tr.length){ const f=mine.filter(c=>((c/13)|0)===led); if(f.length) lg=f; }
    const canRev=!rev&&cur!==tw&&tr.length>0&&J>=0&&!mine.some(c=>((c/13)|0)===led);
    const A=sa(cur); let best=A?-1e9:1e9; const opts=[]; for(const c of lg) opts.push([c,false]); if(canRev) for(const c of mine) opts.push([c,true]);
    for(const [c,rvl] of opts){
      const h2=h.slice(); let rev2=rev, ult2=ult; if(rvl){ rev2=true; ult2=JS; h2[tw]=h2[tw].concat([J]); } h2[cur]=h2[cur===tw&&rvl?cur:cur].filter(x=>x!==c);
      if(rvl&&cur===tw) {}
      const led2=tr.length?led:((c/13)|0), tr2=tr.concat([[cur,c]]); let v;
      if(tr2.length===4){
        let pool=ult2!==null&&ult2>=0?tr2.filter(p=>((p[1]/13)|0)===ult2):[]; if(!pool.length) pool=tr2.filter(p=>((p[1]/13)|0)===led2);
        let w=pool[0]; for(const p of pool) if(p[1]%13>w[1]%13) w=p; const wa=sa(w[0]); let t=0; for(const p of tr2) if(p[1]%13===8) t++;
        v=srch(h2,[],null,rev2,ult2,td+(wa?t:-t),hd+(wa?1:-1),w[0],alpha,beta);
      } else v=srch(h2,tr2,led2,rev2,ult2,td,hd,(cur+1)%4,alpha,beta);
      if(A){ if(v>best) best=v; if(best>alpha) alpha=best; } else { if(v<best) best=v; if(best<beta) beta=best; }
      if(alpha>=beta) break;
    }
    if(tt.size>200000) tt.clear();
    tt.set(k,{v:best,f:best<=a0?2:(best>=b0?1:0)}); return best;
  }
  const out=[];
  for(const cd of cand){
    const h=seatOrder.map(s=>st.hs[s].map(CIX)); const cur=seatOrder.indexOf(st.cur), c=CIX(cd.card);
    const tr=st.trick.map(p=>[seatOrder.indexOf(p.seat),CIX(p.card)]); let rev=st.rev, ult=st.ult?SUITIX.indexOf(st.ult):null; const led=st.led?SUITIX.indexOf(st.led):null;
    if(cur===tw&&!h[cur].length&&!rev&&J>=0){ h[cur]=[J]; rev=true; ult=JS; }
    if(cd.reveal&&!rev){ rev=true; ult=JS; h[tw]=h[tw].concat([J]); }
    h[cur]=h[cur].filter(x=>x!==c);
    const td=st.tens.A-st.tens.B, hd=st.hw.A-st.hw.B, led2=tr.length?led:((c/13)|0), tr2=tr.concat([[cur,c]]); let v;
    if(tr2.length===4){
      let pool=ult!==null?tr2.filter(p=>((p[1]/13)|0)===ult):[]; if(!pool.length) pool=tr2.filter(p=>((p[1]/13)|0)===led2);
      let w=pool[0]; for(const p of pool) if(p[1]%13>w[1]%13) w=p; const wa=sa(w[0]); let t=0; for(const p of tr2) if(p[1]%13===8) t++;
      v=srch(h,[],null,rev,ult,td+(wa?t:-t),hd+(wa?1:-1),w[0],-1e9,1e9);
    } else v=srch(h,tr2,led2,rev,ult,td,hd,(cur+1)%4,-1e9,1e9);
    const tv=team==='A'?v:-v; out.push((tv>0?1:0)+(tv-(tv>0?10000:-10000))*0.0002);
  }
  return out;
}
let lastDbg=null;
function aiDecide(seat){
  lastDbg=null;
  const team=TEAM[seat], cand=[];
  legalMoves(seat).forEach(c=>cand.push({card:c,reveal:false}));
  const canRev=canReveal(seat);
  if(canRev) hands[seat].forEach(c=>cand.push({card:c,reveal:true}));
  if(cand.length===1) return cand[0];
  if(F.guard){ const g=safeTen(seat,team); if(g) return g; }
  const sc=cand.map(()=>0); let used=0;
  const useExact=F.exact&&hands[seat].length<=F.exact;
  const N=hands[seat].length>=10?24:(hands[seat].length>=7?40:64), deadline=performance.now()+420;
  for(let n=0;n<N;n++){
    if(n>=6&&performance.now()>deadline) break;
    const smp=aiSample(seat); if(!smp) continue; used++;
    let ex=null;
    if(useExact){ try{ ex=exactAll(simInit(seat,smp),cand,team); }catch(err){ ex=null; } }
    cand.forEach((cd,i)=>{ if(ex){ sc[i]+=ex[i]; return; } const st=simInit(seat,smp); simRun(st,{card:cd.card,reveal:cd.reveal}); sc[i]+=simValue(st,team); });
  }
  if(!used){ const m=legalMoves(seat); return {card:lowJunk(m,ultimateSuit),reveal:false}; }
  cand.forEach((cd,i)=>{ sc[i]=sc[i]/used - 0.0004*rv(cd.card.rank) - (cd.card.rank==='10'?0.0004:0); });
  lastDbg={n:used,c:cand.map((cd,i)=>({id:cd.card.id,r:cd.reveal,s:+sc[i].toFixed(4)}))};
  let bn=-1e9,bi=-1,br=-1e9,ri=-1;
  cand.forEach((cd,i)=>{ if(cd.reveal){ if(sc[i]>br){ br=sc[i]; ri=i; } } else if(sc[i]>bn){ bn=sc[i]; bi=i; } });
  const pv=trick.length>0&&mem.voids[PARTNER[seat]].has(ledSuit);
  const margin=pv?0.012:0.045;
  if(ri>=0&&br>bn+margin) return cand[ri];
  return cand[bi];
}
function aiTeach(seat,c){
  if(!F.teach){
    const S0=c.suit, rest0=hands[seat].filter(x=>x.id!==c.id&&x.suit===S0);
    if(rest0.length===0) return true;
    if(rest0.length===1&&rest0[0].rank==='10') return true;
    if(c.rank==='10') return false;
    const un0=FULLDECK.filter(x=>x.suit===S0&&!mem.played.has(x.id));
    let top0=-1; un0.forEach(x=>{ if(rv(x.rank)>top0) top0=rv(x.rank); });
    return (rv(c.rank)===top0||rest0.some(x=>rv(x.rank)===top0))&&un0.some(x=>x.rank==='10')&&!hands[seat].some(x=>x.suit===S0&&x.rank==='10');
  }
  /* Teach is only used for two things:
     1) I KEEP the 10 of this suit and want partner to lead a high card of it, so my 10 is captured;
     2) I hold the top card of this suit and the 10 is still out there, so partner may hold it and can throw it on my winner. */
  if(c.rank==='10') return false;
  const S=c.suit, rest=hands[seat].filter(x=>x.id!==c.id&&x.suit===S);
  if(rest.some(x=>x.rank==='10')) return true;                                   // case 1
  const un=FULLDECK.filter(x=>x.suit===S&&!mem.played.has(x.id)&&!hands[seat].some(h=>h.id===x.id)||x.id===c.id&&false);
  let top=-1; FULLDECK.forEach(x=>{ if(x.suit===S&&!mem.played.has(x.id)&&rv(x.rank)>top) top=rv(x.rank); });
  const tenOut=FULLDECK.some(x=>x.suit===S&&x.rank==='10'&&!mem.played.has(x.id)&&!hands[seat].some(h=>h.id===x.id));
  const haveTop=rv(c.rank)===top||rest.some(x=>rv(x.rank)===top);
  const P=PARTNER[seat]; if(mem.voids[P]&&mem.voids[P].has(S)) return false;      // partner cannot hold it
  const oppTold=mem.teach.some(t=>TEAM[t.seat]!==TEAM[seat]&&t.suit===S);         // an opponent already signalled this suit: the 10 is probably theirs
  return haveTop&&tenOut&&!oppTold;                                              // case 2
}


onmessage=function(e){
  const m=e.data;
  hands=m.hands; jokerCard=m.jokerCard; jokerRevealed=m.jokerRevealed; ultimateSuit=m.ultimateSuit; twelveSeat=m.twelveSeat;
  trick=m.trick; ledSuit=m.ledSuit; tensCap={A:{length:m.tens.A},B:{length:m.tens.B}}; handsWon=m.handsWon;
  mem.played=new Set(m.played); mem.voids={}; for(const k in m.voids) mem.voids[k]=new Set(m.voids[k]); mem.teach=m.teach;
  let d; try{ d=aiDecide(m.seat); d={cardId:d.card.id,reveal:d.reveal,teach:aiTeach(m.seat,d.card),dbg:lastDbg}; }catch(err){ d={error:String(err)}; }
  d.id=m.id; postMessage(d);
};
