import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "prompt-panel-verify-"));
process.env.PROMPT_PANEL_DATA_FILE = path.join(tmpDir, "prompt-panel-data.json");
process.env.ANTIGRAVITY_BRAIN_DIR = path.join(tmpDir, "brain");

const serverModUrl = pathToFileURL(path.join(REPO_ROOT, "sidecars", "prompt-panel", "server.mjs")).href;
const srv = await import(serverModUrl);

const ORIGINAL_14_IDS = [
  "intent-vocab",
  "intent-reframe",
  "intent-sharpen",
  "intent-restate",
  "delusional-100x",
  "delusional-half",
  "delusional-prop-test",
  "empirical-invariants",
  "empirical-cheat",
  "audit-light",
  "audit-full",
  "ambition-zero-config",
  "ambition-adversary",
  "ambition-linear",
];

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("=== 1. Automated Invariant & Regression Property Tests ===");

await check("Builtin cards preserve all 14 v1.1.0 IDs and expand to 33+ high-signal cards", () => {
  const defaults = srv.readDefaults();
  assert.ok(defaults.length >= 33, `Expected >= 33 cards, got ${defaults.length}`);
  const ids = new Set();
  for (const c of defaults) {
    assert.ok(c.id && !ids.has(c.id), `Duplicate or missing card ID: ${c.id}`);
    ids.add(c.id);
    assert.ok(c.title && c.category && c.scene, `Incomplete metadata on ${c.id}`);
    assert.ok(c.promptMixed && c.promptZh, `Missing mixed/zh prompt on ${c.id}`);
    assert.ok(Array.isArray(c.tags) && c.tags.length >= 2, `Missing tags on ${c.id}`);
    assert.ok(c.source, `Missing methodology source badge on ${c.id}`);
  }
  for (const oldId of ORIGINAL_14_IDS) {
    assert.ok(ids.has(oldId), `Backward compatibility broken: missing v1.1.0 ID ${oldId}`);
  }
  const card100x = defaults.find((c) => c.id === "delusional-100x");
  assert.match(card100x.promptMixed, /No lazy caching/i, "delusional-100x must forbid lazy caching shortcuts");
  assert.match(card100x.promptZh, /不许.*套.*缓存/, "delusional-100x zh must forbid lazy caching shortcuts");
});

await check("Regression test: editing a card without tags field MUST NOT wipe existing tags", () => {
  const before = srv.buildState().cards.find((c) => c.id === "delusional-100x");
  assert.ok(before.tags.length > 0);

  const afterEdit = srv.handleSaveCard({
    id: "delusional-100x",
    title: "提速 100 倍（定制版）",
    category: before.category,
    scene: before.scene,
    promptMixed: before.promptMixed,
    promptZh: before.promptZh,
    // Intentionally omitting `tags` and `source` to test silent data-loss bug from v1.1.0
  });
  const editedCard = afterEdit.cards.find((c) => c.id === "delusional-100x");
  assert.equal(editedCard.isEdited, true);
  assert.deepEqual(editedCard.tags, before.tags, "Builtin tags were silently wiped on edit!");
  assert.equal(editedCard.source, before.source, "Builtin source was silently wiped on edit!");

  // Reset single card
  const afterReset = srv.handleDeleteCard({ id: "delusional-100x", action: "reset" });
  const resetCard = afterReset.cards.find((c) => c.id === "delusional-100x");
  assert.equal(resetCard.isEdited, false);
});

await check("Security & capability property test: readConversationContext blocks traversal and reads nested brain IDs", () => {
  const nestedId = "v1/default/devbox_session/257c33fa-e94e-4e9a-ab3c-4f59fb875ec3";
  const logDir = path.join(process.env.ANTIGRAVITY_BRAIN_DIR, ...nestedId.split("/"), ".system_generated", "logs");
  fs.mkdirSync(logDir, { recursive: true });
  fs.writeFileSync(
    path.join(logDir, "transcript.jsonl"),
    [
      JSON.stringify({ type: "USER_INPUT", content: "<USER_REQUEST>优化订单导出耗时</USER_REQUEST><ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>" }),
      JSON.stringify({ type: "PLANNER_RESPONSE", content: "当前导出在 order_exporter.ts 中存在 N+1 查询。" }),
    ].join("\n"),
    "utf8"
  );

  const validCtx = srv.readConversationContext(nestedId);
  assert.equal(validCtx.found, true);
  assert.equal(validCtx.count, 2);
  assert.match(validCtx.text, /order_exporter\.ts/);

  const attacks = [
    "../../../etc/passwd",
    "v1/../../secret",
    "/etc/passwd",
    "v1\\..\\windows",
    "",
    "short",
    "a".repeat(250),
  ];
  for (const atk of attacks) {
    const res = srv.readConversationContext(atk);
    assert.equal(res.found, false, `Path traversal / malformed ID must be rejected: ${atk}`);
  }
});

await check("Dual-mode extractJsonBody handles sidecar_sdk payloads and query fallbacks", async () => {
  const fromPayload = await srv.extractJsonBody({ payload: JSON.stringify({ rawPrompt: "测试 sidecar" }) });
  assert.equal(fromPayload.rawPrompt, "测试 sidecar");

  const fromFn = await srv.extractJsonBody({ json: async () => ({ id: "abc", action: "reset" }) });
  assert.equal(fromFn.id, "abc");
});

await check("Backup export & import preserves custom cards, favorites, and legacy v1 card arrays", () => {
  srv.handleSaveCard({
    title: "自定义防静默算错卡",
    category: "实证与排雷",
    source: "团队规范",
    tags: "算错, 对账",
    promptMixed: "Check top 5 silent calculation corners. Be empirical.",
  });
  srv.handleToggleFavorite({ id: "empirical-cheat" });

  const exported = srv.handleExportBackup();
  assert.equal(exported.ok, true);
  assert.equal(exported.backup.customCards.length, 1);

  // Wipe and restore via replace import
  const legacyArray = [
    {
      id: "legacy-custom-1",
      title: "旧版导出的自定义卡",
      category: "自定义",
      tags: ["legacy"],
      promptMixed: "Make this 100x faster. Be empirical.",
      isFavorite: true,
    },
  ];
  const afterLegacy = srv.handleImportBackup({ backup: legacyArray, mode: "replace" });
  assert.ok(afterLegacy.cards.some((c) => c.id === "legacy-custom-1" && c.isFavorite));

  // Merge v2 backup on top
  const afterMerge = srv.handleImportBackup({ backup: exported, mode: "merge" });
  assert.ok(afterMerge.cards.some((c) => c.id === "legacy-custom-1"));
  assert.ok(afterMerge.cards.some((c) => c.title === "自定义防静默算错卡"));
  assert.ok(afterMerge.favorites.includes("empirical-cheat"));
});

await check("End-to-end HTTP standalone server routes respond cleanly", async () => {
  const server = srv.createStandaloneServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  try {
    const health = await (await fetch(`${base}/healthz`)).json();
    assert.equal(health.ok, true);
    assert.equal(health.version, "2.0.0");

    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /词典破壁/);
    assert.match(html, /积木工坊/);

    const gen = await (
      await fetch(`${base}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawPrompt: "帮我优化一下这段查询代码", engine: "local" }),
      })
    ).json();
    assert.equal(gen.ok, true);
    assert.ok(gen.variants.delusional && gen.variants.align && gen.variants.redteam && gen.variants.autonomous);
    assert.ok(gen.powerReport.afterScore >= 90);

    const stateAfter = await (await fetch(`${base}/api/state`)).json();
    assert.ok(stateAfter.history.length >= 1, "Generation history must record recent runs");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

// ==================== 2. Empirical Benchmark: v1.1.0 HEAD vs v2.0.0 ====================
console.log("\n=== 2. Empirical Before/After Benchmark (v1.1.0 HEAD vs v2.0.0) ===");

let v1Mod = null;
try {
  const v1Code = execFileSync("git", ["show", "HEAD:sidecars/prompt-panel/server.mjs"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
  });
  const patchedV1 = v1Code + "\nexport { generateDelusionalPromptLocal as v1GenerateLocal };\n";
  const v1TmpFile = path.join(tmpDir, "v1-server.mjs");
  fs.writeFileSync(v1TmpFile, patchedV1, "utf8");
  fs.copyFileSync(
    path.join(REPO_ROOT, "sidecars", "prompt-panel", "default-prompts.json"),
    path.join(tmpDir, "default-prompts.json")
  );
  fs.copyFileSync(path.join(REPO_ROOT, "sidecars", "prompt-panel", "index.html"), path.join(tmpDir, "index.html"));
  v1Mod = await import(pathToFileURL(v1TmpFile).href);
} catch (e) {
  console.warn("Could not load git HEAD baseline:", e.message);
}

const BENCH_PROMPTS = [
  "帮我优化一下这段代码，现在跑得有点慢",
  "项目改了很多版越来越臃肿，帮我重构精简一下",
  "这个老 Bug 又复发了，帮我修一下",
  "游戏的打击感和页面切换动效不够爽，我说不清想要什么",
  "帮我写个产品发布的营销文案和 SEO 优化",
  "假设今天从零重写这套系统，清掉最致命的技术债",
  "用并发竞争和极端输入压测一下，找找静默算错的隐患",
  "线上报错日志根本看不懂，按凌晨三点排障标准改一下",
  "第三方依赖包太多太重了，能用标准库替换掉吗",
  "给这个计费核心补一些高价值单元测试，别写凑覆盖率的废话",
  "这个命令行工具配置参数太多太难用了，做成开箱即用防呆的",
  "我的 AGENTS.md 规则文档越写越长，帮我做个消融瘦身",
  "我要去睡觉了，让 AI 自己跑完重构和测试并留好日志",
  "任务太大串行太慢，拆成多个并行子 Agent 蜂群推进",
];

let rawTotal = 0;
let v1Total = 0;
let v2Total = 0;
let v1RopeHits = 0;
let v2RopeHits = 0;
let v1AntiShortcutHits = 0;
let v2AntiShortcutHits = 0;
const latenciesMs = [];

console.log(
  "Prompt Input".padEnd(30) +
    " | Raw | v1.1.0 | v2.0.0 | Scene Detected (v2.0.0)"
);
console.log("-".repeat(88));

for (const p of BENCH_PROMPTS) {
  const rawScore = srv.evaluatePromptPower(p).score;
  rawTotal += rawScore;

  let v1Score = 0;
  if (v1Mod && v1Mod.v1GenerateLocal) {
    const v1Out = v1Mod.v1GenerateLocal(p).variants.delusional.mixed;
    const v1Eval = srv.evaluatePromptPower(v1Out);
    v1Score = v1Eval.score;
    if (v1Eval.dimensions.safetyRope) v1RopeHits += 1;
    if (v1Eval.dimensions.antiShortcut) v1AntiShortcutHits += 1;
  }
  v1Total += v1Score;

  const t0 = performance.now();
  const v2Res = srv.generateDelusionalPromptLocal(p);
  latenciesMs.push(performance.now() - t0);

  const recKey = v2Res.recommendedStyle;
  const v2DelusionalEval = srv.evaluatePromptPower(v2Res.variants.delusional.mixed);
  const v2Score = v2DelusionalEval.score;
  v2Total += v2Score;
  if (v2DelusionalEval.dimensions.safetyRope) v2RopeHits += 1;
  if (v2DelusionalEval.dimensions.antiShortcut) v2AntiShortcutHits += 1;

  assert.ok(v2Score >= 90, `Expected v2.0.0 delusional variant >= 90/100 for "${p}", got ${v2Score}`);

  const shortP = (p.length > 16 ? p.slice(0, 16) + "…" : p).padEnd(18);
  console.log(
    `${shortP}\t | ${String(rawScore).padStart(3)} | ${String(v1Score).padStart(6)} | ${String(v2Score).padStart(6)} | ${v2Res.detectedScene} (推荐:${recKey})`
  );
}

const n = BENCH_PROMPTS.length;
const avgLat = (latenciesMs.reduce((a, b) => a + b, 0) / n).toFixed(3);
console.log("-".repeat(88));
console.log(`Average Prompt Power Score (out of 100):`);
console.log(`  • Raw User Slop Input : ${(rawTotal / n).toFixed(1)} / 100`);
console.log(`  • v1.1.0 Baseline     : ${(v1Total / n).toFixed(1)} / 100 (Safety Rope: ${v1RopeHits}/${n}, Anti-Shortcut: ${v1AntiShortcutHits}/${n})`);
console.log(`  • v2.0.0 Upgraded     : ${(v2Total / n).toFixed(1)} / 100 (Safety Rope: ${v2RopeHits}/${n}, Anti-Shortcut: ${v2AntiShortcutHits}/${n})`);
console.log(`  • Local Engine Latency: ${avgLat} ms/prompt (0 external dependencies)`);
console.log(`\nALL ${passed} PROPERTY & INTEGRATION CHECKS PASSED.`);

fs.rmSync(tmpDir, { recursive: true, force: true });
