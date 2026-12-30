// Produce a different, fixed-origin private package. No runtime URL override,
// browser redirect, production session or user-supplied auth key is allowed.
import { mkdtemp,cp,symlink,readFile,writeFile,rm,mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../', import.meta.url));
const work=await mkdtemp(join(root,'..','..','.vf4-stage-'));
try{
  for(const f of ['src','scripts','skills','package.json','FOXY-LICENSE-APACHE-2.0.txt','FOXY-NOTICE.txt'])
    await cp(join(root,f),join(work,f),{recursive:true});
  await symlink(resolve(root,'node_modules'),join(work,'node_modules'),'junction');
  const edit=async(file,fn)=>{
    const path=join(work,'scripts',file);
    const source=await readFile(path,'utf8');
    const dest=fn(source);
    if(dest===source)throw Error('Unexpected staging input');
    await writeFile(path,dest);
  };
  await edit('agentshield-version.mjs',s=>s.replace('0.7.0-beta.15','0.7.0-beta.15-staging.1'));
  await edit('agentshield-account.mjs',s=>s
    .replaceAll('https://vibeguard-api-zs2y.onrender.com','https://vibesane-phase12-staging-api.onrender.com')
    .replaceAll('https://vibesane.app','https://vibesane-phase12-staging-web.onrender.com')
    .replaceAll('.foxy', '.foxy-staging')
    .replace('const token = env.FOXY_ACCESS_TOKEN;', "const token = env.FOXY_ACCESS_TOKEN; if(token !== undefined && !device)throw Error('Staging requires a separate device login.');")
    .replace('if (!manual) return browserLogin', "if(manual)throw Error('No staging manual keys.'); if (!manual) return browserLogin")
    .replace("if (typeof code !== 'string'", "if (protocol !== 2 || typeof code !== 'string'"));
  const run=name=>execFileSync(process.execPath,['scripts/'+name+'.mjs'],{cwd:work,encoding:'utf8'});
  run('build-agentshield');
  const result=JSON.parse(run('package-agentshield-beta'));
  if(result.version!=='0.7.0-beta.15-staging.1')throw Error('Unexpected build');
  for(const file of result.contents.filter(x=>x.endsWith('.mjs'))){
    const code=await readFile(join(work,'dist/agentshield-beta-stage',file),'utf8');
    if(/vibeguard-api-zs2y|vibesane\.app\/settings#foxy-account/.test(code))throw Error('Unexpected destination in '+file);
  }
  await mkdir(join(root,'dist'),{recursive:true});
  result.archive=await (async()=>{
    const path=join(root,'dist','vibesane-foxy-'+result.version+'.tgz');
    await cp(result.archive,path);
    return path;
  })();
  console.log(JSON.stringify(result));
}finally{await rm(work,{recursive:true,force:true});}
