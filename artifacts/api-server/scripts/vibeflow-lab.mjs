// Isolated qualification. Never use the application's connection settings.
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { chmodSync, mkdirSync } from "node:fs";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { randomUUID, createHash, createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { build } from "esbuild";
import express from "express";
import { once } from "node:events";
const require = createRequire(import.meta.url);
const { Pool } = createRequire(resolve("../../lib/db/package.json"))("pg");
const dir = mkdtempSync(join(tmpdir(), "vf-"));
const bin = process.env.VF_PGBIN;
if (!bin) throw Error("Set VF_PGBIN to a trusted PostgreSQL bin directory");
const pg = (name, ...args) =>
  execFileSync(join(bin, name), args, {
    env: {
      PATH: "/usr/bin:/bin",
      LANG: "C",
      LD_LIBRARY_PATH: join(bin, "../lib"),
    },
  });
const password = randomUUID(),
  port = 30000 + Math.floor(Math.random() * 20000);
writeFileSync(dir + "/pw", password + "\n", { mode: 0o600 });
const pool = new Pool({
  host: "127.0.0.1",
  port,
  password,
  database: "postgres",
  user: "postgres",
  max: 20,
  ssl: false,
});
const query = (...a) => pool.query(...a);
const hash = (x) => createHash("sha256").update(x).digest("hex");
const owner = randomUUID(),
  other = randomUUID();
let server,
  started = false;
const stats = {};
try {
  pg(
    "initdb",
    "-D",
    dir + "/db",
    "-U",
    "postgres",
    "-A",
    "scram-sha-256",
    "--pwfile=" + dir + "/pw",
    "--no-locale",
    "--encoding=UTF8",
  );
  pg(
    "pg_ctl",
    "-D",
    dir + "/db",
    "-l",
    dir + "/pg.log",
    "-o",
    "-h 127.0.0.1 -p " + port + " -k ''",
    "-w",
    "start",
  );
  started = true;
  await query("create database foxy_apex_fixture");
  const privilegePool=new Pool({host:"127.0.0.1",port,password,database:"foxy_apex_fixture",user:"postgres",ssl:false});
  try{
    stats.privileges=[];
    for(const fixture of ["token-audit","usage-entitlement"]){
      const base="../../supabase/review-only/";
      const sql=readFileSync(base+"test-"+fixture+"-lockdown.sql.fixture","utf8")
        .replace(/^\\set ON_ERROR_STOP on$/m,"")
        .replace(/^\\ir (PROPOSED_[A-Z_]+\.sql)$/m,(_,file)=>readFileSync(base+file,"utf8"));
      const rows=await privilegePool.query(sql);
      const marker=rows.flatMap(r=>r.rows).find(r=>r?.result?.endsWith("_PASSED"));
      assert.ok(marker);
      stats.privileges.push(marker.result);
    }
  }finally{await privilegePool.end();}
  await query(`create schema auth;create table auth.users(id uuid primary key,email text);
 create table public.usage(owner uuid unique,plan text,pro_expires_at timestamptz,scans_used int,scans_limit int,
 monthly_scans_used int,monthly_scans_limit int,monthly_reset_at timestamptz);`);
  await query(
    "insert into auth.users values($1,'a@example.invalid'),($2,'b@example.invalid')",
    [owner, other],
  );
  const migration = (x) =>
    readFileSync("../../supabase/migrations/" + x + ".sql", "utf8");
  await query("create role anon;create role authenticated");
  await query(migration("202612120001_foxy_access"));
  await query(migration("202612300001_vibeflow"));
  await query(migration("202612300002_vibeflow3"));
  await query(migration("202612300003_vibeflow4"));
  await query(
    "insert into vf.policy(owner,capacity,energy) values ($1,100,60),($2,1510,1500)",
    [owner, other],
  );
  await query("insert into vf.enrollment(owner,version) values($1,3)",[other]);
  for(const role of ["anon","authenticated"]){
    const r=await query("select has_schema_privilege($1,'vf','USAGE') as access,has_table_privilege($1,'vf.device','SELECT') as devices,has_function_privilege($1,'vf.admit(uuid,uuid,text)','EXECUTE') as spend",[role]);
    assert.deepEqual(r.rows[0],{access:false,devices:false,spend:false});
  }
  const meter = async (
    id,
    p = "foxy",
    a = "reserve",
    ctx = null,
    revision = null,
    user = owner,
    actor = null,
    reason = null,
  ) =>
    (
      await query("select vf.meter($1,$2,$3,$4,$5,$6,$7,$8) result", [
        user,
        id,
        p,
        a,
        ctx,
        revision,
        actor,
        reason,
      ])
    ).rows[0].result;
  const times = [];
  const jobs = Array.from({ length: 300 }, () => randomUUID());
  const start = performance.now();
  const r = await Promise.all(
    jobs.map(async (id) => {
      const t = performance.now();
      const v = await meter(id);
      times.push(performance.now() - t);
      return v;
    }),
  );
  times.sort((a, b) => a - b);
  const accepted = jobs.filter((_, i) => r[i] === "held");
  assert.equal(accepted.length, 60);
  assert.equal(r.filter((x) => x === "denied").length, 240);
  stats.burst = {
    clients: 20,
    requests: 300,
    held: accepted.length,
    ms: performance.now() - start,
    medianMs: times[149],
    p95Ms: times[284],
  };
  assert.equal(await meter(accepted[0], "public"), "conflict");
  assert.equal(
    await meter(accepted[0], "foxy", "consume", null, null, other),
    "missing",
  );
  await Promise.all(
    accepted.flatMap((id) => [
      meter(id, "foxy", "consume"),
      meter(id, "foxy", "consume"),
    ]),
  );
  assert.equal(
    (await query("select used from vf.period where owner=$1", [owner])).rows[0]
      .used,
    60,
  );
  const one = randomUUID();
  const duplicate = await Promise.all(
    Array.from({ length: 100 }, () => meter(one, "audit")),
  );
  assert.equal(duplicate.filter((x) => x === "duplicate").length, 99);
  assert.equal(await meter(one, "audit", "release"), "released");
  assert.equal(await meter(one, "audit", "consume"), "released");
  const web = await Promise.all(
    Array.from({ length: 80 }, () => meter(randomUUID(), "public")),
  );
  assert.equal(web.filter((x) => x === "held").length, 40);
  const pr = randomUUID();
  assert.equal(await meter(pr, "pr"), "held");
  assert.equal(await meter(pr, "pr", "consume"), "spent");
  await assert.rejects(meter(accepted[0], "foxy", "refund"));
  for (let k = 0; k < 2; k++)
    assert.equal(
      await meter(
        accepted[0],
        "foxy",
        "refund",
        null,
        null,
        owner,
        other,
        "Lab refund",
      ),
      "refunded",
    );
  const late = randomUUID();
  assert.equal(await meter(late), "held");
  await query(
    "update vf.job set deadline=now()-interval '1 minute' where request_id=$1",
    [late],
  );
  assert.equal(await meter(late, "foxy", "consume"), "expired");
  await assert.rejects(query("update vf.entry set used=0"));
  await assert.rejects(query("truncate vf.entry"));
  const adj = randomUUID();
  for (const v of [true, false])
    assert.equal(
      (
        await query("select vf.adjust($1,$2,$3,1,1,'Lab credit') ok", [
          owner,
          adj,
          other,
        ])
      ).rows[0].ok,
      v,
    );
  await assert.rejects(
    query("select vf.adjust($1,$2,$3,-8,0,'Lab debit')", [
      owner,
      randomUUID(),
      other,
    ]),
  );
  const pass = randomUUID(),
    ctx = hash("scope");
  assert.equal(await meter(pass), "held");
  assert.equal(await meter(pass, "foxy", "consume", ctx), "spent");
  const verify = (k, c = ctx) =>
    meter(pass, "foxy", "verify", c, hash(String(k)));
  assert.equal(await verify(0, hash("wrong")), "ineligible");
  assert.equal(await verify(0), "included");
  assert.equal(await verify(0), "duplicate");
  for (let k = 1; k < 5; k++) assert.equal(await verify(k), "included");
  assert.equal(await verify(6), "ineligible");
  assert.equal((await query("select * from vf.discrepancies")).rowCount, 0);
  // Exercise rollover by seeding a prior period independently of the machine clock.
  const prior = randomUUID(),
    priorId = randomUUID();
  await query("insert into vf.policy(owner,capacity,energy) values ($1,8,4)", [
    prior,
  ]);
  await query(
    "insert into vf.period(owner,month,capacity,energy,held,f_held) values($1,'2001-01-01',8,4,1,1)",
    [prior],
  );
  await query(
    "insert into vf.job values($1,'2001-01-01',$2,'foxy','held',1,now()+interval '1 minute')",
    [prior, priorId],
  );
  await query(
    "insert into vf.entry(owner,month,kind,capacity,energy) values($1,'2001-01-01','grant',8,4)",
    [prior],
  );
  await query(
    "insert into vf.entry(owner,month,kind,product,held,request_id) values($1,'2001-01-01','reserve','foxy',1,$2)",
    [prior, priorId],
  );
  assert.equal(
    await meter(priorId, "foxy", "consume", null, null, prior),
    "spent",
  );
  assert.deepEqual(
    (
      await query("select used from vf.period where owner=$1 order by month", [
        prior,
      ])
    ).rows,
    [{ used: 1 }, { used: 0 }],
  );
  await query("update vf.policy set reserve_other=8 where owner=$1", [prior]);
  assert.equal(
    await meter(randomUUID(), "foxy", "reserve", null, null, prior),
    "denied",
  );
  assert.equal(
    await meter(randomUUID(), "public", "reserve", null, null, prior),
    "held",
  );
  const latencies = [];
  for (let i = 0; i < 60; i++) {
    const t = performance.now();
    assert.equal(
      await meter(randomUUID(), "pr", "reserve", null, null, prior),
      "held",
    );
    latencies.push(performance.now() - t);
  }
  latencies.sort((a, b) => a - b);
  stats.serial = {
    requests: 60,
    medianMs: latencies[29],
    p95Ms: latencies[56],
    product: "included PR",
  };
  stats.ledger = "passed";
  // HTTP identity boundary is synthetic. The routers, database, signing and ledger code are real.
  const env = {
    FOXY_ACCOUNT_ENABLED: "true",
    FOXY_FREE_MONTHLY_LIMIT: "50",
    FOXY_PRO_MONTHLY_LIMIT: "500",
    FOXY_DEVICES: "true",
    VIBEFLOW_MODE: "pilot",
    DODO_WEBHOOK_SECRET: Buffer.from(randomUUID()).toString("base64"),
    DODO_PRO_PRODUCT_ID: "test_product",
    DODO_PAYMENTS_ENVIRONMENT: "test_mode",
  };
  Object.assign(process.env, env);
  const router = async (name) => {
    const result = await build({
      ...(name === "plan"
        ? {
            stdin: {
              contents:
                "export * from './src/lib/plan';export * from './src/lib/vibeFlow'",
              resolveDir: process.cwd(),
            },
          }
        : { entryPoints: ["src/routes/" + name + ".ts"] }),
      bundle: true,
      platform: "node",
      format: "cjs",
      external: [
        "express",
        "@workspace/db",
        "../middlewares/auth",
        "../middlewares/rateLimit",
      ],
      write: false,
    });
    const mod = {};
    const mocks = {
      "@workspace/db": { pool },
      "../middlewares/auth": {
        requireAuth(req, res, next) {
          const who = req.headers.authorization?.slice(7);
          if (![owner, other].includes(who)) return res.sendStatus(401);
          req.userId = who;
          next();
        },
      },
      "../middlewares/rateLimit": {
        rateLimit: () => (req, res, next) => next(),
      },
    };
    new Function("module", "require", result.outputFiles[0].text)(
      mod,
      (id) => mocks[id] ?? require(id),
    );
    return name === "plan" ? mod.exports : mod.exports.default;
  };
  server = express()
    .use(
      express.json({
        verify: (req, res, b) => {
          req.rawBody = b;
        },
      }),
      await router("foxy"),
      await router("dodo"),
      await router("admin"),
    )
    .listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const call = (path, token, body, method = "POST", headers = {}) =>
    fetch(origin + "/foxy/" + path, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
        ...headers,
      },
      body: JSON.stringify(body),
    });
  const startPair = async (v) =>
    (
      await call("pair", null, {
        protocol: 2,
        platform: "linux",
        challenge: hash(v),
        hash: hash("legacy"),
      })
    ).json();
  const confirm = (code, account = other, user = other) =>
    call("devices/confirm", user, { confirmed: true, code, account });
  const retry=hash("recovery");
  const verifier2=hash("another");
  const tempPair=await startPair(verifier2);
  assert.equal((await confirm(tempPair.code)).status,204);
  const recover=()=>call("devices/exchange",null,{verifier:verifier2,retry});
  const tempKeys=await (await recover()).json();
  assert.ok(tempKeys.access);
  assert.deepEqual(await (await recover()).json(),tempKeys);
  const rotate=()=>call("devices/refresh",tempKeys.refresh,{retry});
  const secondKeys=await (await rotate()).json();
  assert.ok(secondKeys.access && secondKeys.access!==tempKeys.access);
  assert.deepEqual(await (await rotate()).json(),secondKeys);
  assert.equal((await recover()).status,401);
  assert.equal((await call("devices/refresh",tempKeys.refresh,{retry:hash("wrong")})).status,401);
  assert.equal((await call("devices/logout",secondKeys.refresh)).status,204);
  assert.equal((await rotate()).status,401);
  stats.responseRecovery="same retry, wrong retry, superseded session and logout passed";
  const expired = await startPair(hash("first"));
  await query("update vf.pairing set expires=now()");
  assert.equal((await confirm(expired.code)).status, 410);
  const verifier = hash("lab"),
    { code } = await startPair(verifier);
  assert.equal((await confirm(code, owner)).status, 400);
  assert.deepEqual(
    (await Promise.all([confirm(code), confirm(code)]))
      .map((x) => x.status)
      .sort(),
    [204, 410],
  );
  const exchange = () => call("devices/exchange", null, { verifier });
  const keys = await (await exchange()).json();
  assert.equal(keys.owner, other);
  assert.equal((await exchange()).status, 401);
  const rotates = await Promise.all(
    [1, 2].map(() => call("devices/refresh", keys.refresh)),
  );
  assert.deepEqual(rotates.map((r) => r.status).sort(), [200, 401]);
  const fresh = await rotates.find((x) => x.ok).json();
  assert.equal((await call("status", keys.access)).status, 401);
  assert.equal(
    (await call("devices/" + keys.id, owner, undefined, "DELETE")).status,
    404,
  );
  const id = randomUUID();
  const admit = () =>
    call("consume", fresh.access, undefined, "POST", {
      "Idempotency-Key": id,
      "X-Foxy-Context": hash("local"),
    });
  assert.deepEqual(
    (await Promise.all([admit(), admit()])).map((r) => r.status).sort(),
    [200, 409],
  );
  assert.equal((await (await call("status", fresh.access)).json()).used, 1);
  const finish = (context, outcome) =>
    call("devices/finish", fresh.access, { context, outcome });
  assert.equal((await finish(hash("other"), "findings")).status, 404);
  assert.equal(
    (await (await finish(hash("local"), "complete")).json()).state,
    "spent",
  );
  assert.equal(
    (await (await finish(hash("local"), "failed")).json()).state,
    "spent",
  );
  const failed = await call("consume", fresh.access, undefined, "POST", {
    "Idempotency-Key": randomUUID(),
    "X-Foxy-Context": hash("canceled"),
  });
  assert.equal((await failed.json()).held, true);
  assert.equal(
    (await (await finish(hash("canceled"), "failed")).json()).state,
    "released",
  );
  // Preserve the earlier admission-mode case and exercise the opt-in path separately.
  const legacyUsed=async()=> (await (await call("status",fresh.access)).json()).used;
  assert.equal(await legacyUsed(),2);
  await query("update vf.enrollment set defer_local=true where owner=$1",[other]);
  const hold=await call("consume",fresh.access,undefined,"POST",{
     "Idempotency-Key":randomUUID(),"X-Foxy-Context":hash("deferred")
  });
  assert.equal((await hold.json()).held,true);
  assert.equal(await legacyUsed(),2);
  assert.equal((await (await finish(hash("deferred"),"failed")).json()).state,"released");
  assert.equal((await (await finish(hash("deferred"),"complete")).json()).state,"released");
  const dashboard = await (
    await call("devices", other, undefined, "GET")
  ).json();
  assert.equal(dashboard.meter.f_used, 1);
  assert.equal(dashboard.meter.passes, 0);
  assert.equal(dashboard.meter.held, 0);
  assert.equal(await legacyUsed(),2);
  stats.cancelledLegacyCharge=0;
  assert.equal((await call("devices/logout", fresh.refresh)).status, 204);
  assert.equal((await call("status", fresh.access)).status, 401);
  assert.equal((await call("devices/refresh", fresh.refresh)).status, 401);
  stats.device = "passed";
  // Packaged client traffic goes only to the loopback fixture. No live user or payment access.
  execFileSync("tar", [
    "-xzf",
    resolve("dist/vibesane-foxy-0.7.0-beta.15.tgz"),
    "-C",
    dir,
  ]);
  const scripts = dir + "/package/scripts";
  const preload = dir + "/local.mjs";
  writeFileSync(
    preload,
    `
 const send=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{
   const prefix='https://vibeguard-api-zs2y.onrender.com/api/foxy/';
   if(!String(url).startsWith(prefix)||options.redirect!=='error')throw Error('Unexpected destination');
   return send('${origin}/foxy/'+url.slice(prefix.length),options);
 };`,
  );
  const home = dir + "/home",
    workspace = dir + "/fixture";
  mkdirSync(home);
  mkdirSync(workspace);
  const localEnv = {
    HOME: home,
    PATH: process.env.PATH,
    VIBESANE_ALLOWED_ROOTS_JSON: JSON.stringify([workspace]),
    VIBESANE_JOB_STORE_DIR: dir + "/mcp-state",
  };
  const cli = (...args) =>
    spawn(
      process.execPath,
      ["--import", preload, scripts + "/vibesane.mjs", ...args],
      { cwd: home, env: localEnv },
    );
  const capture = async (child, onText = () => {}) => {
    let text = "";
    for (const pipe of [child.stdout, child.stderr])
      pipe.on("data", (buf) => {
        text += buf;
        onText(text);
      });
    const [status] = await once(child, "close");
    assert.doesNotMatch(text, /f[xdr]_[a-f0-9]{64}/);
    return { text, status };
  };
  const browser = async (code) => {
    const proc = spawn(
      "python",
      ["scripts/vibeflow-browser.py", origin, other, code],
      { stdio: "inherit" },
    );
    const [exitCode] = await once(proc, "close");
    return { status: exitCode === 0 ? 204 : 500 };
  };
  let approval;
  const loginProcess = cli("login", "--no-browser");
  const login = await capture(loginProcess, (text) => {
    const found = /Pairing code: ([A-F0-9]{12})/.exec(text);
    if (found && !approval) {
      approval =
        process.env.VF_BROWSER === "1"
          ? browser(found[1])
          : confirm(found[1].toLowerCase());
      approval.then((r) => {
        if (r.status !== 204) loginProcess.kill();
      });
    }
  });
  assert.equal(login.status, 0, login.text);
  assert.equal((await approval).status, 204);
  assert.equal((await capture(cli("login", "--no-browser"))).status, 1);
  await query("update vf.device set access_until=now()");
  const usage = await Promise.all(
    ["whoami", "usage"].map((x) => capture(cli(x))),
  );
  assert.ok(
    usage.every((x) => x.status === 0),
    JSON.stringify(usage),
  );
  assert.ok(usage[0].text.includes(other));
  const git = (...args) =>
    execFileSync("git", ["-C", workspace, ...args], { env: localEnv });
  git("init", "-q");
  writeFileSync(workspace + "/sample.js", "export const sample=1;\n");
  git("add", ".");
  git(
    "-c",
    "user.name=Lab",
    "-c",
    "user.email=lab@example.invalid",
    "commit",
    "-qm",
    "initial",
  );
  writeFileSync(
    workspace + "/sample.js",
    'const JWT_SECRET = "' + "Z".repeat(36) + '";\n',
  );
  const startTransport = () => new StdioClientTransport({
    command: process.execPath,
    args: ["--import", preload, scripts + "/agentshield-mcp-stdio.mjs"],
    env: localEnv,
    stderr: "pipe",
  });
  const startClient=()=>new Client(
    { name: "vf-lab", version: "1" },
    {
      versionNegotiation: {
        mode: { pin: "2026-07-28" },
        probe: { timeoutMs: 15000, maxRetries: 0 },
      },
    },
  );
  let client=startClient();
  try {
    await client.connect(startTransport(), { timeout: 15000 });
    const tool = async (name, more = {}) => {
      const r = await client.callTool({
        name,
        arguments: { workspace, ...more },
      });
      assert.ok(!r.isError, r.content[0].text);
      assert.doesNotMatch(r.content[0].text, /f[xdr]_[a-f0-9]{64}/);
      return JSON.parse(r.content[0].text);
    };
    const statusResult=await client.callTool({name:"status",arguments:{}});
    assert.equal(JSON.parse(statusResult.content[0].text).account.accountPrefix,other.slice(0,8));
    const scan = await tool("scan_changed");
    assert.equal(scan.status, "complete");
    assert.ok(scan.scanId && scan.fixPass, JSON.stringify(Object.keys(scan)));
    assert.equal(scan.fixPass.persistent,true);
    await client.close();
    client=startClient();
    await client.connect(startTransport(),{timeout:15000});
    stats.newProcess=true;
    writeFileSync(workspace + "/unrelated.js", "export const other=4;\n");
    const unrelated=await tool("verify_remediation",{baseline_id:scan.scanId});
    assert.equal(unrelated.fixPass.receiptStatus,"unrelated");
    rmSync(workspace + "/unrelated.js");
    stats.unrelated="no receipt";
    writeFileSync(workspace + "/sample.js", "export const sample=2;\n");
    const verified = await tool("verify_remediation", {
      baseline_id: scan.scanId,
    });
    assert.equal(
      verified.fixPass?.receiptStatus,
      "included",
      JSON.stringify(Object.keys(verified)),
    );
    const view = await (await call("devices", other, undefined, "GET")).json();
    assert.equal(view.meter.rechecks, 1);
    assert.equal(view.meter.capacity,51);
    assert.equal(view.meter.energy,50);
    assert.equal(view.meter.effective,47);
    assert.equal(view.meter.f_used, 2);
    stats.mcp = {
      scan: scan.status,
      verification: verified.status,
      pass: verified.fixPass,
      additionalRecheckUnits: 0,
    };
    if (process.env.VF_BROWSER === "1") {
      assert.equal((await browser("dashboard")).status, 204);
      stats.browser =
        "Chromium settings approval + dashboard 360,768,1440 light/dark";
    }
    const queued=await tool("scan_start",{scope:"changed",idempotency_key:"stable-retry"});
    assert.ok(queued.job_id);
    for(let i=0;i<60;i++){
      const status=JSON.parse((await client.callTool({name:"scan_status",arguments:{job_id:queued.job_id}})).content[0].text);
      if(status.status==="completed")break;
      await new Promise(r=>setTimeout(r,100));
    }
    const finished=JSON.parse((await client.callTool({name:"scan_results",arguments:{job_id:queued.job_id}})).content[0].text);
    assert.equal(finished.summary?.scanStatus,"complete");
    for(let i=0;i<40;i++){
      const m=(await (await call("devices",other,undefined,"GET")).json()).meter;
      if(m.f_used===3 && m.f_held===0){stats.queued="settled";break;}
      await new Promise(r=>setTimeout(r,100));
    }
    assert.equal(stats.queued,"settled");
    const debit=async()=>Number((await query("select used from public.foxy_access where owner=$1",[other])).rows[0].used);
    assert.equal(await debit(),4);
    const replay=()=>query("select state from vf.finish_ticket((select access_hash from vf.device where owner=$1),(select marker from vf.ticket where owner=$1 and deferred and request_id in (select request_id from vf.job where owner=$1 and state='spent') order by marker limit 1),'consume',null)",[other]);
    await Promise.all(Array.from({length:16},replay));
    assert.equal(await debit(),4);
    stats.deferredReplay=16;
  } finally {
    await client.close();
  }
  assert.equal((await capture(cli("logout"))).status, 0);
  assert.equal((await query("select * from vf.device")).rowCount, 0);
  assert.match((await capture(cli("usage"))).text, /Local mode/);
  const unsafe = dir + "/unsafe";
  mkdirSync(unsafe);
  mkdirSync(unsafe + "/.foxy");
  chmodSync(unsafe + "/.foxy", 0o755);
  assert.equal(
    (
      await capture(
        spawn(
          process.execPath,
          [
            "--import",
            preload,
            scripts + "/vibesane.mjs",
            "login",
            "--no-browser",
          ],
          { env: { ...localEnv, HOME: unsafe } },
        ),
      )
    ).status,
    1,
  );
  stats.packagedCli = "passed";
  // ADDITIONAL
  process.env.VIBEFLOW_DODO_RECONCILE = "true";
  process.env.DODO_PAYMENTS_API_KEY = "test-only";
  process.env.DODO_FOXY_PRO_PRODUCT_ID="test_foxy";
  let product="test_product", providerOwner=other;
  const original = globalThis.fetch;
  let state = "active",
    calls = 0;
  const end = new Date(Date.now() + 86400000).toISOString();
  globalThis.fetch = (url, opts) => {
    if (String(url).startsWith(origin + "/")) return original(url, opts);
    assert.equal(url, "https://test.dodopayments.com/subscriptions/sub_lab");
    calls++;
    if (state === "outage") throw Error("simulated outage");
    return Response.json({
      subscription_id: "sub_lab",
      product_id: product,
      status: state,
      customer: { customer_id: "cus_a" },
      metadata: { user_id: providerOwner },
      next_billing_date: end,
    });
  };
  const hook = (id, type = "subscription.active", valid = true) => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const body = JSON.stringify({ type, data: { subscription_id: "sub_lab" } });
    const signature = createHmac(
      "sha256",
      Buffer.from(env.DODO_WEBHOOK_SECRET, "base64"),
    )
      .update(id + "." + timestamp + "." + body)
      .digest("base64");
    return fetch(origin + "/webhooks/dodo", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "webhook-id": id,
        "webhook-timestamp": timestamp,
        "webhook-signature": "v1," + (valid ? signature : "invalid"),
      },
    });
  };
  assert.equal((await hook("bad", "subscription.active", false)).status, 401);
  assert.equal((await hook("one")).status, 200);
  assert.equal((await (await hook("one")).json()).duplicate, true);
  assert.equal(calls, 1);
  state = "on_hold";
  assert.equal((await hook("failed", "payment.failed")).status, 200);
  assert.equal((await hook("delayed", "subscription.renewed")).status, 200);
  const sub = async () =>
    (
      await query(
        "select plan,dodo_subscription_status,pro_expires_at from public.usage where owner=$1",
        [other],
      )
    ).rows[0];
  assert.equal((await sub()).dodo_subscription_status, "on_hold");
  assert.equal((await sub()).pro_expires_at.toISOString(), end);
  state = "outage";
  assert.equal((await hook("retry")).status, 500);
  assert.equal((await sub()).plan, "pro");
  state = "active";
  assert.equal((await hook("retry")).status, 200);
  assert.equal((await sub()).dodo_subscription_status, "active");

  product="test_foxy";
  const tier=async()=> (await query("select tier from vf.limits($1,vf.prepare($1))",[other])).rows[0].tier;
  assert.equal((await hook("upgrade","subscription.plan_changed")).status,200);
  assert.equal(await tier(),"foxy_pro");
  const plusMeter=(await (await call("devices",other,undefined,"GET")).json()).meter;
  assert.equal(plusMeter.energy,1500);
  assert.equal(plusMeter.capacity,1510);
  assert.equal((await (await hook("refund","refund.succeeded")).json()).review,true);
  assert.equal(await tier(),"foxy_pro");
  stats.refund="recorded for review, access unchanged";
  providerOwner=owner;
  assert.equal((await hook("mismatch")).status,500);
  providerOwner=other;
  state="cancelled";
  assert.equal((await hook("cancel","subscription.cancelled")).status,200);
  assert.equal(await tier(),"foxy_pro");
  state="active";
  product="test_product";
  assert.equal((await hook("downgrade","subscription.plan_changed")).status,200);
  assert.equal(await tier(),"pro");
  assert.equal((await hook("renewal","subscription.renewed")).status,200);
  stats.mockedTransitions=["upgrade","ownership rejection","cancel paid through","downgrade","renewal"];
  globalThis.fetch = original;
  stats.dodo = "synthetic signatures and mocked provider only";
  assert.equal((await query("select * from vf.discrepancies")).rowCount, 0);
  const admin = (path, user, body) =>
    fetch(origin + "/admin/vibeflow/" + path, {
      method: "POST",
      headers: {
        authorization: "Bearer " + user,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
  assert.equal((await admin("review", other, { owner })).status, 403);
  const { ADMIN_EMAIL } = await (async () => {
    const input = readFileSync("src/lib/plan.ts", "utf8");
    return { ADMIN_EMAIL: input.match(/ADMIN_EMAIL = "([^"]+)"/)[1] };
  })();
  await query("update auth.users set email=$1 where id=$2", [
    ADMIN_EMAIL,
    owner,
  ]);
  const info = await (await admin("review", owner, { owner: other })).json();
  assert.equal(info.health.drift, 0);
  const correction = {
    owner: other,
    id: randomUUID(),
    shared: 1,
    energy: 1,
    reason: "Fixture adjustment",
  };
  assert.equal((await admin("adjust", owner, correction)).status, 403);
  process.env.VIBEFLOW_ADJUSTMENTS = "true";
  process.env.VIBEFLOW_OPERATOR_ID = owner;
  for (const expected of [true, false])
    assert.equal(
      (await (await admin("adjust", owner, correction)).json()).applied,
      expected,
    );
  assert.equal(
    (
      await query(
        "select count(*)::int n from vf.entry where actor=$1 and kind='adjust' and owner=$2",
        [owner, other],
      )
    ).rows[0].n,
    1,
  );
  stats.admin =
    "denial, operator binding, audited adjustment and replay passed";
  // Exercise the real guarded usage update as well as the PostgreSQL ledger.
  await query(
    "alter table public.usage add column if not exists audit_scans_used integer default 0",
  );
  const webModule = await router("plan");
  const pre = await webModule.ensurePlanForUser(other);
  assert.equal(pre.plan, "pro");
  const credits = await webModule.summary(other);
  const held = await Promise.all(
    ["public", "protected", "audit"].map((p) => webModule.reserveWeb(other, p)),
  );
  const handlers = [
    webModule.consumePublicScan,
    webModule.consumeProtectedScan,
    webModule.consumeAuditScan,
  ];
  await Promise.all(handlers.map((fn, i) => fn(other, held[i])));
  await assert.rejects(handlers[0](other, held[0]));
  await assert.rejects(webModule.reserveWeb(other, "audit", held[1].id));
  const post = await webModule.ensurePlanForUser(other);
  assert.equal(post.scansUsed, pre.scansUsed + 3);
  const balances = await webModule.summary(other);
  assert.equal(balances.used, credits.used + 3);
  assert.equal(balances.f_used, credits.f_used);
  const abort = await webModule.reserveWeb(other, "audit");
  await webModule.releaseWeb(abort);
  assert.equal((await webModule.summary(other)).held, 0);
  const delivery=randomUUID();
  await Promise.all([1,2].map(()=>webModule.observe(other,"push",delivery)));
  assert.equal((await query("select * from vf.included_push where owner=$1",[other])).rowCount,1);
  stats.push="duplicate delivery observed once, included";
  await webModule.observe(other, "pr", randomUUID());
  assert.equal((await webModule.summary(other)).products.pr, 0);
  stats.web =
    "3 concurrent legacy + shared settlements, replay, release, included PR";
  stats.reconciliationErrors = 0;
  await query("begin; alter schema vf rename to vf_off; commit");
  assert.equal(
    (await query("select count(*) from public.foxy_access")).rows[0].count,
    "1",
  );
  await query("begin; alter schema vf_off rename to vf; commit");
  assert.equal((await query("select * from vf.discrepancies")).rowCount, 0);
  stats.rollback = "schema parked and restored";
  const customer=randomUUID();
  await query("insert into auth.users values($1,'free@example.invalid')",[customer]);
  await query("insert into vf.policy(owner,capacity,energy) values($1,1510,1500)",[customer]);
  await query("insert into vf.enrollment(owner,version) values($1,3)",[customer]);
  const secret="fx_"+hash(randomUUID());
  await query("insert into public.foxy_access(owner,token_hash,expires_at) values($1,$2,now()+interval '1 day')",[customer,hash(secret)]);
  const consume=()=>call("consume",secret);
  for(let i=0;i<50;i++)assert.equal((await consume()).status,200);
  const denied=await consume();
  assert.equal(denied.status,429);
  const quota=await denied.json();
  assert.equal(quota.reason,"energy");
  stats.freeExhaustion=quota;
  const webId=randomUUID();
  assert.equal((await query("select vf.admit($1,$2,'public') s",[customer,webId])).rows[0].s,"held");
  assert.equal((await query("select vf.admit($1,$2,'audit') s",[customer,randomUUID()])).rows[0].s,"denied");
  assert.equal((await (await consume()).json()).reason,"capacity");
  assert.equal((await query("select vf.meter($1,$2,'public','consume') s",[customer,webId])).rows[0].s,"spent");
  await query("insert into public.usage(owner,plan,pro_expires_at) values($1,'pro',now()+interval '1 day')",[customer]);
  assert.equal((await consume()).status,200);
  await query("update public.usage set pro_expires_at=now()-interval '1 second' where owner=$1",[customer]);
  assert.equal((await consume()).status,429);
  const after=await (await call("status",secret)).json();
  assert.equal(after.used,51);
  assert.equal(after.plan,"free");
  assert.equal(after.effective,0);
  stats.expiry={used:after.used,plan:after.plan,available:after.effective};
  const {exercise}=await import("./vibeflow-load.mjs");
  stats.sustained=await exercise(query,Number(process.env.VF_LOAD_SECONDS??2));
  const rollback=readFileSync("../../docs/vibeflow3/rollback.sql","utf8");
  const transaction=await pool.connect();
  try{
    await assert.rejects(transaction.query(rollback),/Drain active reservations/);
  }finally{await transaction.query("rollback");transaction.release();}
  const stale=await query("update vf.job set deadline=now()-interval '1 minute' where state='held'");
  assert.ok(stale.rowCount>=61);
  await Promise.all([query("select vf.sweep()"),query("select vf.sweep()")]);
  assert.equal((await query("select * from vf.job where state='held'")).rowCount,0);
  stats.swept=stale.rowCount;
  const before=(await query("select count(*) n from vf.entry")).rows;
  await query(readFileSync("../../docs/vibeflow3/rollback.sql","utf8"));
  assert.deepEqual((await query("select count(*) n from vf.entry")).rows,before);
  assert.equal((await query("select 1 from vf.discrepancies")).rowCount,0);
  stats.v3Rollback="entries preserved";
  console.log(JSON.stringify(stats, null, 2));
} finally {
  server?.closeAllConnections();
  server?.close();
  await pool.end();
  if (!started)
    try {
      console.error(readFileSync(dir + "/pg.log", "utf8"));
    } catch {}
  if (started) pg("pg_ctl", "-D", dir + "/db", "-m", "smart", "-w", "stop");
  rmSync(dir, { recursive: true, force: true });
}
