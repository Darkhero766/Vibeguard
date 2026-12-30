#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED = ['external-benchmark-report.json','external-benchmark-report.sha256',
'external-benchmark-adjudication.template.json','agentshield.mjs','benchmark-external-projects.v1.json',
'benchmark-agentshield-external.mjs','score-agentshield-external.mjs',
'benchmark-reviewer-trust.template.json','verify-foxy-external-benchmark.mjs'];
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export async function verifyEvidenceBundle(directory, expectedRevision = null) {
  const root = path.resolve(directory);
  const manifest = JSON.parse(await readFile(path.join(root,'benchmark-evidence-manifest.json'),'utf8'));
  if (manifest?.schemaVersion !== 1 || manifest.fileHashAlgorithm !== 'sha256' || !manifest.files || typeof manifest.files !== 'object') {
    throw new Error('Invalid evidence manifest schema.');
  }
  for (const name of REQUIRED) {
    if (!Object.hasOwn(manifest.files,name) || !/^[a-f0-9]{64}$/.test(manifest.files[name])) {
      throw new Error('Missing required evidence hash: '+name);
    }
  }
  for (const [name,digest] of Object.entries(manifest.files)) {
    if (name !== path.basename(name) || name.includes('/') || name.includes('\\') || name.includes('..') || !/^[a-f0-9]{64}$/.test(digest)) {
      throw new Error('Unsafe evidence filename or digest.');
    }
    if (sha(await readFile(path.join(root,name))) !== digest) throw new Error('Evidence hash mismatch: '+name);
  }
  const reportBytes=await readFile(path.join(root,'external-benchmark-report.json'));
  const reportSha=sha(reportBytes), report=JSON.parse(reportBytes.toString('utf8'));
  const sidecar=(await readFile(path.join(root,'external-benchmark-report.sha256'),'utf8')).trim();
  if(sidecar!==reportSha+'  external-benchmark-report.json') throw new Error('Report sidecar mismatch.');
  const scannerSha=sha(await readFile(path.join(root,'agentshield.mjs')));
  const datasetSha=sha(await readFile(path.join(root,'benchmark-external-projects.v1.json')));
  if(report.scannerBinarySha256!==scannerSha||manifest.scannerBinarySha256!==scannerSha) throw new Error('Scanner binary pin mismatch.');
  if(report.datasetManifestSha256!==datasetSha||manifest.datasetManifestSha256!==datasetSha) throw new Error('Dataset manifest pin mismatch.');
  if(manifest.reportSha256!==reportSha||manifest.scannerRevision!==report.scannerRevision||manifest.datasetId!==report.datasetId||!/^[a-f0-9]{40}$/.test(report.scannerRevision||'')) {
    throw new Error('Evidence manifest/report pins mismatch.');
  }
  if(expectedRevision&&report.scannerRevision!==expectedRevision) throw new Error('Unexpected scanner revision.');
  const adjudication=JSON.parse(await readFile(path.join(root,'external-benchmark-adjudication.template.json'),'utf8'));
  if(adjudication.reportSha256!==reportSha||adjudication.scannerRevision!==report.scannerRevision||adjudication.scannerBinarySha256!==scannerSha||adjudication.datasetManifestSha256!==datasetSha||adjudication.status!=='template_only_unreviewed') {
    throw new Error('Adjudication template binding/status invalid.');
  }
  const trust=JSON.parse(await readFile(path.join(root,'benchmark-reviewer-trust.template.json'),'utf8'));
  if(trust.schemaVersion!==1||!Array.isArray(trust.reviewers)||trust.reviewers.length!==0) throw new Error('Expected empty maintainer-controlled reviewer trust template.');
  return {verified:true,scannerRevision:report.scannerRevision,scannerBinarySha256:scannerSha,datasetManifestSha256:datasetSha,reportSha256:reportSha,verifiedFileCount:Object.keys(manifest.files).length,candidateAlertCount:Array.isArray(report.alerts)?report.alerts.length:0,accuracyMetrics:report.summary?.accuracyMetrics??null,adjudicationStatus:adjudication.status};
}
async function main(){const [directory,expectedRevision]=process.argv.slice(2);if(!directory)throw new Error('Usage: node verify-foxy-external-benchmark.mjs <artifact-dir> [expected-commit-sha]');console.log(JSON.stringify(await verifyEvidenceBundle(directory,expectedRevision||null),null,2));}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error('Foxy evidence verification failed closed: '+String(error?.message||error));process.exitCode=1;});
