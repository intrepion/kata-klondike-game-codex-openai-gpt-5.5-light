const fs=require('node:fs'),p=require('node:path'),os=require('node:os'),cp=require('node:child_process'),a=require('node:assert/strict'),ts=require('typescript'),{createInstrumenter}=require('istanbul-lib-instrument'),{createCoverageMap}=require('istanbul-lib-coverage');
const root=p.resolve(__dirname,'../..'), src='game.ts';
const i=createInstrumenter({esModules:false,parserPlugins:['typescript']});
const code=i.instrumentSync(fs.readFileSync(p.join(root,src),'utf8'),src), expected=JSON.parse(JSON.stringify(i.lastFileCoverage()));
const js=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const stage=fs.mkdtempSync(p.join(os.tmpdir(),'klondike-coverage-'));
try {
 fs.mkdirSync(p.join(stage,'tests'));
 const put=(n,v)=>fs.writeFileSync(p.join(stage,n),v);
 put('game.js',js);
 put('tests/model.test.js',fs.readFileSync(p.join(root,'tests/model.test.js')));
 put('app.test.cjs',fs.readFileSync(p.join(__dirname,'app.test.cjs')));
 put('suite.cjs',"const fs=require('node:fs'),vm=require('node:vm'),contexts=[],run=vm.runInContext;vm.runInContext=(s,c,...args)=>{const r=run(s,c,...args);if(c.__coverage__&&!contexts.includes(c.__coverage__))contexts.push(c.__coverage__);return r};require('./tests/model.test.js');require('./app.test.cjs');process.on('exit',()=>fs.writeFileSync('suite.json',JSON.stringify([globalThis.__coverage__,...contexts])));");
 cp.execFileSync(process.execPath,['suite.cjs'],{cwd:stage,timeout:20000,stdio:'inherit'});
 const proofs=JSON.parse(fs.readFileSync(p.join(stage,'suite.json'),'utf8')),all=createCoverageMap({});
 a.ok(proofs.length>=5);
 for(const proof of proofs){a.deepEqual(Object.keys(proof),[src]);for(const k of ['statementMap','fnMap','branchMap'])a.deepEqual(proof[src][k],expected[k]);all.merge(proof);}
 const {lines,branches}=all.getCoverageSummary().toJSON();
 const report=JSON.stringify({scope:[src],lines,branches});
 console.log(report);
 if(process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,'Klondike authored coverage: '+lines.covered+'/'+lines.total+' lines ('+lines.pct+'%), '+branches.covered+'/'+branches.total+' branches ('+branches.pct+'%).\n');
} finally { fs.rmSync(stage,{recursive:true,force:true}); }
