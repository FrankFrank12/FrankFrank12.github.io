/* node lab/mk.js name '{"teach":1,"guard":0,"exact":0,"belief":0}'  -> lab/brains/name.js from v3.tpl.js */
const fs=require('fs'),p=require('path'); const [,,name,flags]=process.argv;
const t=fs.readFileSync(p.join(__dirname,'brains','v3.tpl.js'),'utf8');
fs.writeFileSync(p.join(__dirname,'brains',name+'.js'),t.replace(/\/\*F\*\/.*\/\*F\*\//,'/*F*/'+flags+'/*F*/'));
