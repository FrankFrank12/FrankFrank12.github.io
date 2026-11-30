/* node lab/run.js --games 100 --a v1 --b v1 --analyze 5 --workers 2 --out results/run1.json */
const {Worker,isMainThread,parentPort,workerData}=require('worker_threads'), fs=require('fs'), path=require('path');
const E=require('./engine.js');
if(!isMainThread){
  const srcs=workerData.srcs; const recs=E.runBatch(workerData.job,srcs,r=>parentPort.postMessage({progress:1}));
  parentPort.postMessage({done:recs}); return;
}
const arg=(k,d)=>{ const i=process.argv.indexOf('--'+k); return i>=0?process.argv[i+1]:d; };
const N=+arg('games',100), A=arg('a','v1'), B=arg('b','v1'), analyze=+arg('analyze',5), W=+arg('workers',require('os').cpus().length), out=arg('out','results/last.json'), budget=+arg('budget',3e6);
const srcs={}; for(const n of new Set([A,B])) srcs[n]=fs.readFileSync(path.join(__dirname,'brains',n+'.js'),'utf8');
const games=[]; for(let i=0;i<N;i+=2){ const deal=E.newDeal(); games.push({idx:i,pair:i/2,A:A,B:B,deal},{idx:i+1,pair:i/2,A:B,B:A,deal}); }   // every deal is played twice, sides swapped
const chunks=Array.from({length:W},()=>[]); games.forEach((g,i)=>chunks[(i>>1)%W].push(g));
let done=0, all=[]; const t0=Date.now();
let fin=0;
chunks.forEach(ch=>{ if(!ch.length){ fin++; return; }
  const w=new Worker(__filename,{workerData:{srcs,job:{games:ch,analyze,budget}}});
  w.on('message',m=>{ if(m.progress){ done++; if(done%10===0||done===N) process.stderr.write(`\r${done}/${N} games  ${((Date.now()-t0)/1000).toFixed(0)}s`); }
    if(m.done){ all=all.concat(m.done); if(++fin===chunks.length) finish(); } });
  w.on('error',e=>{ console.error(e); process.exit(1); }); });
function finish(){
  all.sort((a,b)=>a.idx-b.idx);
  fs.mkdirSync(path.dirname(out),{recursive:true}); fs.writeFileSync(out,JSON.stringify(all));
  const S=E.summarize(all); if(A!==B) console.log('DUPLICATE',JSON.stringify(E.duplicate(all,A,B))); console.log('\n'+JSON.stringify(S,null,1)); console.log('saved',out,'in',((Date.now()-t0)/1000).toFixed(0)+'s');
}
