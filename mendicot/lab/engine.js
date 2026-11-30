/* Bot Lab engine: headless Mendicot rules + brain loader + perfect-information hindsight solver.
   Works in Node (require) and in a browser/Web Worker (global LabEngine). */
(function(root){
const SUITS=['♠','♥','♣','♦'], COLORS={'♠':'black','♥':'red','♣':'black','♦':'red'};
const RANKS=['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const SEATS=['bottom','left','top','right'];
const TEAM={bottom:'A',top:'A',left:'B',right:'B'};
const rv=r=>RANKS.indexOf(r);
function buildDeck(){ const d=[]; for(const s of SUITS) for(const r of RANKS) d.push({rank:r,suit:s,color:COLORS[s],id:r+s}); return d; }
const DECK=buildDeck(), BYID={}; DECK.forEach(c=>BYID[c.id]=c);
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }

/* ---------- brain loader: a brain is the source text of an AI worker (see lab/brains/*.js) ---------- */
function makeBrain(src){
  const body=src.replace(/onmessage\s*=\s*function\s*\(e\)\s*\{/,'return function(e){');
  if(body===src) throw new Error('brain has no onmessage handler');
  let out=null;
  const handler=new Function('postMessage','performance',body)(d=>{ out=d; }, root.performance||{now:()=>Date.now()});
  return m=>{ out=null; handler({data:m}); return out; };
}

/* ---------- one full game ---------- */
function newDeal(){
  const deck=shuffle(DECK); const joker=deck.pop(); const twelve=SEATS[Math.floor(Math.random()*4)];
  const hands={bottom:[],left:[],top:[],right:[]};
  for(let r=0;r<13;r++) for(const s of SEATS) if(s!==twelve||r<12) hands[s].push(deck.pop().id);
  return {joker:joker.id,twelve,hands};
}
function playGame(brains,opt){
  opt=opt||{};
  const t0=Date.now();
  const deal=opt.deal||newDeal(); const joker=BYID[deal.joker], twelve=deal.twelve;
  const hands={}; SEATS.forEach(s=>hands[s]=deal.hands[s].map(id=>BYID[id]));
  const hands0={}; SEATS.forEach(s=>hands0[s]=hands[s].map(c=>c.id));
  const mem={played:new Set(),voids:{bottom:new Set(),left:new Set(),top:new Set(),right:new Set()},teach:[]};
  let revealed=false, ult=null, trick=[], led=null, trickNo=1, cur=twelve;
  const tens={A:0,B:0}, hw={A:0,B:0}, tensSuits={A:[],B:[]};
  const rec={joker:joker.id,twelve,hands0,tricks:[],brains:opt.names||{A:'?',B:'?'}};
  let tr={no:1,plays:[]};
  const legal=seat=>{ if(!trick.length) return hands[seat].slice(); const f=hands[seat].filter(c=>c.suit===led); return f.length?f:hands[seat].slice(); };
  const canRev=seat=>!revealed&&seat!==twelve&&trick.length>0&&hands[seat].length>0&&!hands[seat].some(c=>c.suit===led);
  const doReveal=()=>{ revealed=true; ult=joker.suit; hands[twelve].push(joker); };
  for(;;){
    if(cur===twelve&&!hands[cur].length&&!revealed){ doReveal(); tr.forced=true; }
    if(!hands[cur].length) throw new Error('empty hand for '+cur);
    const team=TEAM[cur];
    const voids={}; for(const k in mem.voids) voids[k]=[...mem.voids[k]];
    const msg={id:0,seat:cur,hands,jokerCard:joker,jokerRevealed:revealed,ultimateSuit:ult,twelveSeat:twelve,ledSuit:led,
      trick:trick.map(p=>({seat:p.seat,card:p.card})),tens:{A:tens.A,B:tens.B},handsWon:{A:hw.A,B:hw.B},
      played:[...mem.played],voids,teach:mem.teach.map(t=>Object.assign({},t))};
    const tb=Date.now();
    let d=null; try{ d=brains[team](msg); }catch(e){ d={error:String(e)}; }
    const ms=Date.now()-tb;
    const lg=legal(cur); let card=d&&!d.error&&lg.find(c=>c.id===d.cardId), reveal=!!(d&&d.reveal), teach=!!(d&&d.teach), fallback=false;
    if(reveal&&!canRev(cur)) reveal=false;
    if(reveal&&!card) card=hands[cur].find(c=>c.id===(d&&d.cardId));
    if(!card){ card=lg[0]; reveal=false; teach=false; fallback=true; }
    const play={seat:cur,card:card.id,reveal,teach,hand:hands[cur].map(c=>c.id),legal:lg.map(c=>c.id),ms,dbg:(d&&d.dbg)||null};
    if(fallback) play.fallback=(d&&d.error)||'nocard';
    if(d&&d.error) play.error=d.error;
    // state snapshot for the hindsight solver (taken before the move)
    play.snap={hands:SEATS.map(s=>hands[s].map(c=>c.id)),trick:trick.map(p=>[p.seat,p.card.id]),led,revealed,ult,twelve,tens:[tens.A,tens.B],hw:[hw.A,hw.B],cur};
    if(reveal){ mem.voids[cur].add(led); doReveal(); }
    hands[cur]=hands[cur].filter(c=>c.id!==card.id);
    if(trick.length&&card.suit!==led) mem.voids[cur].add(led);
    mem.played.add(card.id); if(teach) mem.teach.push({seat:cur,suit:card.suit,trickNo});
    if(!trick.length) led=card.suit;
    trick.push({seat:cur,card}); tr.plays.push(play);
    if(trick.length===4){
      const ultC=ult?trick.filter(p=>p.card.suit===ult):[];
      const pool=ultC.length?ultC:trick.filter(p=>p.card.suit===led);
      const win=pool.reduce((a,b)=>rv(b.card.rank)>rv(a.card.rank)?b:a);
      const wt=TEAM[win.seat], t10=trick.filter(p=>p.card.rank==='10');
      hw[wt]++; t10.forEach(p=>{ tens[wt]++; tensSuits[wt].push(p.card.suit); });
      tr.led=led; tr.winner=win.seat; tr.winTeam=wt; tr.tens=t10.map(p=>p.card.suit); tr.winCard=win.card.id; tr.ult=ult;
      rec.tricks.push(tr);
      trick=[]; led=null; trickNo++; cur=win.seat; tr={no:trickNo,plays:[]};
      if(SEATS.every(s=>!hands[s].length)) break;
    } else cur=SEATS[(SEATS.indexOf(cur)+1)%4];
  }
  const w=tens.A!==tens.B?(tens.A>tens.B?'A':'B'):(hw.A>hw.B?'A':'B');
  rec.result={winner:w,tensA:tens.A,tensB:tens.B,handsA:hw.A,handsB:hw.B,why:tens.A!==tens.B?'tens':'hands',ms:Date.now()-t0};
  return rec;
}

/* =====================================================================
   Hindsight solver: with ALL hands known (and the Joker known), what is the game-theoretic
   best move?  Value is from team A's view: +-10000 for the result, 100*tenDiff + handDiff as tie-break.
   ===================================================================== */
const CI=id=>{ const c=BYID[id]; return SUITS.indexOf(c.suit)*13+rv(c.rank); };     // 0..51
const cSuit=i=>(i/13)|0, cRank=i=>i%13;
const ID=i=>RANKS[cRank(i)]+SUITS[cSuit(i)];
const TEN=8;
function Solver(snap0,joker,limit){
  const tt=new Map(); let nodes=0; const J=CI(joker), JS=cSuit(J); const tw=SEATS.indexOf(snap0.twelve);
  const teamA=s=>s===0||s===2;
  function finish(td,hd){ const win=td!==0?td>0:hd>0; return (win?10000:-10000)+100*td+hd; }
  // state: h (4 arrays), tr (array of [seat,card]), led, rev, ult, td, hd, cur
  function key(h,tr,led,rev,td,hd,cur){ return h[0].join(',')+'|'+h[1].join(',')+'|'+h[2].join(',')+'|'+h[3].join(',')+'|'+tr.map(p=>p[0]+':'+p[1]).join(',')+'|'+(rev?1:0)+'|'+td+'|'+hd+'|'+cur; }
  function search(h,tr,led,rev,ult,td,hd,cur,alpha,beta){
    if(++nodes>limit) throw 'budget';
    if(cur===tw&&!h[cur].length&&!rev){ h=h.slice(); h[cur]=[J]; rev=true; ult=JS; }
    if(!h[cur].length) return finish(td,hd);
    const k=key(h,tr,led,rev,td,hd,cur); const hit=tt.get(k); const a0=alpha, b0=beta;
    if(hit!==undefined){ if(hit.f===0) return hit.v; if(hit.f===1){ if(hit.v>=beta) return hit.v; if(hit.v>alpha) alpha=hit.v; } else { if(hit.v<=alpha) return hit.v; if(hit.v<beta) beta=hit.v; } if(alpha>=beta) return hit.v; }
    const mine=h[cur]; let lg=mine;
    if(tr.length){ const f=mine.filter(c=>cSuit(c)===led); if(f.length) lg=f; }
    const canRev=!rev&&cur!==tw&&tr.length>0&&!mine.some(c=>cSuit(c)===led);
    const A=teamA(cur); let best=A?-1e9:1e9;
    const opts=[]; for(const c of lg) opts.push([c,false]); if(canRev) for(const c of mine) opts.push([c,true]);
    for(const [c,rvl] of opts){
      let h2=h.slice(), rev2=rev, ult2=ult;
      let hh=mine.filter(x=>x!==c);
      if(rvl){ rev2=true; ult2=JS; h2[tw]=h2[tw].concat([J]); }
      h2[cur]=hh;
      const led2=tr.length?led:cSuit(c); const tr2=tr.concat([[cur,c]]);
      let v;
      if(tr2.length===4){
        let pool=ult2!==null?tr2.filter(p=>cSuit(p[1])===ult2):[]; if(!pool.length) pool=tr2.filter(p=>cSuit(p[1])===led2);
        let w=pool[0]; for(const p of pool) if(cRank(p[1])>cRank(w[1])) w=p;
        const wa=teamA(w[0]); let t=0; for(const p of tr2) if(cRank(p[1])===TEN) t++;
        v=search(h2,[],null,rev2,ult2,td+(wa?t:-t),hd+(wa?1:-1),w[0],alpha,beta);
      } else v=search(h2,tr2,led2,rev2,ult2,td,hd,(cur+1)%4,alpha,beta);
      if(A){ if(v>best) best=v; if(best>alpha) alpha=best; } else { if(v<best) best=v; if(best<beta) beta=best; }
      if(alpha>=beta) break;
    }
    if(tt.size>400000) tt.clear();
    tt.set(k,{v:best,f:best<=a0?2:(best>=b0?1:0)}); return best;
  }
  return {tt,get nodes(){ return nodes; },set nodes(v){ nodes=v; },
    /* value of playing (card,reveal) from the snapshot */
    valueOf(snap,card,reveal){
      const h=snap.hands.map(a=>a.map(CI)); const cur=SEATS.indexOf(snap.cur); const c=CI(card);
      const tr=snap.trick.map(p=>[SEATS.indexOf(p[0]),CI(p[1])]);
      let rev=snap.revealed, ult=snap.ult?SUITS.indexOf(snap.ult):null; let led=snap.led?SUITS.indexOf(snap.led):null;
      if(cur===tw&&!h[cur].length&&!rev){ h[cur]=[J]; rev=true; ult=JS; }
      if(reveal){ rev=true; ult=JS; h[tw]=h[tw].concat([J]); }
      h[cur]=h[cur].filter(x=>x!==c);
      const led2=tr.length?led:cSuit(c); const tr2=tr.concat([[cur,c]]);
      const td=snap.tens[0]-snap.tens[1], hd=snap.hw[0]-snap.hw[1];
      nodes=0;
      if(tr2.length===4){
        let pool=ult!==null?tr2.filter(p=>cSuit(p[1])===ult):[]; if(!pool.length) pool=tr2.filter(p=>cSuit(p[1])===led2);
        let w=pool[0]; for(const p of pool) if(cRank(p[1])>cRank(w[1])) w=p;
        const wa=teamA(w[0]); let t=0; for(const p of tr2) if(cRank(p[1])===TEN) t++;
        return search(h,[],null,rev,ult,td+(wa?t:-t),hd+(wa?1:-1),w[0],-1e9,1e9);
      }
      return search(h,tr2,led2,rev,ult,td,hd,(cur+1)%4,-1e9,1e9);
    }};
}

/* Analyse one finished game.  maxCards = largest per-player hand size analysed exactly; budget = nodes per move. */
function analyzeGame(rec,maxCards,budget){
  maxCards=maxCards||6; budget=budget||4e6;
  for(const tr of rec.tricks) for(const p of tr.plays){
    const n=p.snap.hands[SEATS.indexOf(p.seat)].length; // cards in mover's hand
    if(n>maxCards){ continue; }
    const S=Solver(p.snap,rec.joker,budget); const A=TEAM[p.seat]==='A'; const opts=[];
    const lg=p.legal; for(const c of lg) opts.push([c,false]);
    const canRev=!p.snap.revealed&&p.seat!==p.snap.twelve&&p.snap.trick.length>0&&!p.snap.hands[SEATS.indexOf(p.seat)].some(x=>BYID[x].suit===p.snap.led);
    if(canRev) for(const c of p.hand) opts.push([c,true]);
    try{
      const vals=opts.map(([c,r])=>({card:c,reveal:r,v:S.valueOf(p.snap,c,r)}));
      const sgn=A?1:-1; vals.forEach(x=>x.v*=sgn);
      vals.sort((a,b)=>b.v-a.v);
      const mine=vals.find(x=>x.card===p.card&&x.reveal===p.reveal);
      const best=vals[0], loss=best.v-mine.v;
      p.ana={best:{card:best.card,reveal:best.reveal,v:best.v},mine:mine.v,loss,
        kind:loss===0?'best':((best.v>0)!==(mine.v>0)?'blunder':'inaccuracy'),
        top:vals.slice(0,4).map(x=>({card:x.card,reveal:x.reveal,v:x.v})),nodes:S.nodes};
    }catch(e){ if(e==='budget') p.ana={skipped:'budget'}; else throw e; }
  }
  return rec;
}

/* ---------- batch + summary (shared by the Node runner and the browser lab) ---------- */
function runBatch(job,brainSrcs,onGame){
  const brains={}; for(const k in brainSrcs) brains[k]=makeBrain(brainSrcs[k]);
  const out=[];
  for(const g of job.games){                       // g = {idx, A:'v1', B:'v2'}
    const rec=playGame({A:brains[g.A],B:brains[g.B]},{names:{A:g.A,B:g.B},deal:g.deal}); rec.idx=g.idx; rec.pair=g.pair;
    if(job.analyze) analyzeGame(rec,job.analyze,job.budget||3e6);
    out.push(rec); if(onGame) onGame(rec);
  }
  return out;
}
function summarize(recs){
  const S={};    // per brain name
  const get=n=>S[n]||(S[n]={games:0,wins:0,tens:0,tensAgainst:0,hands:0,moves:0,ms:0,maxMs:0,analyzed:0,best:0,inacc:0,blunder:0,loss:0,fallback:0,errors:0,wins4:0,sweptByOpp:0});
  for(const r of recs){
    const R=r.result;
    for(const t of ['A','B']){
      const n=r.brains[t], o=get(n); o.games++; if(R.winner===t) o.wins++;
      const my=t==='A'?R.tensA:R.tensB, th=t==='A'?R.tensB:R.tensA; o.tens+=my; o.tensAgainst+=th; o.hands+=t==='A'?R.handsA:R.handsB;
      if(my===4) o.wins4++; if(th===4) o.sweptByOpp++;
    }
    for(const tr of r.tricks) for(const p of tr.plays){
      const o=get(r.brains[E_TEAM[p.seat]]); o.moves++; o.ms+=p.ms; if(p.ms>o.maxMs) o.maxMs=p.ms; if(p.fallback) o.fallback++; if(p.error) o.errors++;
      if(p.ana&&p.ana.kind){ o.analyzed++; if(p.ana.kind==='best') o.best++; else if(p.ana.kind==='inaccuracy') o.inacc++; else o.blunder++; o.loss+=p.ana.loss; const k=classify(p); if(k){ o.cats=o.cats||{}; const c=o.cats[k]||(o.cats[k]={blunder:0,inacc:0}); if(p.ana.kind==='blunder') c.blunder++; else c.inacc++; } }
    }
  }
  return S;
}
const E_TEAM=TEAM;
/* ---- cheap early-game checks that need no solver (use the real hands stored in each move's snapshot) ---- */
function earlyChecks(rec,out){
  const rvv=rv;
  for(const tr of rec.tricks){
    for(const p of tr.plays){
      const team=TEAM[p.seat], nm=rec.brains[team], o=out[nm]||(out[nm]={safeOpp:0,safeTaken:0,safeByTrick:{},gifts:0,giftsForced:0,giftByTrick:{},tensLost:0});
      const sn=p.snap, h=sn.hands.map(a=>a.map(id=>BYID[id])), me=SEATS.indexOf(p.seat);
      const led=sn.led; const tl=sn.trick.length;
      // 1) safe 10 opportunity: partner currently winning, I hold a legal 10, and no later opponent can beat the winning card
      if(tl>0){
        const tcs=sn.trick.map(q=>({seat:q[0],c:BYID[q[1]]})); const ult=sn.ult;
        const str=c=>(ult&&c.suit===ult)?200+rvv(c.rank):(c.suit===led?100+rvv(c.rank):0);
        let b=tcs[0]; for(const q of tcs) if(str(q.c)>str(b.c)) b=q;
        const legal=p.legal.map(id=>BYID[id]), tens=legal.filter(c=>c.rank==='10');
        if(TEAM[b.seat]===team&&tens.length){
          let beat=false; const bs=str(b.c);
          for(let i=1;i<=3-tl;i++){ const o2=(me+i)%4; if(TEAM[SEATS[o2]]===team) continue; const oh=h[o2], f=oh.filter(c=>c.suit===led), pl=f.length?f:oh;
            if(pl.some(c=>str(c)>bs)) beat=true;
            if(!sn.revealed&&SEATS[o2]!==sn.twelve&&!f.length&&BYID[rec.joker]&&oh.some(c=>c.suit===BYID[rec.joker].suit)) beat=true; }
          if(!beat){ o.safeOpp++; const k=o.safeByTrick[tr.no]||(o.safeByTrick[tr.no]={opp:0,taken:0}); k.opp++; if(BYID[p.card].rank==='10'){ o.safeTaken++; k.taken++; } }
        }
      }
      // 2) voluntary gift: I played a 10 although I had another legal card, and the other team won the trick
      if(BYID[p.card].rank==='10'&&tr.winTeam!==team){
        o.tensLost++; if(p.legal.length>1){ o.gifts++; const k=o.giftByTrick[tr.no]||(o.giftByTrick[tr.no]=0); o.giftByTrick[tr.no]=k+1; } else o.giftsForced++;
      }
    }
  }
}
function early(recs){ const out={}; for(const r of recs) earlyChecks(r,out); return out; }
/* what kind of mistake was this? (for the report) */
function classify(p){
  const a=p.ana; if(!a||!a.kind||a.kind==='best') return null;
  const ch=BYID[p.card], bc=BYID[a.best.card];
  if(p.reveal&&!a.best.reveal) return 'revealed Joker too early / needlessly';
  if(!p.reveal&&a.best.reveal) return 'missed a profitable Joker reveal';
  if(ch.rank==='10'&&bc.rank!=='10') return 'threw a 10 that should have been kept';
  if(bc.rank==='10'&&ch.rank!=='10') return 'kept a 10 that should have been thrown';
  if(rv(ch.rank)>rv(bc.rank)&&ch.suit===bc.suit) return 'played too high a card';
  if(rv(ch.rank)<rv(bc.rank)&&ch.suit===bc.suit) return 'played too low a card';
  if(ch.suit!==bc.suit) return 'wrong suit choice';
  return 'other';
}
/* duplicate scoring: both brains play the SAME deal from both sides; this removes most of the luck */
function duplicate(recs,X,Y){
  const by={}; for(const r of recs) (by[r.pair]=by[r.pair]||[]).push(r);
  let xw=0,yw=0,split=0,n=0,tensX=0,tensY=0;
  for(const k in by){ const g=by[k]; if(g.length!==2) continue; n++; let x=0;
    for(const r of g){ const xt=r.brains.A===X?'A':'B'; if(r.result.winner===xt) x++; const R=r.result; tensX+=xt==='A'?R.tensA:R.tensB; tensY+=xt==='A'?R.tensB:R.tensA; }
    if(x===2) xw++; else if(x===0) yw++; else split++; }
  const dec=xw+yw, p=dec?xw/dec:0.5, z=dec?(xw-yw)/Math.sqrt(dec):0;
  return {deals:n,xSweep:xw,ySweep:yw,split,tensX,tensY,z:+z.toFixed(2)};
}
root.LabEngine={newDeal,duplicate,SEATS,TEAM,makeBrain,playGame,analyzeGame,runBatch,summarize,classify,early,DECK,BYID};
if(typeof module!=='undefined') module.exports=root.LabEngine;
})(typeof self!=='undefined'?self:(typeof global!=='undefined'?global:this));
