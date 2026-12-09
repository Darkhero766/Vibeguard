import { useState } from 'react';
import { ArrowRight, GitPullRequest, ShieldCheck, Terminal, Search, Globe, Check } from 'lucide-react';

const products = [
  { name: 'Foxy MCP', description: 'Recheck AI-generated edits in your coding agent.', href: '/foxy', Icon: Terminal },
  { name: 'PR Review', description: 'Inspect security-sensitive changes before merge.', href: '/github-protection', Icon: GitPullRequest },
  { name: 'Repository Scanner', description: 'Explore findings across supported repository files.', href: '/github-security-scanner', Icon: Search },
  { name: 'SUE', description: 'Review public launch-readiness signals.', href: '/audit', Icon: Globe },
];
const steps = [
  { title: 'Inspect the change', text: 'Foxy identifies a supported security pattern in the authorized workspace.', code: 'SELECT * FROM notes;', result: 'Review tenant isolation' },
  { title: 'Recheck the edit', text: 'A cosmetic change does not resolve the underlying finding.', code: 'SELECT *\nFROM notes;', result: 'Finding remains' },
  { title: 'Gather evidence', text: 'A scoped query is a candidate correction. Static checks do not prove runtime authorization.', code: 'SELECT * FROM notes\nWHERE owner_id = $1;', result: 'Behavior tests still required' },
];
export function ProductLinks() {
  return <div className="vs-product-grid">{products.map(({name,description,href,Icon}) => <a className="vs-product-link" href={href} key={href}><Icon size={23} aria-hidden="true"/><h3>{name}</h3><p>{description}</p><ArrowRight size={17} aria-hidden="true"/></a>)}</div>;
}
export function EditorialLanding() {
  const [step,setStep] = useState(0);
  const current = steps[step]!;
  return <div className="vs-editorial">
    <section className="vs-hero">
      <div><p className="vs-eyebrow">Security for AI-assisted development</p><h1>Build with AI.<br/>Ship with <span>evidence.</span></h1><p className="vs-intro">Inspect code as you write it, review changes before merge, and check your product before launch.</p><div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started free <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="#how-it-works">See how it works</a></div></div>
      <div className="vs-sculpture" aria-hidden="true"><div className="vs-slab vs-slab-one">INSPECT</div><div className="vs-slab vs-slab-two">RECHECK</div><div className="vs-slab vs-slab-three">KEEP THE EVIDENCE</div></div>
    </section>
    <section className="vs-section" id="how-it-works"><p className="vs-eyebrow">A development workflow</p><h2>One change. Three checkpoints.</h2><p className="vs-intro">From your coding agent to a pull request and the wider repository.</p><div className="vs-demo"><div className="vs-demo-controls" role="group" aria-label="Illustrative verification steps">{steps.map((s,i)=><button type="button" key={s.title} aria-pressed={step===i} onClick={()=>setStep(i)}><span>0{i+1}</span>{s.title}</button>)}</div><div className="vs-demo-body"><div><p className="vs-eyebrow">Illustrative example · not a live scan</p><h3>{current.title}</h3><p>{current.text}</p><p className="vs-result"><ShieldCheck size={18}/>{current.result}</p></div><pre><code>{current.code}</code></pre></div></div></section>
    <section className="vs-section"><p className="vs-eyebrow">Explore the platform</p><h2>Focused tools, one workflow.</h2><ProductLinks/></section>
    <section className="vs-section vs-split vs-spotlight">
      <div><p className="vs-eyebrow">Foxy / local-first MCP</p><h2>Meet the reviewer in your coding agent.</h2><p className="vs-intro">Install Foxy in a supported environment and inspect supported security patterns without uploading your workspace.</p><div className="vs-actions"><a className="vs-press" href="/foxy#install">Install Foxy <ArrowRight size={17}/></a></div></div>
      <div className="vs-terminal-example"><div><Terminal size={16}/> Installation · Bash</div><pre><code>curl -fsSL https://vibesane.app/install.sh | bash</code></pre><p>See the Foxy page for current release availability, supported hosts and requirements.</p></div>
    </section>
    <section className="vs-section vs-split"><div><p className="vs-eyebrow">Designed for developers</p><h2>Keep the context.<br/>Keep control.</h2></div><div className="vs-principles">{['Local-first Foxy inspection','Findings with source context','Explicit coverage and limitations'].map(t=><p key={t}><Check size={19}/>{t}</p>)}<p>Static findings are a review aid, not proof that software is secure.</p></div></section>
    <section className="vs-section vs-faq"><p className="vs-eyebrow">Common questions</p><h2>Before you get started.</h2>
      <details><summary>Does Foxy upload my source code?</summary><p>Foxy's local MCP scanner operates on authorized local workspaces. Check the product documentation for supported hosts, scope and limitations.</p></details>
      <details><summary>Does a clean scan guarantee security?</summary><p>No. Supported static checks can miss vulnerabilities. Partial scans and changed code require further review and appropriate behavior tests.</p></details>
      <details><summary>What is SUE?</summary><p>SUE examines public launch-readiness signals on a deployed web product. It is not a compliance certification.</p></details>
    </section>
    <section className="vs-section vs-final"><p className="vs-eyebrow">Start building</p><h2>Make security part of the edit.</h2><div className="vs-actions"><a className="vs-press" href="/foxy">Explore Foxy <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="/pricing">View pricing</a></div></section>
  </div>;
}
