const E=require('./engine.js'),fs=require('fs');
for(const f of process.argv.slice(2)){ const recs=JSON.parse(fs.readFileSync(f)); const S=E.summarize(recs); const names=Object.keys(S); const a=names[0]; let line=f.split('/').pop()+': ';
  for(const n of names){ const o=S[n]; line+=`${n} ${o.wins}/${o.games} (${(100*o.wins/o.games).toFixed(0)}%) tens ${o.tens}-${o.tensAgainst} ms/mv ${(o.ms/o.moves).toFixed(0)} | `; } console.log(line); }
