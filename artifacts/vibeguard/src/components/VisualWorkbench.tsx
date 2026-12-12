import { useId, useState } from 'react';

type Counts = { critical: number; high: number; medium: number };
const series = [
  { key: 'critical', label: 'Critical', front: '#c85d52', top: '#ef9c85', side: '#904037' },
  { key: 'high', label: 'High', front: '#d39a32', top: '#f4c842', side: '#a16e22' },
  { key: 'medium', label: 'Medium', front: '#81936b', top: '#b5c798', side: '#596747' },
] as const;

export function EvidenceChart({ counts, title = 'Findings by severity', illustrative = false, scaleFloor = 0 }: {counts: Counts; title?: string; illustrative?: boolean; scaleFloor?: number}) {
  const safe = series.map(s => ({...s, value: Number.isFinite(counts[s.key]) ? Math.max(0,counts[s.key]) : 0}));
  const tick = Math.max(1, Math.ceil(Math.max(scaleFloor,...safe.map(s=>s.value))/4));
  const max = tick*4;
  return <figure className="vs-evidence-chart">
    <figcaption><span>{title}</span><small>{illustrative ? 'ILLUSTRATIVE DATA' : 'REPORTED COUNTS'}</small></figcaption>
    <svg viewBox="0 0 520 258" role="img" aria-label={safe.map(s=>s.label+': '+s.value).join(', ')}>
      <g fill="none" stroke="currentColor" strokeOpacity=".12" strokeWidth="1">
        {[0,1,2,3,4].map(n=><path key={n} d={'M64 '+(184-n*32.5)+'L442 '+(184-n*32.5)+'L468 '+(169-n*32.5)}/>)}
        <path d="M64 184L442 184L468 169L90 169Z"/>
        <path d="M64 48V184M442 48V184"/>
      </g>
      {[0,1,2,3,4].map(n=><text key={n} x="52" y={188-n*32.5} textAnchor="end" className="vs-chart-label">{n*tick}</text>)}
      {safe.map((s,i)=>{const x=115+i*122;const y=184;const h=s.value/max*130;return <g key={s.key}>
        <g transform={'translate('+x+' '+(y-h)+')'} className="vs-chart-position">
          <g className="vs-chart-prism">
            {h>0 && <><path d={'M0 0H52V'+h+'H0Z'} fill={s.front}/><path d={'M52 0L70 -11V'+(h-11)+'L52 '+h+'Z'} fill={s.side}/></>}
            <path d="M0 0L18 -11H70L52 0Z" fill={s.top}/>
          </g>
          <text x="26" y="-22" textAnchor="middle" className="vs-chart-value">{s.value}</text>
        </g>
        <text x={x+26} y="215" textAnchor="middle" className="vs-chart-label">{s.label}</text>
      </g>})}
    </svg>
    <div className="vs-chart-legend">{safe.map(s=><span key={s.key}><i style={{background:s.front}}/>{s.label}<b>{s.value}</b></span>)}</div>
  </figure>;
}

const examples = [
  { name:'Initial scan', counts:{critical:1,high:3,medium:5}, detail:'Review the reported findings.' },
  { name:'Cosmetic edit', counts:{critical:1,high:3,medium:5}, detail:'Formatting alone does not establish a fix.' },
  { name:'Candidate fix', counts:{critical:1,high:1,medium:3}, detail:'Fewer example findings. Runtime verification still matters.' },
];
export function EvidenceDemo() {
  const [index,setIndex] = useState(0);
  const example=examples[index]!;
  return <div className="vs-evidence-demo">
    <div className="vs-example-tabs" role="group" aria-label="Example review stages">{examples.map((e,i)=><button type="button" key={e.name} aria-pressed={index===i} onClick={()=>setIndex(i)}>{e.name}</button>)}</div>
    <EvidenceChart counts={example.counts} title="Example finding distribution" illustrative scaleFloor={8}/>
    <p className="vs-example-detail" aria-live="polite">{example.detail} These are fictional counts, not a benchmark.</p>
  </div>;
}

const inputs = [
  {x:115,y:121,tag:'01',name:'Foxy MCP',mark:'>_',color:'#ef937e'},
  {x:115,y:231,tag:'02',name:'PR Review',mark:'PR',color:'#f4c842'},
  {x:115,y:341,tag:'03',name:'Scanner',mark:'{}',color:'#8d9e78'},
];
const paths = [
  'M180 121 H243 Q270 121 270 148 V191 Q270 216 295 216 H350',
  'M180 231 H350',
  'M180 341 H243 Q270 341 270 314 V271 Q270 246 295 246 H350',
  'M550 231 H630 Q654 231 654 206 V160 Q654 138 678 138 H742',
  'M550 231 H630 Q654 231 654 256 V302 Q654 324 678 324 H742',
];
export function WorkflowScene() {
  const uid=useId().replace(/[^a-zA-Z0-9_-]/g,'');
  const [paused,setPaused]=useState(false);
  return <figure className={'vs-flow vs-immersive-flow'+(paused?' is-paused':'')}>
    <div className="vs-flow-top"><span>VIBESANE / SECURITY WORKFLOW</span><button type="button" onClick={()=>setPaused(p=>!p)} aria-pressed={paused}>{paused?'Resume motion':'Pause motion'}</button></div>
    <svg viewBox="0 0 900 465" role="img" aria-label="Conceptual security workflow. Foxy, PR Review, and repository scanning provide findings and recheck evidence.">
      <defs>
        <pattern id={uid+'dots'} width="21" height="21" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="currentColor" opacity=".10"/></pattern>
        <radialGradient id={uid+'halo'}><stop stopColor="#e3a83a" stopOpacity=".18"/><stop offset="1" stopColor="#e3a83a" stopOpacity="0"/></radialGradient>
        <linearGradient id={uid+'plate'} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#ffe47c"/><stop offset="1" stopColor="#eab035"/></linearGradient>
      </defs>
      <rect width="900" height="465" fill={'url(#'+uid+'dots)'}/>
      <ellipse cx="450" cy="232" rx="270" ry="203" fill={'url(#'+uid+'halo)'}/>
      <g stroke="currentColor" strokeOpacity=".12" fill="none">
        {[0,1,2].map(i=><ellipse key={i} cx="450" cy="264" rx={125+i*47} ry={42+i*16}/>)}
        <path d="M316 356L450 431L584 356M316 87L450 12L584 87"/>
      </g>
      <g fill="none" stroke="currentColor" strokeOpacity=".23" strokeWidth="2">{paths.map((d,i)=><path key={i} d={d}/>)}</g>
      <g className="vs-flow-traces vs-flow-streams" fill="none" strokeWidth="3" strokeLinecap="round" strokeDasharray="9 57">{paths.map((d,i)=><path key={i} d={d} stroke={i===1||i===4?'#d6a733':'#d77a65'}/>)}</g>
      {inputs.map(n=><g key={n.name} className="vs-source-node"><path d={'M'+(n.x-65)+' '+(n.y-25)+'h130v50h-130Z'} className="vs-node"/><path d={'M'+(n.x-65)+' '+(n.y-25)+'l9 -9h130l-9 9Z'} fill={n.color} opacity=".75"/><path d={'M'+(n.x+65)+' '+(n.y-25)+'l9 -9v50l-9 9Z'} fill={n.color} opacity=".48"/><text x={n.x-49} y={n.y+5} className="vs-node-symbol">{n.mark}</text><text x={n.x-15} y={n.y+4} className="vs-node-name">{n.name}</text><text x={n.x-64} y={n.y-44} className="vs-node-label">{n.tag}</text></g>)}
      <g className="vs-orbit-scan" fill="none" stroke="#d5aa45" strokeOpacity=".55" strokeDasharray="5 12"><ellipse cx="450" cy="257" rx="134" ry="52"/><ellipse cx="450" cy="257" rx="180" ry="73"/></g>
      <g className="vs-engine-layer vs-engine-base"><path d="M350 253L450 198L550 253L450 308Z" fill="#555953"/><path d="M350 253V273L450 328V308Z" fill="#313631"/><path d="M450 308V328L550 273V253Z" fill="#202420"/><path d="M377 253L450 213L523 253L450 293Z" fill="none" stroke="#b8b9ac" strokeOpacity=".65"/></g>
      <g className="vs-engine-layer vs-engine-middle"><path d="M350 210L450 155L550 210L450 265Z" fill="#e88a75"/><path d="M350 210V226L450 281V265Z" fill="#a74e43"/><path d="M450 265V281L550 226V210Z" fill="#793c34"/><path d="M384 210L450 174L516 210L450 246Z" fill="none" stroke="#fce0d5" strokeWidth="2" strokeOpacity=".7"/></g>
      <g className="vs-engine-layer vs-engine-top"><path d="M350 166L450 111L550 166L450 221Z" fill={'url(#'+uid+'plate)'}/><path d="M350 166V182L450 237V221Z" fill="#bd8d24"/><path d="M450 221V237L550 182V166Z" fill="#8e6922"/><path d="M407 166L450 143L493 166L450 189Z" fill="none" stroke="#2a271f" strokeWidth="2"/><path d="M433 166L450 157L467 166L450 175Z" fill="#26231c"/></g>
      <text x="450" y="371" textAnchor="middle" className="vs-node-name">Review evidence</text>
      {[{y:138,title:'Findings',mark:'!'},{y:324,title:'Recheck',mark:'↻'}].map(n=><g key={n.title}><path d={'M742 '+(n.y-25)+'h108v50H742Z'} className="vs-node"/><path d={'M742 '+(n.y-25)+'l8 -8h108l-8 8Z'} fill="#d7ad53" opacity=".65"/><text x="757" y={n.y+5} className="vs-node-symbol">{n.mark}</text><text x="780" y={n.y+4} className="vs-node-name">{n.title}</text></g>)}
    </svg>
    <figcaption>Conceptual workflow · not live scan data</figcaption>
  </figure>;
}
