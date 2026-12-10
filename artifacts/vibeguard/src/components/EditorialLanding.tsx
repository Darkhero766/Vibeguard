import { useState } from 'react';
import { ArrowRight, GitPullRequest, ShieldCheck, Terminal, Search, Globe, Check, FileCode, CircleAlert } from 'lucide-react';

const products = [
  { name: 'Foxy MCP', description: 'Inspect edits inside your coding agent.', href: '/foxy', Icon: Terminal, kind: 'foxy', label: 'Local verification' },
  { name: 'PR Review', description: 'Review changed code before you merge.', href: '/github-protection', Icon: GitPullRequest, kind: 'review', label: 'Pull requests' },
  { name: 'Repository Scanner', description: 'Explore security findings across your repo.', href: '/github-security-scanner', Icon: Search, kind: 'scanner', label: 'Repository security' },
  { name: 'SUE', description: 'Check public launch-readiness signals.', href: '/audit', Icon: Globe, kind: 'audit', label: 'Website readiness' },
] as const;

const steps = [
  { title: 'Find the issue', text: 'A query reads notes without an owner restriction. Review the authorization boundary.', code: 'SELECT * FROM notes;', result: 'Review required' },
  { title: 'Recheck the edit', text: 'Changing formatting does not address the access-control issue.', code: 'SELECT *\nFROM notes;', result: 'Finding remains' },
  { title: 'Verify the candidate', text: 'A scoped query is a candidate correction. Test that unauthorized users cannot read another user’s notes.', code: 'SELECT * FROM notes\nWHERE owner_id = $1;', result: 'Behavior tests required' },
];

function ProductArt({kind}: {kind: typeof products[number]['kind']}) {
  if (kind === 'foxy') return <div className="vs-art-terminal" aria-hidden="true"><div><i/><i/><i/><span>Foxy / local</span></div><p><span>›</span> scan changed files</p><p><span>✓</span> scope authorized</p><p><span>!</span> review required</p></div>;
  if (kind === 'review') return <div className="vs-art-diff" aria-hidden="true"><div><GitPullRequest size={14}/> notes.ts <span>PR</span></div><p>− readNote(id)</p><p>+ readOwnedNote(id, user)</p><small><CircleAlert size={12}/> Verify access control</small></div>;
  if (kind === 'scanner') return <div className="vs-art-scan" aria-hidden="true"><div><FileCode size={15}/> Findings</div>{['Access control','Secrets','Input validation'].map((label,i)=><p key={label}><i className={'vs-art-status-'+i}/>{label}<span>Review</span></p>)}</div>;
  return <div className="vs-art-audit-panel" aria-hidden="true"><div><Globe size={15}/> Launch checks</div>{['Privacy','Security','Accessibility'].map((label,i)=><p key={label}><span>{i===0?<Check size={12}/>:<CircleAlert size={12}/>}</span>{label}<small>{i===0?'Found':'Review'}</small></p>)}</div>;
}

export function ProductLinks() {
  return <div className="vs-product-grid">{products.map(({name,description,href,Icon,kind,label})=><a className="vs-product-link" href={href} key={href}><div className={'vs-product-art vs-art-'+kind}><ProductArt kind={kind}/></div><div className="vs-product-copy"><span className="vs-product-label"><Icon size={14} aria-hidden="true"/>{label}</span><h3>{name}</h3><p>{description}</p><span className="vs-product-arrow" aria-hidden="true"><ArrowRight size={18}/></span></div></a>)}</div>;
}

export function EditorialLanding() {
  const [step,setStep] = useState(0);
  const current = steps[step]!;
  return <div className="vs-editorial vs-warm-landing">
    <section className="vs-warm-hero" aria-labelledby="vs-hero-title">
      <div className="vs-warm-copy">
        <a href="/foxy" className="vs-warm-pill"><Terminal size={15} aria-hidden="true"/> Meet Foxy MCP <ArrowRight size={14} aria-hidden="true"/></a>
        <h1 id="vs-hero-title">Build with AI.<br/><span>Ship with confidence.</span></h1>
        <p>Security for the way you build today. Review your code, inspect changes, and check your website before you go live.</p>
        <div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started free <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="#how-it-works">See how it works <ArrowRight size={16}/></a></div>
        <div className="vs-warm-proof"><ShieldCheck size={17} aria-hidden="true"/><span>Evidence-first security. No security guarantees.</span></div>
      </div>
      <div className="vs-warm-mosaic">
        {products.map(({name,kind,href,Icon})=><a key={kind} href={href} className={'vs-mosaic-card vs-mosaic-'+kind}><div className={'vs-product-art vs-art-'+kind}><ProductArt kind={kind}/></div><div><Icon size={16} aria-hidden="true"/><strong>{name}</strong><ArrowRight size={15} aria-hidden="true"/></div></a>)}
        <p className="vs-mosaic-caption">Illustrative product previews · not live findings</p>
      </div>
    </section>

    <section className="vs-section vs-warm-products" id="products">
      <div className="vs-section-heading"><div><p className="vs-eyebrow">The platform</p><h2>Four tools. One place.</h2></div><p className="vs-intro">Start where you are, from your first line of code to the final release.</p></div>
      <ProductLinks/>
      <p className="vs-demo-disclaimer">Product illustrations use fictional examples, not benchmark or customer data.</p>
    </section>

    <section className="vs-section vs-warm-workflow" id="how-it-works">
      <div className="vs-section-heading"><div><p className="vs-eyebrow">How it works</p><h2>Find it. Fix it. Recheck it.</h2></div><p className="vs-intro">A change is not proof of remediation. Follow the evidence through each step.</p></div>
      <div className="vs-warm-interaction"><div className="vs-warm-steps" role="group" aria-label="Illustrative verification stages">{steps.map((s,i)=><button key={s.title} type="button" aria-pressed={step===i} onClick={()=>setStep(i)}><span>0{i+1}</span><strong>{s.title}</strong><ArrowRight size={17} aria-hidden="true"/></button>)}</div>
        <div className="vs-warm-example"><div className="vs-example-header"><span><Terminal size={17}/> Example / notes.sql</span><small>Illustrative</small></div><pre><code>{current.code}</code></pre><div className="vs-example-result" aria-live="polite"><span><CircleAlert size={17}/>{current.result}</span><p>{current.text}</p></div></div>
      </div>
    </section>

    <section className="vs-section vs-warm-foxy"><div><p className="vs-eyebrow">For your coding agent</p><h2>Meet Foxy.</h2><p className="vs-intro">A local, workspace-bound MCP reviewer. Inspect changes and ask for verification without giving Foxy a shell or deployment tool.</p><div className="vs-actions"><a className="vs-press" href="/foxy#install">Explore Foxy <ArrowRight size={18}/></a></div></div><div className="vs-terminal-example"><div><Terminal size={17}/> Install / Bash</div><pre><code>curl -fsSL https://vibesane.app/install.sh | bash</code></pre><p>Check supported runtimes and hosts before installing.</p></div></section>

    <section className="vs-section vs-faq"><p className="vs-eyebrow">Questions</p><h2>Good to know.</h2><details><summary>Does Foxy upload my source code?</summary><p>Foxy's local scanner operates on authorized local workspaces. See the product documentation for supported hosts and scope.</p></details><details><summary>Does a clean scan guarantee security?</summary><p>No. Static checks can miss vulnerabilities. Review coverage and run appropriate behavior tests.</p></details><details><summary>What is SUE?</summary><p>SUE examines public launch-readiness signals. It is not a compliance certification.</p></details></section>
    <section className="vs-section vs-final vs-warm-final"><h2>Ready to ship?</h2><p>Make security part of the way you build.</p><div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started free <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="/pricing">View pricing</a></div></section>
  </div>;
}
