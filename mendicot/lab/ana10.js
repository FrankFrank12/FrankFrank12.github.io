const E=require('./engine.js'),fs=require('fs');
const recs=JSON.parse(fs.readFileSync(process.argv[2]));
const rv=r=>['2','3','4','5','6','7','8','9','10','J','Q','K','A'].indexOf(r);
const BY=E.BYID; let opp={},thrown={}; const byTrick=Array(14).fill(0).map(()=>({opp:0,thr:0,cut:0}));
for(const r of recs){ const played=new Set();
  for(const t of r.tricks){ const pl=[];
    for(const p of t.plays){
      const c=BY[p.card];
      if(pl.length>0){ const led=BY[pl[0].card].suit;
        const myTen=p.hand.map(id=>BY[id]).find(x=>x.rank==='10'&&x.suit===led);
        // current best in trick (no joker revealed assumed)
        if(myTen&&p.legal.length>=1&&p.legal.every(id=>BY[id].suit===led)&&!r.tricks.some(()=>false)){
          let best=pl[0]; for(const q of pl) if(BY[q.card].suit===led&&rv(BY[q.card].rank)>rv(BY[best.card].rank)) best=q;
          const partnerWin=E.TEAM[best.seat]===E.TEAM[p.seat]&&!t.ult;
          // top unplayed in suit (excluding trick cards)
          let top=-1; for(const x of E.DECK) if(x.suit===led&&!played.has(x.id)&&!pl.some(q=>q.card===x.id)&&x.id!==myTen.id&&rv(x.rank)>top){ if(!p.hand.includes(x.id)) top=rv(x.rank); else if(rv(x.rank)>top) top=rv(x.rank); }
          const partnerTop=rv(BY[best.card].rank)>top;
          if(partnerWin&&partnerTop){ const k=byTrick[t.no]; k.opp++; if(p.card===myTen.id) k.thr++; }
        }
      }
      pl.push(p);
    }
    t.plays.forEach(p=>played.add(p.card));
  }
}
console.log('trick  opportunities (partner winning w/ top card, bot had 10 of led suit)  thrown');
byTrick.forEach((k,i)=>{ if(k.opp) console.log(String(i).padStart(3),String(k.opp).padStart(5),String(k.thr).padStart(5),(100*k.thr/k.opp).toFixed(0)+'%'); });
