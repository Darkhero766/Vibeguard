import { useId, useState } from 'react';
import { ArrowRight, GitPullRequest, ShieldCheck, Terminal, Search, Globe } from 'lucide-react';

const products = [
  { name: 'Foxy MCP', description: 'Verify edits in your coding agent.', href: '/foxy', Icon: Terminal },
  { name: 'PR Review', description: 'Review changes before merge.', href: '/github-protection', Icon: GitPullRequest },
  { name: 'Repository Scanner', description: 'Inspect repository-wide findings.', href: '/github-security-scanner', Icon: Search },
  { name: 'SUE', description: 'Check launch-readiness signals.', href: '/audit', Icon: Globe },
];
const steps = [
  { title: 'Detect', text: 'Inspect an access-control pattern.', code: 'SELECT * FROM notes;', result: 'Review required' },
  { title: 'Recheck', text: 'Formatting is not remediation.', code: 'SELECT *\nFROM notes;', result: 'Finding remains' },
  { title: 'Verify', text: 'A scoped query is a candidate fix.', code: 'SELECT * FROM notes\nWHERE owner_id = $1;', result: 'Behavior tests required' },
];

export function ProductLinks() {
  return <div className="vs-product-grid">{products.map(({name,description,href,Icon}) => <a className="vs-product-link" href={href} key={href}><Icon size={23} aria-hidden="true"/><h3>{name}</h3><p>{description}</p><ArrowRight size={17} aria-hidden="true"/></a>)}</div>;
}

/** A conceptual flow, not measured telemetry. All paths have a static fallback. */
function SecurityFlow() {
  const uid = useId().replace(/:/g, '');
  const [paused, setPaused] = useState(false);
  return <figure className={'vs-flow' + (paused ? ' is-paused' : '')}>
    <div className="vs-flow-top"><span>SECURITY / WORKFLOW</span><button type="button" onClick={() => setPaused(p=>!p)} aria-pressed={paused}>{paused?'Resume motion':'Pause motion'}</button></div>
    <svg viewBox="0 0 540 390" role="img" aria-label="Conceptual security workflow: coding agent, pull request and repository feed into review evidence.">
      <defs>
        <pattern id={uid+'grid'} width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity=".08"/></pattern>
        <linearGradient id={uid+'face'} x1="0" x2="1" y1="0" y2="1"><stop stopColor="#f4c842"/><stop offset="1" stopColor="#e9ac28"/></linearGradient>
      </defs>
      <rect width="540" height="390" fill={'url(#'+uid+'grid)'}/>
      <g fill="none" stroke="currentColor" strokeOpacity=".23" strokeWidth="1.4">
        <path d="M110 82H160Q181 82 181 106V158Q181 178 203 178H233"/>
        <path d="M110 190H233"/>
        <path d="M110 298H160Q181 298 181 274V222Q181 202 203 202H233"/>
        <path d="M327 190H400Q419 190 419 170V135H451"/>
        <path d="M327 190H400Q419 190 419 210V245H451"/>
      </g>
      <g className="vs-flow-traces" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="5 140">
        <path stroke="#d77a65" d="M110 82H160Q181 82 181 106V158Q181 178 203 178H233"/>
        <path stroke="#d1a522" d="M110 190H233"/>
        <path stroke="#d77a65" d="M110 298H160Q181 298 181 274V222Q181 202 203 202H233"/>
        <path stroke="#d1a522" d="M327 190H400Q419 190 419 170V135H451"/>
        <path stroke="#d1a522" d="M327 190H400Q419 190 419 210V245H451"/>
      </g>
      {[{y:82,label:'Agent',mark:'>_'},{y:190,label:'Pull request',mark:'PR'},{y:298,label:'Repository',mark:'{}'}].map(n=><g key={n.label}><rect x="24" y={n.y-25} width="86" height="50" rx="5" className="vs-node"/><text x="67" y={n.y+5} textAnchor="middle" className="vs-node-symbol">{n.mark}</text><text x="67" y={n.y+43} textAnchor="middle" className="vs-node-label">{n.label}</text></g>)}
      <g className="vs-core">
        <path d="M232 171L280 145 328 171 280 197Z" fill={'url(#'+uid+'face)'}/>
        <path d="M232 171V218L280 244V197Z" fill="#bd8d24"/>
        <path d="M280 197V244L328 218V171Z" fill="#8e6922"/>
        <path d="M257 171L280 159 303 171 280 183Z" fill="none" stroke="#26231c" strokeWidth="2"/>
        <path d="M275 171L280 168 285 171 280 174Z" fill="#26231c"/>
      </g>
      <text x="280" y="271" textAnchor="middle" className="vs-node-label">Review evidence</text>
      {[{y:135,label:'Findings',mark:'!'},{y:245,label:'Recheck',mark:'↻'}].map(n=><g key={n.label}><rect x="451" y={n.y-23} width="65" height="46" rx="5" className="vs-node"/><text x="483" y={n.y+5} textAnchor="middle" className="vs-node-symbol">{n.mark}</text><text x="483" y={n.y+40} textAnchor="middle" className="vs-node-label">{n.label}</text></g>)}
    </svg>
    <figcaption>Conceptual flow · not live scan data</figcaption>
  </figure>;
}

export function EditorialLanding() {
  const [step,setStep] = useState(0);
  const current = steps[step]!;
  return <div className="vs-editorial">
    <section className="vs-hero">
      <div><p className="vs-eyebrow">Security for AI development</p><h1>Build with AI.<br/>Ship with <span>evidence.</span></h1><p className="vs-intro">Inspect code. Review changes. Verify before release.</p><div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started free <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="#how-it-works">See the workflow</a></div></div>
      <SecurityFlow/>
    </section>
    <section className="vs-section" id="how-it-works"><p className="vs-eyebrow">Interactive example</p><h2>Find it. Recheck it.</h2><div className="vs-demo"><div className="vs-demo-controls" role="group" aria-label="Illustrative verification steps">{steps.map((s,i)=><button type="button" key={s.title} aria-pressed={step===i} onClick={()=>setStep(i)}><span>0{i+1}</span>{s.title}</button>)}</div><div className="vs-demo-body"><div aria-live="polite"><p className="vs-eyebrow">Illustrative · not a live scan</p><h3>{current.title}</h3><p>{current.text}</p><p className="vs-result"><ShieldCheck size={18}/>{current.result}</p></div><pre><code>{current.code}</code></pre></div></div></section>
    <section className="vs-section"><p className="vs-eyebrow">The platform</p><h2>Three checkpoints. One workflow.</h2><ProductLinks/></section>
    <section className="vs-section vs-split vs-spotlight"><div><p className="vs-eyebrow">Foxy MCP</p><h2>Meet your local reviewer.</h2><p className="vs-intro">Read-only. Workspace-bound. Evidence-first.</p><div className="vs-actions"><a className="vs-press" href="/foxy#install">Explore installation <ArrowRight size={17}/></a></div></div><div className="vs-terminal-example"><div><Terminal size={16}/> Installation · Bash</div><pre><code>curl -fsSL https://vibesane.app/install.sh | bash</code></pre><p>Check supported hosts and release availability.</p></div></section>
    <section className="vs-section vs-faq"><h2>Good to know.</h2><details><summary>Does Foxy upload my source code?</summary><p>Foxy's local MCP scanner operates on authorized local workspaces. See the product documentation for supported hosts, scope and limitations.</p></details><details><summary>Does a clean scan guarantee security?</summary><p>No. Static checks can miss vulnerabilities. Review scan coverage and run appropriate behavior tests.</p></details><details><summary>What is SUE?</summary><p>SUE examines public launch-readiness signals. It is not a compliance certification.</p></details></section>
    <section className="vs-section vs-final"><h2>Make security part of the edit.</h2><div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="/pricing">View pricing</a></div></section>
  </div>;
}
