import { useState } from 'react';
import { ArrowRight, GitPullRequest, ShieldCheck, Terminal, Search, Globe, CircleAlert } from 'lucide-react';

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

// Original editorial illustrations, not screenshots or customer data.
function ProductArt({kind}: {kind: typeof products[number]['kind']}) {
  const svgProps = {viewBox:'0 0 280 210', 'aria-hidden':true as const, focusable:false as const, className:'vs-poster-svg'};
  if (kind === 'foxy') return <svg {...svgProps}>
    <rect width="280" height="210" fill="#B7A6EE"/><circle cx="142" cy="107" r="96" fill="#D8CBFF"/><circle cx="142" cy="107" r="77" fill="none" stroke="#9680D8" strokeWidth="1.5"/>
    <path d="M35 151L55 63L220 51L244 139L221 161L60 174Z" fill="#7761B3" opacity=".35"/>
    <g transform="rotate(-8 140 104)"><rect x="46" y="45" width="188" height="123" rx="12" fill="#272432"/><rect x="54" y="54" width="172" height="105" rx="7" fill="#353244"/><path d="M54 77H226" stroke="#575368"/><circle cx="64" cy="65" r="3" fill="#FF8069"/><circle cx="75" cy="65" r="3" fill="#F4CD6C"/><circle cx="86" cy="65" r="3" fill="#9FCB9D"/><path d="M69 92l8 7-8 7m14 0h26" stroke="#F4D278" strokeWidth="2.7" fill="none" strokeLinecap="round"/><path d="M69 120h67m-67 10h47m-47 10h77" stroke="#A7A0BC" strokeWidth="4" strokeLinecap="round"/></g>
    <g transform="translate(146 91)"><path d="M3 10L29 24 49 17 70 24 95 10 89 58 49 94 9 58Z" fill="#FA8A58" stroke="#2C2731" strokeWidth="2.5" strokeLinejoin="round"/><path d="M3 10L29 24 22 51 9 58Z M95 10L70 24 77 51 89 58Z" fill="#FAD3AA"/><path d="M22 51L49 67 77 51 68 77 49 94 30 77Z" fill="#FFF1D9"/><path d="M49 67l-8 7h16Z" fill="#302837"/><path d="M29 46l9 5m22 0 9-5" stroke="#302837" strokeWidth="4" strokeLinecap="round"/></g>
    <path d="M27 36v16m-8-8h16M250 28v18m-9-9h18" stroke="#fff" strokeWidth="2.2" strokeLinecap="round"/>
  </svg>;
  if (kind === 'review') return <svg {...svgProps}>
    <rect width="280" height="210" fill="#E98572"/><circle cx="147" cy="103" r="91" fill="#F5AD99"/><path d="M0 171C65 133 196 224 280 142V210H0Z" fill="#D76A58"/>
    <g transform="rotate(-9 115 104)"><rect x="45" y="30" width="154" height="146" rx="10" fill="#FFF7EE" stroke="#663D33" strokeWidth="1.8"/><path d="M45 54h154" stroke="#DCC9BD"/><circle cx="57" cy="42" r="3" fill="#DF7C6A"/><circle cx="67" cy="42" r="3" fill="#E9BB64"/><path d="M64 72h99m-99 11h73" stroke="#C7BCB1" strokeWidth="4" strokeLinecap="round"/><rect x="58" y="96" width="127" height="23" rx="3" fill="#F6D3CE"/><path d="M67 107h7m7 0h64" stroke="#B95B51" strokeWidth="3" strokeLinecap="round"/><rect x="58" y="126" width="127" height="23" rx="3" fill="#D7E9D2"/><path d="M67 137h8m-4-4v8m10-4h84" stroke="#57866A" strokeWidth="3" strokeLinecap="round"/></g>
    <g transform="translate(173 77)"><rect width="77" height="100" rx="13" fill="#382C2B" stroke="#FFF5EA" strokeWidth="2"/><path d="M22 26v48M22 54C50 54 54 40 54 28" fill="none" stroke="#F5C86B" strokeWidth="4" strokeLinecap="round"/><circle cx="22" cy="23" r="8" fill="#F5C86B"/><circle cx="22" cy="77" r="8" fill="#F5C86B"/><circle cx="54" cy="23" r="8" fill="#F5C86B"/></g><path d="M24 34v16m-8-8h16M247 40v14m-7-7h14" stroke="#FFF7EE" strokeWidth="2" strokeLinecap="round"/>
  </svg>;
  if (kind === 'scanner') return <svg {...svgProps}>
    <rect width="280" height="210" fill="#F1CB65"/><circle cx="141" cy="105" r="92" fill="#F8E29F"/><path d="M0 184L280 109V210H0Z" fill="#E5B34B"/>
    <g transform="rotate(-8 115 105)"><rect x="45" y="36" width="155" height="139" rx="10" fill="#FFF9EC" stroke="#6C562C" strokeWidth="2"/><path d="M45 62h155" stroke="#D6C79C"/><path d="M60 48h46" stroke="#8A7447" strokeWidth="5" strokeLinecap="round"/>{[0,1,2].map((i)=><g key={i}><circle cx="67" cy={82+30*i} r="6" fill={['#D66C5E','#E1AB43','#849A68'][i]}/><path d={'M82 '+(79+30*i)+'h67m-67 9h48'} stroke="#B5AC93" strokeWidth="4" strokeLinecap="round"/></g>)}</g>
    <circle cx="186" cy="101" r="48" fill="#FFF6D6" fillOpacity=".85" stroke="#34322A" strokeWidth="9"/><circle cx="186" cy="101" r="39" fill="none" stroke="#D6B755" strokeWidth="1.5"/><path d="M220 135L251 168" stroke="#34322A" strokeWidth="17" strokeLinecap="round"/><path d="M167 102l12 12 25-28" fill="none" stroke="#7A8050" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/><path d="M25 32v16m-8-8h16M249 31v16m-8-8h16" stroke="#FFF8DF" strokeWidth="2" strokeLinecap="round"/>
  </svg>;
  return <svg {...svgProps}>
    <rect width="280" height="210" fill="#94BBE3"/><circle cx="141" cy="105" r="94" fill="#C3DEF4"/><path d="M0 169C79 206 160 141 280 168V210H0Z" fill="#78A7D3"/>
    <g transform="rotate(-7 113 108)"><rect x="30" y="39" width="177" height="133" rx="10" fill="#F6FBFF" stroke="#3E5D75" strokeWidth="2"/><path d="M30 64h177" stroke="#B9CBD9"/><circle cx="42" cy="51" r="3" fill="#DC8478"/><circle cx="52" cy="51" r="3" fill="#D8AF5E"/><rect x="45" y="78" width="64" height="61" rx="5" fill="#D8E9F6"/><path d="M58 124l15-17 12 7 12-18" fill="none" stroke="#6896BD" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M122 83h68m-68 13h48m-48 15h60m-60 13h43M45 153h142" stroke="#B0C4D5" strokeWidth="4" strokeLinecap="round"/></g>
    <g transform="translate(157 85)"><path d="M46 0L88 17V49C88 72 66 92 46 102C26 92 4 72 4 49V17Z" fill="#315F88" stroke="#F1F7FC" strokeWidth="3"/><path d="M46 10L78 23V49C78 65 63 83 46 92C29 83 14 65 14 49V23Z" fill="#4279A5"/><path d="M28 47l13 13 25-29" fill="none" stroke="#F6FBFF" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"/></g><path d="M24 24v16m-8-8h16M251 32v16m-8-8h16" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
  </svg>;
}

export function ProductLinks() {
  return <div className="vs-product-grid">{products.map(({name,description,href,Icon,kind,label})=><a className="vs-product-link" href={href} key={href}><div className={'vs-product-icon vs-icon-'+kind}><Icon size={26} aria-hidden="true"/></div><div className="vs-product-copy"><span className="vs-product-label">{label}</span><h3>{name}</h3><p>{description}</p><span className="vs-product-arrow" aria-hidden="true"><ArrowRight size={18}/></span></div></a>)}</div>;
}

export function EditorialLanding() {
  const [step,setStep] = useState(0);
  const current = steps[step]!;
  return <div className="vs-editorial vs-warm-landing">
    <section className="vs-warm-hero" aria-labelledby="vs-hero-title">
      <div className="vs-warm-copy">
        <p className="vs-hero-kicker">SECURITY FOR THE AI BUILDERS</p>
        <h1 id="vs-hero-title">Build with AI.<br/><span>Ship safer.</span></h1>
        <p>From the first line of code to launch day. Inspect repositories, review changes and verify fixes — all in one place.</p>
        <div className="vs-actions"><a className="vs-press" href="/auth?mode=signup">Get started free <ArrowRight size={18}/></a><a className="vs-press vs-secondary" href="#how-it-works">See how it works <ArrowRight size={16}/></a></div>
        <div className="vs-warm-proof"><ShieldCheck size={17} aria-hidden="true"/><span>Start free · No credit card required</span></div>
      </div>
      <div className="vs-warm-mosaic">
        {[products.slice(0,2),products.slice(2)].map((column,i)=><div className="vs-poster-column" key={i}>{column.map(({name,kind,href,label})=><a key={kind} href={href} className={'vs-mosaic-card vs-mosaic-'+kind}><div className="vs-poster-image"><ProductArt kind={kind}/></div><div className="vs-poster-caption"><span><strong>{name}</strong><small>{label}</small></span><ArrowRight size={18} aria-hidden="true"/></div></a>)}</div>)}
        <p className="vs-mosaic-caption">Original product illustrations</p>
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
