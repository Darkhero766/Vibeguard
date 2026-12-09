import { useState } from 'react';
import { WorkflowScene, EvidenceDemo } from './VisualWorkbench';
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

export function EditorialLanding() {
  const [step,setStep] = useState(0);
  const current = steps[step]!;
  return <div className="vs-editorial">
    <section className="vs-hero vs-hero-expanded">
      <div><p className="vs-eyebrow">Security for AI development</p><h1>Build with AI.<br/> Ship with <span>evidence.</span></h1><p className="vs-intro">Inspect code. Review changes. Verify before release.</p><div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started free <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="#how-it-works">See the workflow</a></div></div>
      <WorkflowScene/>
    </section>
    <section className="vs-section" id="how-it-works"><p className="vs-eyebrow">Interactive example</p><h2>Find it. Recheck it.</h2><div className="vs-demo"><div className="vs-demo-controls" role="group" aria-label="Illustrative verification steps">{steps.map((s,i)=><button type="button" key={s.title} aria-pressed={step===i} onClick={()=>setStep(i)}><span>0{i+1}</span>{s.title}</button>)}</div><div className="vs-demo-body"><div aria-live="polite"><p className="vs-eyebrow">Illustrative · not a live scan</p><h3>{current.title}</h3><p>{current.text}</p><p className="vs-result"><ShieldCheck size={18}/>{current.result}</p></div><pre><code>{current.code}</code></pre></div></div></section>
    <section className="vs-section"><p className="vs-eyebrow">The platform</p><h2>Three checkpoints. One workflow.</h2><ProductLinks/></section>
    <section className="vs-section vs-split vs-chart-story"><div><p className="vs-eyebrow">Repository scanner</p><h2>See the findings.<br/>Know the next step.</h2><p className="vs-intro">Compare reported severity, not just a score.</p><div className="vs-actions"><a className="vs-press vs-secondary" href="/github-security-scanner">Explore scanner <ArrowRight size={17}/></a></div></div><EvidenceDemo/></section>
    <section className="vs-section vs-split vs-review-story"><div className="vs-code-preview vs-review-diff"><div className="vs-code-header"><span>PR / api/notes.ts</span><span>Example diff</span></div><pre><code><span className="vs-code-risk">- const note = await db.notes.findById(id);</span>{'\n'}<span className="vs-code-add">+ const note = await db.notes.findByOwner(id, user.id);</span>{'\n'}<span className="vs-code-comment">  // Verify authorization with tests.</span></code></pre><div className="vs-code-finding"><strong>Recheck the change</strong><p>Candidate correction · human review required</p></div></div><div><p className="vs-eyebrow">Pull request review</p><h2>Review before you merge.</h2><p className="vs-intro">File context. Actionable findings. Clear limitations.</p><div className="vs-actions"><a className="vs-press vs-secondary" href="/github-protection">Explore PR Review <ArrowRight size={17}/></a></div></div></section>
    <section className="vs-section vs-split vs-spotlight"><div><p className="vs-eyebrow">Foxy MCP</p><h2>Meet your local reviewer.</h2><p className="vs-intro">Read-only. Workspace-bound. Evidence-first.</p><div className="vs-actions"><a className="vs-press" href="/foxy#install">Explore installation <ArrowRight size={17}/></a></div></div><div className="vs-terminal-example"><div><Terminal size={16}/> Installation · Bash</div><pre><code>curl -fsSL https://vibesane.app/install.sh | bash</code></pre><p>Check supported hosts and release availability.</p></div></section>
    <section className="vs-section vs-split vs-audit-story"><div><p className="vs-eyebrow">SUE / launch readiness</p><h2>Check the public surface.</h2><p className="vs-intro">Evidence-based launch signals, not a compliance certificate.</p><div className="vs-actions"><a className="vs-press vs-secondary" href="/audit">Explore SUE <ArrowRight size={17}/></a></div></div><div className="vs-surface-grid" aria-label="SUE audit categories">{['Privacy','Consent','Legal','Payments','AI','Trust'].map((label,i)=><div key={label}><span>{'0'+(i+1)}</span><strong>{label}</strong></div>)}</div></section>
    <section className="vs-section vs-faq"><h2>Good to know.</h2><details><summary>Does Foxy upload my source code?</summary><p>Foxy's local MCP scanner operates on authorized local workspaces. See the product documentation for supported hosts, scope and limitations.</p></details><details><summary>Does a clean scan guarantee security?</summary><p>No. Static checks can miss vulnerabilities. Review scan coverage and run appropriate behavior tests.</p></details><details><summary>What is SUE?</summary><p>SUE examines public launch-readiness signals. It is not a compliance certification.</p></details></section>
    <section className="vs-section vs-final"><h2>Make security part of the edit.</h2><div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="/pricing">View pricing</a></div></section>
  </div>;
}
