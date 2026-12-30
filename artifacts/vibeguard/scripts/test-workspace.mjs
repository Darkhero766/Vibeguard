// Exercise real route components with a prefilled, per-user React Query client.
// No Supabase credentials, GitHub requests or browser storage.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { csv, pdf } from '../src/workspace/exports.ts';

const fromWeb = createRequire(import.meta.url);
const { build } = createRequire(new URL('../../api-server/package.json', import.meta.url))('esbuild');
const bundle = await build({
  stdin: {
    contents: `
 import React from 'react';
 import {renderToStaticMarkup} from 'react-dom/server';
 import {Router} from 'wouter';
 import {Body} from './src/workspace/Workspace';
 import Settings from './src/pages/SettingsPage';
 import Pricing from './src/pages/PricingPage';
 import Audit from './src/pages/AuditPage';
 import Contact from './src/pages/ContactPage';
 import Privacy from './src/pages/PrivacyPage';
 import Terms from './src/pages/TermsPage';
 import Security from './src/pages/SecurityDisclosurePage';
 import Accessibility from './src/pages/AccessibilityPage';
 import Missing from './src/pages/not-found';
 export function renderProduct(path){
  const Product={'/settings':Settings,'/pricing':Pricing,'/audit':Audit,'/contact':Contact,
   '/privacy':Privacy,'/terms':Terms,'/security-disclosure':Security,'/accessibility':Accessibility}[path]??Missing;
  return renderToStaticMarkup(<Router ssrPath={path}><Product/></Router>);
 }
 import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
 import {summary,items,activity,metrics,pulls} from './src/workspace/data';
 export function render(path,project,values){
  const client=new QueryClient();
  for(const [view,value] of Object.entries(values)){
   const schema={summary,items,activity,metrics,pulls}[view.split('?')[0]];
   client.setQueryData(['workspace',project.repo,view,0],schema.parse(value));
  }
  const state={project,projects:[project],choices:[project.repo],loading:false,readingProjects:false};
  return renderToStaticMarkup(<Router ssrPath={path}><QueryClientProvider client={client}>
   <Body state={state} token="fixture" uid="test" path={path} repo={project.repo}/>
  </QueryClientProvider></Router>);
 }
 `,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  jsx: 'automatic',
  loader: { '.css': 'empty' },
  platform: 'node',
  bundle: true,
  write: false,
  format: 'cjs',
  define: { 'import.meta.env': '{"VITE_FOXY_ACCOUNT_ENABLED":"true","VITE_SUPABASE_URL":"https://fixture.supabase.co","VITE_SUPABASE_ANON_KEY":"fixture"}' },
  alias: { '@': resolve('src') },
  plugins: [
    {
      name: 'fixture-auth',
      setup(b) {
        b.onResolve({ filter: /contexts\/AuthContext$/ }, () => ({
          namespace: 'fixture',
          path: 'auth',
        }));
        b.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents:
            'export const useAuth=()=>({user:{user_metadata:{full_name:"Test User"}},usage:{owner:"test",plan:"free",scans_used:0,scans_limit:1}})',
        }));
      },
    },
  ],
});
const mod = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(mod, mod.exports, fromWeb);
const id = 'aaaa0000-0000-4000-8000-000000000001',
  sha = '1'.repeat(40),
  now = new Date().toISOString();
const project = {
  repo: 'Demo/Shop',
  lastSha: sha,
  lastScore: 90,
  criticalCount: 0,
  highCount: 1,
  mediumCount: 0,
  lastEvent: 'pull_request',
  status: 'protected',
};
const run = {
  id,
  sha,
  kind: 'pull_request',
  pr: 124,
  outcome: 'failure',
  total: 1,
  recorded: 1,
  created: now,
};
const config = {
  version: 0,
  policy: { memory: 'default', block: [], exceptions: [] },
  cadence: 'off',
  due: null,
};
const finding = {
  n: 0,
  path: '<img src=x onerror=alert(1)>',
  line: 42,
  version: 0,
  severity: 'High',
  state: 'open',
  updated: now,
  rule: 'unauthenticated_write',
};
const data = {
  summary: {
    repo: project.repo,
    config,
    runs: [run],
    more: false,
    catalog: [{ name: 'Unauthenticated write', id: finding.rule }],
  },
  ['items?run=' + id]: { run: id, items: [finding] },
  activity: { activity: [{ ...finding, action: 'recheck', run: id, created: now, sha, pr: 124 }] },
  'metrics?days=30': {
    daily: [{ day: now.slice(0, 10), checks: 1, resolved: 0, observations: 1, incomplete: 0 }],
    states: [{ state: 'open', severity: 'High', amount: 1 }],
    median: null,
    reports: [],
  },
  'pulls?tab=open&page=1': {
    pulls: [{ number: 124, title: 'Checkout <script>', branch: 'changes', sha, state: 'open', run }],
    more: false,
  },
};
const render = (slug, values = data) =>
  mod.exports.render('/workspace' + (slug ? '/' + slug : ''), project, values);
for (const [slug, expected] of Object.entries({
  '': 'Recent checks',
  repositories: 'Demo/Shop',
  inbox: 'Suggested fix',
  pulls: 'Checkout &lt;script&gt;',
  foxy: 'Recheck requested',
  analytics: 'Findings over time',
  rules: 'Repository rules',
  reports: 'Download PDF',
})) {
  test('Render ' + (slug || 'overview'), () => {
    const html = render(slug);
    assert.ok(html.includes(expected), html.slice(-1000));
    assert.match(html,/aria-label="Dashboard footer"/);
    assert.match(html, /class="ws-grid folded"/);
    const menus = html.match(/<button[^>]*aria-controls="ws-navigation"[^>]*>.*?<\/button>/g) ?? [];
    assert.equal(menus.length, 1);
    assert.match(menus[0], /aria-expanded="false"/);
    assert.match(menus[0], />Menu<\/button>/);
    if (slug) assert.match(html,/Back to overview/);
    assert.ok(!html.includes('<img src=x'));
    assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  });
}
test('mismatched owner scope and truncated result list cannot appear clean', () => {
  assert.match(
    render('inbox', { ...data, summary: { ...data.summary, repo: 'Other/Project' } }),
    /Cannot confirm the selected repository/,
  );
  assert.match(
    render('inbox', { ...data, ['items?run=' + id]: { run: id, items: [] } }),
    /Cannot confirm the finding list/,
  );
  assert.match(
    render('inbox', { ...data, summary: { ...data.summary, runs: [{ ...run, total: 25 }] } }),
    /Partial list/,
  );
});
test('PDF offsets and spreadsheet escaping', () => {
  const r = { period: '2026-12', checks: 2, observations: 4, incomplete: 1 };
  assert.ok(csv('-demo/a', r).includes("'-demo/a"));
  const doc = pdf('org/a(b)', r);
  const offset = Number(doc.split('startxref\n')[1].split('\n')[0]);
  assert.equal(doc.slice(offset, offset + 4), 'xref');
  doc
    .slice(offset)
    .split('\n')
    .slice(3, 8)
    .forEach((line, i) => assert.ok(doc.slice(Number(line.slice(0, 10))).startsWith(i + 1 + ' 0 obj')));
});

test('overview links the other seven views and separates score scope from archive activity', () => {
  const html = render('', {...data,'metrics?days=7':data['metrics?days=30']}).split('<main')[1].split('</main>')[0];
  for (const route of ['inbox','repositories','analytics','rules','pulls','reports','foxy']) {
    assert.ok(html.includes('href="/workspace/'+route+'"'),route);
  }
  assert.match(html,/1 archived check/);
  assert.match(html,/1 PR check/);
  assert.match(html,/Findings by severity/);
  assert.match(html,/Changed files only/);
  assert.match(html,/Review check/);
  assert.equal((html.match(/<time dateTime=/gi)??[]).length,8);
});
test('older scores with no archive, mismatched revisions and incomplete checks never open the wrong report', () => {
  for (const runs of [[],[{...run,sha:'0'.repeat(40)}],[{...run,outcome:'incomplete'}],[{...run,recorded:0}]]) {
    const html=render('',{summary:{...data.summary,runs}});
    assert.doesNotMatch(html,/Review check/);
    assert.match(html,/Run a new scan/);
    assert.match(html,/No matching archived report|latest check was incomplete/);
    assert.doesNotMatch(html,/No checks saved in the past seven days/);
  }
});
test('weekly totals use the current UTC window and label incomplete checks',()=>{
  const value={...data['metrics?days=30'],daily:[
    {day:'2000-01-01',checks:10,observations:1,incomplete:0,resolved:0},
    {day:now.slice(0,10),checks:4,observations:1,incomplete:2,resolved:0}]};
  assert.match(render('',{summary:data.summary,'metrics?days=7':value}),/4 archived checks · 2 incomplete or unconfirmed/);
});

test('one overview keeps setup, history, navigation, and the guide together', () => {
  const html=render('');
  for (const fragment of ['Connected tools','Recent checks','From first scan to fix',
    'aria-label="Launch readiness"','id="ws-navigation"','aria-label="Selected repository"','<h1']) {
    assert.equal(html.split(fragment).length,2,fragment);
  }
  assert.equal((html.match(/class="ws-header"/g)??[]).length,1);
});
test('home remains actionable without a matching workspace summary', () => {
  const html=render('',{summary:{...data.summary,repo:'Another/Project'}});
  assert.match(html,/Archived checks unavailable/);
  assert.match(html,/Retry history/);
  assert.match(html,/Connected tools/);
  assert.doesNotMatch(html,/Review check|Archived checks per day/);
});
for (const path of ['/settings','/pricing','/audit','/privacy','/terms','/contact',
  '/security-disclosure','/accessibility','/missing-page']) {
  test('signed-in site navigation and theme on '+path, () => {
    const page=mod.exports.renderProduct(path);
    assert.match(page,/class="ws-header"/);
    assert.match(page,/class="ws-brand" href="\/"/);
    assert.match(page,/aria-controls="product-menu"/);
    assert.match(page,/href="\/workspace\/inbox"/);
    assert.match(page,/aria-label="Dashboard footer"/);
    assert.equal(page.split('<h1').length,2);
    if(path==='/audit') {
      assert.match(page,/sue-topline/);
      assert.equal(page.split('<article').length,7);
    }
    if(path==='/settings') assert.equal(page.split('class="settings-section ').length,7);
  });
}

test('Home only highlights a matching, current check for the selected project', () => {
  const clean = { ...project, highCount: 0, lastScore: 100 };
  const success = { ...run, outcome: 'success', total: 0, recorded: 0 };
  const home = (runs, repo = project.repo) =>
    mod.exports.render('/workspace', clean, { summary: { ...data.summary, repo, runs } });
  assert.ok(home([success]).includes('vd-summary vd-clear'));
  assert.ok(home([success]).includes('No findings in the changed files.'));
  assert.ok(!home([success], 'Demo/Other').includes('vd-clear'));
  assert.ok(!home([]).includes('vd-clear'));
  assert.ok(!home([{ ...success, outcome: 'incomplete' }, success]).includes('vd-clear'));
  assert.ok(!home([{ ...success, sha: '2'.repeat(40) }]).includes('vd-clear'));
  const flagged = render('');
  assert.ok(!flagged.includes('vd-clear'));
  assert.ok(flagged.includes('1 high −10'));
});
