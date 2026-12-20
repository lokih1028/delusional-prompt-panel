import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const ALLOWED_ENGINES = new Set([
  "gemini-4-hydrogen-low",
  "gemini-4-neon-low",
  "gemini-4-carbon-low",
  "claude-sonnet-5-5-low",
  "local",
]);

const MAX_HISTORY = 15;
const HTML_PATH = new URL("./index.html", import.meta.url);
const DEFAULTS_PATH = new URL("./default-prompts.json", import.meta.url);

function getDataFile() {
  return process.env.PROMPT_PANEL_DATA_FILE || path.join(os.homedir(), ".ai-shared", "prompt-panel-data.json");
}

function readHtml() {
  const raw = fs.readFileSync(HTML_PATH, "utf8");
  return raw.replace("window.__BUILTIN_DEFAULTS__ = null;", () => `window.__BUILTIN_DEFAULTS__ = ${JSON.stringify(readDefaults())};`);
}

export function readDefaults() {
  try {
    const raw = JSON.parse(fs.readFileSync(DEFAULTS_PATH, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function emptyStore() {
  return {
    schemaVersion: 2,
    langMode: "mixed",
    genEngine: "gemini-4-hydrogen-low",
    useContext: true,
    favorites: [],
    customCards: [],
    overrides: {},
    deletedBuiltins: [],
    history: [],
  };
}

export function readStore() {
  const dataFile = getDataFile();
  try {
    if (!fs.existsSync(dataFile)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(dataFile, "utf8"));
    if (!raw || typeof raw !== "object") return emptyStore();
    return {
      schemaVersion: 2,
      langMode: raw.langMode === "zh" ? "zh" : "mixed",
      genEngine: ALLOWED_ENGINES.has(raw.genEngine) ? raw.genEngine : "gemini-4-hydrogen-low",
      useContext: typeof raw.useContext === "boolean" ? raw.useContext : true,
      favorites: Array.isArray(raw.favorites) ? [...new Set(raw.favorites.map(String))] : [],
      customCards: Array.isArray(raw.customCards) ? raw.customCards : [],
      overrides: raw.overrides && typeof raw.overrides === "object" && !Array.isArray(raw.overrides) ? raw.overrides : {},
      deletedBuiltins: Array.isArray(raw.deletedBuiltins) ? [...new Set(raw.deletedBuiltins.map(String))] : [],
      history: Array.isArray(raw.history) ? raw.history.slice(0, MAX_HISTORY) : [],
    };
  } catch {
    return emptyStore();
  }
}

function saveStore(store) {
  const dataFile = getDataFile();
  fs.mkdirSync(path.dirname(dataFile), { recursive: true });
  const tmp = `${dataFile}.tmp.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
  fs.renameSync(tmp, dataFile);
}

export function evaluatePromptPower(text) {
  const s = String(text || "").trim();
  if (!s) {
    return {
      score: 0,
      grade: "空",
      dimensions: { ambition: false, antiShortcut: false, safetyRope: false, empirical: false, vocabulary: false },
      missing: ["ambition", "antiShortcut", "safetyRope", "empirical", "vocabulary"],
    };
  }

  const ambition =
    /(100\s*x|10\s*x|100\s*倍|10\s*倍|数量级|order[- ]of[- ]magnitude|一半|50\s*%|80\s*%|90\s*%|8\s*[-–~到]\s*12|零配置|zero[- ]config|zero manual configuration|delete half|property[- ]based|property test|性质测试|first[- ]principles|第一性原理|built from scratch today|从零设计|从零重新|under 5 minutes|5\s*分钟|autonomous|无人值守|过夜|swarm\s+it|蜂群|top 5 corners|5\s*个阴险角落|at least 3|至少.*3\s*[处个])/i.test(s);

  const antiShortcut =
    /(禁.*套缓存|不许.*套.*缓存|no lazy caching|naive cache|禁止表面微调|禁止.*小修小补|严禁创可贴|quick fixes.*considered harmful|band-?aids?|vacuously true|空真|先红后绿|修前必红|fail(?:s)? on the pre-fix|fail when.*broken|旧逻辑上.*挂掉|禁止.*丑陋补丁|ugly hacks|stop overcooking|反过度工程|过度烹饪|剥离.*滤镜|defensive bias|untrusted contractor|不准替.*找借口|不要.*折中|without a risky big-bang rewrite|不搞推倒重来|zero tolerance for bland|零容忍四平八稳|zero guessing|严禁凭印象瞎猜|skip vanity|拒写凑覆盖率|never read documentation|永远不看文档|routine implementation details autonomously|常规细节.*自主|speculative.*abstractions|以防万一.*过度抽象|no swallowed errors|吞异常|bloated wrapper|换汤不换药|reject generic template|拒绝廉价模板)/i.test(s);

  const safetyRope =
    /(底线|安全绳|safety rope|hard baselines?|don't touch.*test|no deleting.*test|严禁.*删.*测试|严禁碰现有测试|所有现有测试|existing test|契约|协议格式|without breaking|不破坏|功能.*不减|不删减|rollback|回滚|可删减清单|deletion plan|deletion checklist|不污染主分支)/i.test(s);

  const empirical =
    /(empirical|实证|实测|前后.*对比|before\s*\/\s*after|基准|benchmark|counterexample|反例|可复现|reproducible|prove it with numbers|数字证明|耗时占比|通过率|decision log|决策.*日志)/i.test(s);

  const vocabulary =
    /(invariant|不变量|property[- ]based|property test|性质测试|idempoten|幂等|linearizab|线性一致|deadlock|死锁|liveness|活性|optimistic ui|乐观\s*ui|perceived latency|感知延迟|progressive disclosure|渐进式披露|information scent|信息气味|graceful degradation|优雅降级|hitstop|打击停顿|coyote time|土狼时间|impact frame|global illumination|poka[- ]yoke|pit of success|防呆|ablation|消融|worktree|subagent|disjoint|无冲突|principal engineer|首席工程师|reframe|sharpen|complexity|复杂度|o\(n|p0|occam|奥卡姆|stdlib|标准库|blast radius|影响范围)/i.test(s);

  const weights = { ambition: 25, antiShortcut: 20, safetyRope: 20, empirical: 25, vocabulary: 10 };
  const dimensions = { ambition, antiShortcut, safetyRope, empirical, vocabulary };
  let score = 0;
  const missing = [];
  for (const [k, ok] of Object.entries(dimensions)) {
    if (ok) score += weights[k];
    else missing.push(k);
  }

  let grade = "平庸指令";
  if (score >= 90) grade = "满血神咒";
  else if (score >= 70) grade = "硬核实证";
  else if (score >= 45) grade = "初具野心";

  return { score, grade, dimensions, missing };
}

export function buildState() {
  const store = readStore();
  const defaults = readDefaults();
  const favSet = new Set(store.favorites);
  const deletedSet = new Set(store.deletedBuiltins);
  const cards = [];

  for (const d of defaults) {
    if (!d || !d.id || deletedSet.has(d.id)) continue;
    const ov = store.overrides[d.id];
    const merged = ov
      ? {
          ...d,
          ...ov,
          id: d.id,
          tags: Array.isArray(ov.tags) ? ov.tags : (d.tags || []),
          source: ov.source || d.source || "@poteto",
          builtin: true,
          isEdited: true,
        }
      : { ...d, source: d.source || "@poteto", builtin: true, isEdited: false };
    merged.isFavorite = favSet.has(merged.id);
    merged.isCustom = false;
    cards.push(merged);
  }

  for (const c of store.customCards) {
    if (!c || !c.id) continue;
    cards.push({
      ...c,
      tags: Array.isArray(c.tags) ? c.tags : [],
      source: c.source || "自定义",
      builtin: false,
      isCustom: true,
      isEdited: false,
      isFavorite: favSet.has(c.id),
    });
  }

  return {
    ok: true,
    langMode: store.langMode,
    genEngine: store.genEngine,
    useContext: store.useContext,
    favorites: store.favorites,
    history: store.history || [],
    cards,
  };
}

function parseTagsField(rawTags) {
  if (rawTags === undefined || rawTags === null) return undefined;
  if (Array.isArray(rawTags)) {
    return rawTags.map((t) => String(t).trim()).filter(Boolean);
  }
  const str = String(rawTags).trim();
  if (!str) return [];
  return str
    .split(/[,，、\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

function normalizeCardInput(body) {
  const b = body && typeof body === "object" ? body : {};
  const title = String(b.title || "").trim();
  const category = String(b.category || "自定义").trim() || "自定义";
  const scene = String(b.scene || "").trim();
  const source = b.source !== undefined ? String(b.source || "").trim() : undefined;
  const promptMixed = String(b.promptMixed || "").trim();
  const promptZh = String(b.promptZh || "").trim();
  const tags = parseTagsField(b.tags);
  return {
    id: b.id ? String(b.id).trim() : "",
    title,
    category,
    scene,
    source,
    tags,
    promptMixed: promptMixed || promptZh,
    promptZh: promptZh || promptMixed,
  };
}

export function handleSaveCard(body) {
  const input = normalizeCardInput(body);
  if (!input.title || (!input.promptMixed && !input.promptZh)) {
    return { ok: false, error: "标题和提示词内容不能为空" };
  }
  const store = readStore();
  const defaults = readDefaults();
  const builtinOrig = defaults.find((d) => d.id === input.id);

  if (input.id && builtinOrig) {
    const prevOv = store.overrides[input.id] || {};
    const preservedTags = input.tags !== undefined ? input.tags : (prevOv.tags || builtinOrig.tags || []);
    const preservedSource = input.source || prevOv.source || builtinOrig.source || "@poteto";
    store.overrides[input.id] = {
      title: input.title,
      category: input.category,
      scene: input.scene,
      source: preservedSource,
      tags: preservedTags,
      promptMixed: input.promptMixed,
      promptZh: input.promptZh,
    };
    store.deletedBuiltins = store.deletedBuiltins.filter((x) => x !== input.id);
  } else if (input.id) {
    const idx = store.customCards.findIndex((c) => c.id === input.id);
    const existing = idx >= 0 ? store.customCards[idx] : null;
    const card = {
      id: input.id,
      title: input.title,
      category: input.category,
      scene: input.scene,
      source: input.source || (existing && existing.source) || "自定义",
      tags: input.tags !== undefined ? input.tags : ((existing && existing.tags) || []),
      promptMixed: input.promptMixed,
      promptZh: input.promptZh,
      builtin: false,
    };
    if (idx >= 0) store.customCards[idx] = card;
    else store.customCards.unshift(card);
  } else {
    const newId = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    store.customCards.unshift({
      id: newId,
      title: input.title,
      category: input.category,
      scene: input.scene,
      source: input.source || "自定义",
      tags: input.tags !== undefined ? input.tags : [],
      promptMixed: input.promptMixed,
      promptZh: input.promptZh,
      builtin: false,
    });
  }

  saveStore(store);
  return buildState();
}

export function handleDeleteCard(body) {
  const id = String((body && body.id) || "").trim();
  const action = String((body && body.action) || "delete").trim();
  if (!id) return { ok: false, error: "缺少卡片 id" };

  const store = readStore();
  const defaults = readDefaults();
  const isBuiltinId = defaults.some((d) => d.id === id);

  if (isBuiltinId) {
    if (action === "reset") {
      delete store.overrides[id];
      store.deletedBuiltins = store.deletedBuiltins.filter((x) => x !== id);
    } else {
      if (!store.deletedBuiltins.includes(id)) store.deletedBuiltins.push(id);
      store.favorites = store.favorites.filter((x) => x !== id);
    }
  } else {
    store.customCards = store.customCards.filter((c) => c.id !== id);
    store.favorites = store.favorites.filter((x) => x !== id);
  }

  saveStore(store);
  return buildState();
}

export function handleToggleFavorite(body) {
  const id = String((body && body.id) || "").trim();
  if (!id) return { ok: false, error: "缺少卡片 id" };
  const store = readStore();
  if (store.favorites.includes(id)) {
    store.favorites = store.favorites.filter((x) => x !== id);
  } else {
    store.favorites.push(id);
  }
  saveStore(store);
  return buildState();
}

export function handlePrefs(body) {
  const b = body && typeof body === "object" ? body : {};
  const store = readStore();
  if (b.langMode === "zh" || b.langMode === "mixed") {
    store.langMode = b.langMode;
  }
  if (ALLOWED_ENGINES.has(b.genEngine)) {
    store.genEngine = b.genEngine;
  }
  if (typeof b.useContext === "boolean") {
    store.useContext = b.useContext;
  }
  saveStore(store);
  return buildState();
}

export function handleResetBuiltins() {
  const store = readStore();
  store.overrides = {};
  store.deletedBuiltins = [];
  saveStore(store);
  return buildState();
}

export function handleClearHistory() {
  const store = readStore();
  store.history = [];
  saveStore(store);
  return buildState();
}

export function handleExportBackup() {
  const store = readStore();
  return {
    ok: true,
    exportedAt: new Date().toISOString(),
    backup: store,
  };
}

export function handleImportBackup(body) {
  const b = body && typeof body === "object" ? body : {};
  const raw = b.backup !== undefined ? b.backup : b;
  const mode = b.mode === "replace" ? "replace" : "merge";

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: "导入失败：不是合法的 JSON 格式" };
    }
  }
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "导入失败：未识别到有效备份数据" };
  }

  const incoming = parsed.backup && typeof parsed.backup === "object" ? parsed.backup : parsed;
  const store = mode === "replace" ? emptyStore() : readStore();
  const defaults = readDefaults();
  const builtinIds = new Set(defaults.map((d) => d.id));

  // Case A: legacy export array of cards (`JSON.stringify(state.cards)`)
  if (Array.isArray(incoming)) {
    for (const item of incoming) {
      if (!item || typeof item !== "object" || !item.title) continue;
      const norm = normalizeCardInput(item);
      if (!norm.promptMixed && !norm.promptZh) continue;
      if (norm.id && builtinIds.has(norm.id)) {
        if (item.isEdited) {
          store.overrides[norm.id] = {
            title: norm.title,
            category: norm.category,
            scene: norm.scene,
            source: norm.source || "@poteto",
            tags: norm.tags || [],
            promptMixed: norm.promptMixed,
            promptZh: norm.promptZh,
          };
        }
      } else {
        const cid = norm.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const card = {
          id: cid,
          title: norm.title,
          category: norm.category,
          scene: norm.scene,
          source: norm.source || "自定义",
          tags: norm.tags || [],
          promptMixed: norm.promptMixed,
          promptZh: norm.promptZh,
          builtin: false,
        };
        const idx = store.customCards.findIndex((c) => c.id === cid);
        if (idx >= 0) store.customCards[idx] = card;
        else store.customCards.push(card);
      }
      if (item.isFavorite && norm.id && !store.favorites.includes(norm.id)) {
        store.favorites.push(norm.id);
      }
    }
    saveStore(store);
    return buildState();
  }

  // Case B: structured store backup object
  if (incoming.langMode === "zh" || incoming.langMode === "mixed") store.langMode = incoming.langMode;
  if (ALLOWED_ENGINES.has(incoming.genEngine)) store.genEngine = incoming.genEngine;
  if (typeof incoming.useContext === "boolean") store.useContext = incoming.useContext;

  if (Array.isArray(incoming.favorites)) {
    const mergedFavs = mode === "replace" ? incoming.favorites : [...store.favorites, ...incoming.favorites];
    store.favorites = [...new Set(mergedFavs.map(String).filter(Boolean))];
  }
  if (incoming.overrides && typeof incoming.overrides === "object" && !Array.isArray(incoming.overrides)) {
    store.overrides = mode === "replace" ? { ...incoming.overrides } : { ...store.overrides, ...incoming.overrides };
  }
  if (Array.isArray(incoming.deletedBuiltins)) {
    const mergedDel = mode === "replace" ? incoming.deletedBuiltins : [...store.deletedBuiltins, ...incoming.deletedBuiltins];
    store.deletedBuiltins = [...new Set(mergedDel.map(String).filter(Boolean))];
  }
  if (Array.isArray(incoming.customCards)) {
    for (const c of incoming.customCards) {
      if (!c || typeof c !== "object" || !c.title) continue;
      const norm = normalizeCardInput(c);
      const cid = norm.id || `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const card = {
        id: cid,
        title: norm.title,
        category: norm.category,
        scene: norm.scene,
        source: norm.source || "自定义",
        tags: norm.tags || [],
        promptMixed: norm.promptMixed,
        promptZh: norm.promptZh,
        builtin: false,
      };
      const idx = store.customCards.findIndex((x) => x.id === cid);
      if (idx >= 0) store.customCards[idx] = card;
      else store.customCards.push(card);
    }
  }
  if (Array.isArray(incoming.history)) {
    const combined = mode === "replace" ? incoming.history : [...incoming.history, ...(store.history || [])];
    store.history = combined.slice(0, MAX_HISTORY);
  }

  saveStore(store);
  return buildState();
}

function recordHistoryEntry(entry) {
  try {
    const store = readStore();
    const filtered = (store.history || []).filter((h) => h && h.rawPrompt !== entry.rawPrompt);
    store.history = [entry, ...filtered].slice(0, MAX_HISTORY);
    saveStore(store);
  } catch {}
}

function buildAiDeepRewrite(rawPrompt) {
  return {
    mixed: `请先不要直接执行下面这个任务，先充当「@poteto × Promptvengers 提示词总架构师」结合当前仓库真实代码做一次深度定制：\n我的原始诉求是：「${rawPrompt}」\n\n请先快速扫描相关文件一两眼（只读不改），然后输出 3 个为当前项目量身定制的可执行提示词版本供我拍板：\n1. **破词穷对齐版**：列出对本项目影响最大的 5–8 个精准领域术语（按改变结果的幅度排序）+ 2–3 条架构路线取舍；\n2. **三段式激进实证版**：设定 10x–100x 量级主目标 + 反向制衡副目标（防堆代码/禁套缓存走捷径）+ 铁底线安全绳（不破坏现有契约、严禁删改测试）+ 同基准前后实测对比表；\n3. **过夜自治/蜂群冲刺版**：明确 Done Means 验收命令、决策日志要求与无冲突并行子任务拆解。\n输出后立刻停下，等我选定编号后再动手。`,
    zh: `请先不要直接执行下面这个任务，先结合当前项目的真实上下文帮我做一次「许愿式提示词深度定制」：\n我的原始诉求是：「${rawPrompt}」\n\n请只读查看相关上下文（严禁修改文件），为我定制 3 个高杠杆执行提示词版本：\n1. **破词穷对齐版**：列出最能改变本题结果上限的 5–8 个行业精准概念（按影响力排序）及 2–3 种实现取舍；\n2. **三段式激进实证版**：量级主目标 + 制衡副目标（禁走表面捷径）+ 铁底线安全绳（不破对外接口、严禁删弱测试）+ 修改前后实测数字对比单；\n3. **无人值守/并行冲刺版**：明确完成定义、决策日志与并行子战线拆解。\n输出这 3 个版本后停下，等我拍板后再执行。`,
  };
}

const SCENE_BLUEPRINTS = [
  {
    match: /过夜|睡觉|跑一夜|自动跑|无人值守|闭环|别问我|自己跑|overnight|going to bed|autonom|unattended|loop until/i,
    scene: "过夜自动驾驶合同",
    category: "自治与蜂群",
    recommended: "autonomous",
    reason: "检测到长周期闭环诉求：已签发「@poteto 过夜自动驾驶合同 + 决策日志 + 卡点止损」",
    terms: ["decision log (决策日志)", "isolated worktree (隔离工作树)", "idempotent checks (幂等验收)", "stop-loss handover (止损交接)"],
    coreMixed:
      "Execute this end-to-end under an autonomous overnight contract—zero hand-holding, zero half-baked placeholders, 100% empirically verified in an isolated branch/worktree.",
    coreZh:
      "按「无人值守自动驾驶合同」在独立分支/工作区（worktree）端到端闭环完成该任务——拒绝半成品占位符，拒绝中途频繁打断，全程以幂等实测绿灯为准。",
    deliverMixed:
      "1. Pre-register explicit 'Done Means' checks (tests, lint, build, and real smoke script) before editing.\n2. Maintain a concise Decision Log recording key trade-offs, rejected paths, and empirical outputs.\n3. Resolve routine implementation details autonomously following repo conventions; only stop if blocked by a genuine external dependency.",
    deliverZh:
      "1. 动手前先明确列出「完成定义（Done Means）」的可执行验收命令清单；\n2. 全程维护一份精炼《决策与实证日志》，记录架构取舍与每轮验证输出，方便我 3 分钟审完；\n3. 常规细节按仓库规范自主决策免打扰；若遇真实外部硬卡点，干净停下并写清复现步骤。",
  },
  {
    match: /并行|蜂群|多\s*agent|子\s*agent|同时做|拆解.*并行|swarm|subagent|zerg|mega cook/i,
    scene: "蜂群并行饱和拆解",
    category: "自治与蜂群",
    recommended: "autonomous",
    reason: "检测到多线并行诉求：已启用「SWARM IT 无冲突分片 + 反过度烹饪 + 端到端合拢实证」",
    terms: ["disjoint file ownership (无冲突文件归属)", "interface contract (接口契约)", "parallel subagents (并行子Agent)", "end-to-end integration (端到端合拢)"],
    coreMixed:
      "SWARM IT. Decompose this objective into disjoint parallel subagent workstreams with crystal-clear file ownership and interface contracts. STOP OVERCOOKING: zero speculative wrapper layers—execute at maximum parallel velocity and integrate cleanly.",
    coreZh:
      "SWARM IT（蜂群并行饱和推进）！将该目标拆解为文件归属无冲突、接口契约清晰的并行子 Agent 战线饱和推进；同时严守反过度工程纪律（STOP OVERCOOKING，禁止自嗨堆砌多余抽象层）。",
    deliverMixed:
      "1. Map out parallel slices (core logic, UI/API, adversarial tests) ensuring zero write-conflict overlap.\n2. Require every slice to pass its own empirical unit check before integration.\n3. Run a full end-to-end integration test suite after merging all slices.",
    deliverZh:
      "1. 先划清各并行子任务的文件边界与输入输出契约，确保零写冲突；\n2. 每个子战线交付时必须附带独立实测验证结果；\n3. 合拢后跑通全链路端到端实证检查，严禁留下接口错位。",
  },
  {
    match: /慢|卡顿?|提速|性能|耗时|延迟|吞吐|帧率|加速|优化速度|渲染慢|导出慢|加载慢|优化.*(?:代码|查询|接口|函数|脚本|算法|sql)|faster|slow|perf|speed|latency|throughput|fps|optimize.*(?:code|query|api|loop)/i,
    scene: "性能极限提速",
    category: "妄想目标",
    recommended: "delusional",
    reason: "检测到性能瓶颈：已启用「100x 量级目标 + 禁套缓存走捷径 + 同基准对比安全绳」",
    terms: ["perceived latency (感知延迟)", "algorithmic complexity (算法复杂度)", "I/O batching (批处理)", "zero-copy (零拷贝)", "optimistic UI (乐观更新)"],
    coreMixed:
      "Make this 100x faster AND cut redundant work/allocations by at least 50%.\nAnti-Shortcut Rule: Do NOT slap a naive cache on the first hotspot or ask for bigger hardware—rethink algorithmic complexity, data structures, I/O batching, concurrency, and redundant call chains.",
    coreZh:
      "把核心耗时压低 100 倍，同时砍掉至少 50% 的冗余计算或无效调用。\n反捷径铁律：不许找第一个热点简单套一层缓存糊弄收工，也不许靠加机器解决——必须从数据结构、算法复杂度、I/O 批处理和调用链结构上动刀。",
    deliverMixed:
      "1. Benchmark first on a fixed reproducible workload to record baseline numbers and stage breakdown.\n2. Re-run the exact same benchmark after each structural change and output a Before/After latency & memory table.\n3. If 100x hits a physical I/O or runtime floor, prove the theoretical floor with numbers and explain where it stops.",
    deliverZh:
      "1. 动手前先用固定输入跑通基准测试，记录总耗时与各阶段占比基线；\n2. 每步结构改造后用完全相同的基准脚本重跑，交出每条热点的前后实测对比表；\n3. 若受物理 I/O 或底层上限限制达不到 100 倍，必须用实测数字指出真实天花板卡在哪里，严禁凑假数字。",
  },
  {
    match: /agents\.md|gemini\.md|skill|cursor\s*rule|规则|提示词.*长|文档.*长|上下文|token|消融|审计|ablation/i,
    scene: "规则与上下文消融审计",
    category: "规则审计",
    recommended: "delusional",
    reason: "检测到规则/Skill 膨胀：推荐「机械规则转代码硬护栏 + 盲测消融淘汰废话」",
    terms: ["context window ROI (上下文性价比)", "blinded ablation eval (盲测消融评估)", "mechanically enforceable (可机械强制)", "irreducible judgment (不可约判断)"],
    coreMixed:
      "Cut unstructured agent-facing prose by 50%–80% via a ruthless ablation audit: convert mechanically enforceable rules into executable checks/tests/lints, ban band-aid prose reminders, and keep only irreducible high-leverage judgment calls.",
    coreZh:
      "通过消融审计将给 AI 看的非结构化规则与文档精简 50%–80%：凡能用代码机械检查的条款全部转成自动化测试或校验脚本并删掉文字，严禁创可贴式口头提醒，只保留不可替代的高价值判断准则。",
    deliverMixed:
      "1. Inventory every rule/doc file with byte counts and classify claims into: Restates code (delete), Mechanically enforceable (codify & delete prose), Irreducible judgment (keep concise).\n2. Compare slim vs. bloated instructions empirically on 1–2 real tasks and drop anything that fails to earn its tokens.",
    deliverZh:
      "1. 盘点所有规则/文档字节数并按「复述常识（删）/ 可机械校验（转脚本后删字）/ 核心判断（极简保留）」三分法清理；\n2. 在 1–2 个真实代表任务上实测对比精简前后效果，不能证明自身上下文价值的句子全部砍掉。",
  },
  {
    match: /依赖|第三方库|包太多|node_modules|bundle.*大|体积大|黑盒|标准库|stdlib|dependency|dependencies|bloat/i,
    scene: "去黑盒依赖与极简核心",
    category: "妄想目标",
    recommended: "delusional",
    reason: "检测到依赖膨胀诉求：推荐「剥离第三方黑盒库 + 纯标准库重写 + 奥卡姆剃刀对比」",
    terms: ["zero-dependency stdlib (零依赖标准库)", "Occam's razor (奥卡姆剃刀)", "supply-chain surface (供应链攻击面)", "bundle footprint (包体积)"],
    coreMixed:
      "Strip 80%–100% of non-essential third-party libraries and rewrite the core path using built-in standard libraries (stdlib)—do NOT swap one bloated wrapper for another, and apply Occam's Razor to solve 90%+ of the problem cleanly.",
    coreZh:
      "剥离 80%–100% 非必要的第三方黑盒依赖，用原生标准库重写核心逻辑（严禁换汤不换药换成另一个重型包装库）；同时用奥卡姆剃刀审视是否存在解决 90%+ 核心诉求的极简方案。",
    deliverMixed:
      "1. List every external dependency being removed and its exact stdlib replacement.\n2. Measure dependency count, install/bundle size, and cold-start latency before vs. after.\n3. Verify 100% behavioral parity across edge cases.",
    deliverZh:
      "1. 列出拟移除的第三方依赖清单及对应的原生标准库实现方案；\n2. 实测对比改造前后的依赖树数量、包体积与冷启动耗时；\n3. 用边界用例实证核心行为 100% 兼容。",
  },
  {
    match: /从零重写|推倒重来|历史包袱|技术债|架构演进|重构架构|大改架构|first\s*principle|tech\s*debt|rewrite|legacy/i,
    scene: "第一性原理渐进重构",
    category: "妄想目标",
    recommended: "delusional",
    reason: "检测到架构与技术债诉求：推荐「第一性原理锚定终态 + 渐进式安全迁移（禁大爆炸停摆）」",
    terms: ["first principles (第一性原理)", "strangler fig pattern (绞杀者渐进替换)", "feature flag (特性开关)", "atomic rollback (原子回滚)"],
    coreMixed:
      "Forget historical baggage: design what this system WOULD look like if built from scratch today and name our single deadliest tech debt. Then get us to that clean target architecture WITHOUT a risky big-bang rewrite.",
    coreZh:
      "忘掉历史包袱：先按第一性原理推演「如果今天从零设计，最优架构长什么样」并直指当前最致命的一处技术债；接着在不搞推倒重来大爆炸的前提下，带我们平滑演进到位。",
    deliverMixed:
      "1. Contrast current architecture vs. clean-slate target (complexity, coupling, failure points).\n2. Execute via small, shippable steps (behind adapters/flags where needed), each with an explicit exit criterion, rollback path, and 100% green test suite.",
    deliverZh:
      "1. 清晰对比当前架构与理想终态的代码耦合度及故障面差异；\n2. 拆分为每步皆可独立运行、带明确退出标准与回滚路径的小步改造，全程保持测试全绿。",
  },
  {
    match: /臃肿|重构|整理|删代码|精简|太乱|冗余|简化|过度抽象|过度设计|overcook|refactor|clean|delete|simplify/i,
    scene: "代码减半与反过度抽象",
    category: "妄想目标",
    recommended: "delusional",
    reason: "检测到代码臃肿/过度工程：已启用「代码是负债：删掉 50% 冗余与过度抽象 + 零功能回退」",
    terms: ["code is liability (代码即负债)", "speculative generality (臆测式过度抽象)", "linear data flow (5分钟线性可读)", "blast radius (影响半径)"],
    coreMixed:
      "Delete half the codebase/module complexity without breaking anything. Tear down dead branches, pass-through indirection, and speculative \"just-in-case\" abstractions until the data flow reads linearly in under 5 minutes.",
    coreZh:
      "在不破坏任何现有功能的前提下，把相关代码量与结构复杂度砍掉一半！拆光死分支、传话筒中间层和“以防万一”的过度抽象，直到核心数据流 5 分钟内可从头到尾线性读懂。",
    deliverMixed:
      "1. Before deleting whole files, present a concise Deletion Checklist with line counts and blast radius.\n2. Keep every existing test, typecheck, lint, and public contract green after each step (no deleting tests to fake LOC!).\n3. Report a before/after LOC table by file/module.",
    deliverZh:
      "1. 删除外部文件前先列出「可删减清单与影响范围」；\n2. 每一步瘦身必须保证现有测试、类型检查与对外接口 100% 全绿（严禁删测试凑行数）；\n3. 交付按文件统计的前后代码行数变化表与行为一致性实证。",
  },
  {
    match: /并发|竞态|死锁|内存泄漏|句柄泄漏|网络抖动|静默失败|压测|压力测试|oom|race\s*condition|deadlock|memory\s*leak|stress|jitter/i,
    scene: "极限压测与静默暗雷狩猎",
    category: "实证与排雷",
    recommended: "redteam",
    reason: "检测到高危稳定性场景：推荐「10x–100x 并发/极端输入/抖动往死里测 + 底层源码核查」",
    terms: ["silent data corruption (静默数据脏损)", "race window (竞态窗口)", "deadlock freedom (无死锁)", "linearizability (线性一致性)", "backpressure (背压)"],
    coreMixed:
      "Go study how the real underlying runtime/API works (zero guessing), then torture-test this code at 10x–100x concurrency load with adversarial extreme payloads, network/I/O jitter, and lifecycle loops to prove deadlock freedom, linearizability, and hunt down at least 3 potential silent corruption or leak paths.",
    coreZh:
      "先查阅底层运行时与依赖的真实机制（严禁凭印象瞎猜），再用 10–100 倍并发竞争、极端恶意输入、网络/I/O 抖动与循环压测往死里测：严格检验无死锁与线性一致性，揪出所有静默算错、状态脏损与内存/句柄泄漏。",
    deliverMixed:
      "1. Write a reproducible stress/race harness that triggers the failure or proves resilience under load.\n2. Show before/after failure rates and memory/handle curves.\n3. Fix root lifecycle/synchronization flaws cleanly without sleepy `setTimeout` hacks.",
    deliverZh:
      "1. 编写可复现的并发/极端边界压测脚本，当场跑出漏洞复现或高负载存活曲线；\n2. 给出修复前后的错误率与内存/资源占用实测对比；\n3. 从同步原语与生命周期根因上干净修复，严禁靠加 `setTimeout` 掩盖竞态。",
  },
  {
    match: /日志|排查难|定位难|监控|告警|可观测|线上排障|p0|on-?call|报错看不懂|observability|logging|telemetry/i,
    scene: "凌晨3点 P0 可观测性重构",
    category: "实证与排雷",
    recommended: "delusional",
    reason: "检测到排障/日志痛点：已套用「@rchen1386 凌晨三点被 P0 叫醒 5 分钟定位根因标准」",
    terms: ["3 AM P0 standard (凌晨3点排障标准)", "structured correlation context (结构化关联上下文)", "blast radius (爆炸半径)", "actionable diagnostics (可行动诊断)"],
    coreMixed:
      "Refactor error handling, structured logs, and diagnostics to the \"woken up at 3:00 AM by a P0 page\" standard: cut mean-time-to-root-cause to under 5 minutes for an engineer who has never read this file. No swallowed errors, no vague catch-all messages, zero secret leaks, and zero log spam.",
    coreZh:
      "按「凌晨三点被线上 P0 警报叫醒」的标准重构错误处理与日志诊断：让从未读过这块代码的接手人只看报错与结构化日志，就能在 5 分钟内精准锁定根因与影响范围（严禁吞异常、严禁“操作失败”式敷衍报错、零敏感信息泄露、零废话刷屏）。",
    deliverMixed:
      "1. Audit every swallowed error, vague message, and missing context ID across failure paths.\n2. Simulate 2–3 realistic failure scenarios and display the exact before/after diagnostic output.",
    deliverZh:
      "1. 全面清查所有吞异常、含糊报错和缺失关键上下文 ID 的失败分支；\n2. 模拟 2–3 种真实故障注入，直接展示改造前后的报错与日志输出对比。",
  },
  {
    match: /单测|单元测试|测试覆盖|覆盖率|写测试|补测试|属性测试|性质测试|unit\s*test|coverage|property\s*test/i,
    scene: "高价值刀刃测试与先红后绿",
    category: "实证与排雷",
    recommended: "delusional",
    reason: "检测到测试建设诉求：拒绝凑覆盖率废话单测，锁定「最易偷偷算错的 5 个角落 + 旧红新绿铁证」",
    terms: ["property-based testing (性质测试)", "vacuously true (空真假测试)", "mutation survival (变异存活检测)", "silent miscalculation (静默算错)"],
    coreMixed:
      "Skip vanity coverage boilerplate. Pinpoint the top 5 corners most likely to silently miscalculate in production AND turn historical bug classes into property tests. Every test MUST provably FAIL when the target invariant is broken and PASS now (zero vacuously true tests).",
    coreZh:
      "拒写凑覆盖率的形式主义废话单测！精准揪出业务逻辑里最容易在线上「偷偷算错」的 5 个阴险角落，并把易复发故障建成性质测试。每条测试都必须实证「植入缺陷/旧逻辑时必红报错，当前正确逻辑下必绿通过」，杜绝永远通过的空真测试。",
    deliverMixed:
      "1. List the 5 high-risk silent-failure corners and the exact invariant each test guards.\n2. Demonstrate Red-then-Green proof (show the test catching a simulated bug/mutation, then passing cleanly).",
    deliverZh:
      "1. 列出锁定的 5 个高危静默算错角落及各自守护的核心不变量；\n2. 给出「先红后绿」实证输出（验证一旦逻辑算错测试能立刻报警拦截，正常代码下全绿通过）。",
  },
  {
    match: /bug|报错|出错|失败|黑屏|乱码|崩|修复|修一下|老是|反复|总是|复发|异常|error|fix|crash|broken|regress/i,
    scene: "根因剿灭与防复发护城河",
    category: "妄想目标",
    recommended: "delusional",
    reason: "检测到 Bug/复发故障：启用「禁用创可贴补丁直击根因 + 旧红新绿性质测试封死复发」",
    terms: ["root-cause invariant (根因不变量)", "quick fixes considered harmful (禁创可贴补丁)", "red-then-green property test (先红后绿性质测试)", "regression moat (防回归护城河)"],
    coreMixed:
      "Quick fixes considered harmful: do NOT paper over the symptom with defensive bands-aids. Trace and fix the architectural root cause cleanly, then turn this entire failure class into an automated property-based regression test that FAILS on the pre-fix code and PASSES now.",
    coreZh:
      "严禁创可贴式小修小补！不准在报错表面套个空判断或吞异常糊弄。请顺藤摸瓜彻底修掉架构或状态根因，并把这类故障模式写成自动化性质测试（Property Test）——必须实证在修复前旧逻辑上稳定挂掉（红）、修复后稳定通过（绿），从机制上封死复发。",
    deliverMixed:
      "1. Reproduce the failure deterministically first and document the exact broken invariant.\n2. Show the new test failing before the fix (or against the old logic) and passing after the fix, with the full existing suite still green.",
    deliverZh:
      "1. 先稳定复现故障，明确指出是哪条底层不变量被破坏；\n2. 交出新增测试「修前必红、修后必绿」以及全量原有测试零回退的真实运行输出。",
  },
  {
    match: /高级|电影感|舒服|好看|质感|打击感|手感|丝滑|说不清|形容|风格|动效|配色|排版|界面|好玩|vibe|feel|aesthetic|ui|ux|animation/i,
    scene: "审美手感破词穷与体验跃迁",
    category: "意图对齐",
    recommended: "align",
    reason: "检测到质感/手感/体验诉求：强烈推荐先用「高杠杆专家黑话词典 + 核心爽点灵魂一问」破除词穷",
    terms: ["information scent (信息气味)", "progressive disclosure (渐进式披露)", "perceived latency (感知延迟)", "optimistic UI (乐观更新)", "hitstop / coyote time (打击停顿/土狼时间)"],
    coreMixed:
      "Reject generic template aesthetics and vague intuition guessing. First answer \"What makes the core interaction loop genuinely satisfying?\", translate my vibe into exact craft/domain vocabulary (e.g., information scent, progressive disclosure, perceived latency, micro-interaction physics), and elevate craft quality 10x without adding visual clutter.",
    coreZh:
      "拒绝廉价模板感与凭空盲猜！先回答灵魂一问：「这个界面/交互真正让人顺手爽快的核心体验点是什么？」把我的感性直觉精准翻译成设计/工程专业术语（如信息气味、渐进式披露、感知延迟、乐观 UI、帧级反馈物理感），在不堆砌杂乱装饰的前提下实现质感与顺滑度的数量级跃迁。",
    deliverMixed:
      "1. Offer 8–10 domain terms ranked by how dramatically each changes what gets built, plus 2–3 distinct craft directions.\n2. Verify responsiveness across narrow/wide viewports, keyboard accessibility, and zero layout shift empirically.",
    deliverZh:
      "1. 列出 8–10 个按「对最终效果改变幅度」排序的专业术语锚点与 2–3 套风格取舍方案；\n2. 落地后在窄屏/宽屏尺寸、键盘交互与零布局抖动上做实测验收。",
  },
  {
    match: /文案|营销|文章|标题|公众号|推文|脚本|写作|润色|seo|转化率|宣传|copywriting|marketing|blog/i,
    scene: "反平庸高穿透内容创作",
    category: "延伸野心",
    recommended: "delusional",
    reason: "检测到内容/SEO/文案诉求：封杀四平八稳的企业正确的废话，逼出高信息气味与锋利洞察",
    terms: ["information scent (高信息气味)", "counter-intuitive hook (反直觉钩子)", "concrete specificity (具象颗粒度)", "zero corporate slop (零正确的废话)"],
    coreMixed:
      "Zero tolerance for bland, corporate AI slop or shallow meta-tag tweaks. Aim for 10x reader retention and conversion: open with a viscerally specific, counter-intuitive hook, pack every paragraph with concrete evidence/numbers/contrasts, and ruthlessly delete every cliché filler sentence.",
    coreZh:
      "零容忍四平八稳、毫无灵魂的 AI 宣传腔与表面改几个标签的敷衍操作！以 10 倍完读率与穿透力为目标：用极其具象的反直觉冲突切入，每一段必须有真实案例、数字对比或锋利判断支撑，把所有套话、空话、连接废话删到一字不剩。",
    deliverMixed:
      "1. Produce 2 radically different angles (e.g., Hard-Data Empirical Breakdown vs. Story-Driven Contrarian Narrative) and let them compete.\n2. Audit sentence-by-sentence: flag and cut any sentence that could appear in a generic template.",
    deliverZh:
      "1. 先独立产出 2 个切入角度截然不同的版本（如「硬核数据实证流」vs「反常识故事冲突流」）同台比拼；\n2. 逐句做去水审计：凡是套到别的文章也成立的万金油废话一律砍掉，保留原意核心事实不造假。",
  },
  {
    match: /检查|审查|排查|隐患|漏洞|边界|稳不稳|靠谱|审一下|pr|code\s*review|edge\s*case|invariant|audit/i,
    scene: "异构首席盲审与反例排雷",
    category: "实证与排雷",
    recommended: "redteam",
    reason: "检测到审查/排雷诉求：已启用「剥离作者辩护滤镜 + Principal Engineer 挑刺 + 隐含不变量反例」",
    terms: ["implicit invariants (隐含不变量)", "adversarial counterexample (对抗反例)", "author bias stripping (剥离作者偏见)", "Principal Engineer bar (首席评审线)"],
    coreMixed:
      "Strip away all author defensive bias—treat this as untrusted contractor code. Audit with a ruthless Principal Engineer bar: surface all implicit invariants, assume the implementation is silently wrong in at least 3 ways, and construct concrete breaking counterexamples.",
    coreZh:
      "彻底剥离写代码者的自我辩护滤镜，把当前实现当成不可信的外部提交代码！用最挑剔的 Principal Engineer 标准逐行挑刺：挖出所有没写明但默认成立的隐含不变量，先假设它至少藏着 3 处静默错误，并构造具体反例当场打穿它。",
    deliverMixed:
      "1. Never say \"looks mostly fine\"—prove each flaw with a concrete input sequence, race scenario, or failing test.\n2. Fix the verified defects at the root cause while keeping existing public behavior and tests green.",
    deliverZh:
      "1. 严禁出现“整体看起来没问题”之类的客套话——每个指出的隐患都必须配具体触发输入或复现脚本；\n2. 从根因上干净修补实证缺陷，同时保证既有对外契约与测试全绿。",
  },
  {
    match: /配置|安装|参数太多|难用|启动|开箱即用|上手|api.*设计|报错.*清楚|防呆|setup|config|cli|sdk|ergonomic/i,
    scene: "零配置与防呆(Poka-Yoke)改造",
    category: "延伸野心",
    recommended: "delusional",
    reason: "检测到易用性/API 诉求：结合「零配置自动推断 + 假设调用方绝不看文档的防呆设计」",
    terms: ["zero-configuration (零配置推断)", "Poka-Yoke / pit of success (防呆设计)", "unrepresentable invalid states (非法状态不可表达)", "first-step actionable error (首步可行动报错)"],
    coreMixed:
      "Make this runnable with ZERO manual configuration (infer or safely default every knob possible) AND redesign the API/CLI assuming callers will NEVER read documentation—make misuse fail loudly at step 1 with a self-explanatory fix command.",
    coreZh:
      "发起「零配置开箱即跑 + 极致防呆（Poka-Yoke）」双重改造：凡能自动探测或给安全默认值的配置项一律免填；同时假设调用方永远不看文档，让任何错误传参或误用在第一步就立刻清晰报错，并直接给出修复示范。",
    deliverMixed:
      "1. List every config knob eliminated or auto-inferred.\n2. Test both a clean zero-config happy path AND 3 common misuse inputs empirically to verify self-healing or crystal-clear error messages.",
    deliverZh:
      "1. 列出被砍掉或改为自动推断的配置项清单；\n2. 实测全新环境零配置一键跑通，并故意传入 3 种常见错误用法，实证首步报错指引清晰准确。",
  },
];

const DEFAULT_BLUEPRINT = {
  scene: "三段式全面跃迁",
  category: "妄想目标",
  recommended: "delusional",
  reason: "已套用 @poteto 黄金三段式：10x–100x 量级野心 + 反捷径制衡 + 铁底线安全绳 + 实证对比交付",
  terms: ["empirical baseline (实证基线)", "implicit invariants (隐含不变量)", "root-cause fix (根因治理)", "Occam's razor (奥卡姆剃刀)", "pit of success (防呆成功路径)"],
  coreMixed:
    "Reject timid 20% incremental tweaks: aim 10x–100x higher on effectiveness/speed while cutting accidental complexity and speculative abstractions by 50%. Quick fixes and band-aids considered harmful—solve the structural root problem.",
  coreZh:
    "拒绝“差不多能用”的 20% 保守微调：以 10–100 倍的效果/效率跃迁为主目标，同时砍掉 50% 非必要的偶然复杂度与过度包装。严禁创可贴式表面敷衍，直接从结构根因上拿出一流方案。",
  deliverMixed:
    "1. Establish a concrete baseline measurement or verification harness before making changes.\n2. Present a clear before/after empirical comparison table (metrics, complexity/LOC, edge cases covered).\n3. Honestly report any hard physical or external ceiling encountered instead of gaming metrics.",
  deliverZh:
    "1. 修改前先建立可复现的基线测量或验证脚本；\n2. 完成后交出清晰的前后实测对比表（核心指标、代码复杂度变化、边界覆盖）；\n3. 若遇真实物理或外部架构边界，诚实交代具体卡点，严禁为了凑指标走歪路。",
};

export function generateDelusionalPromptLocal(rawPrompt) {
  const cleanRaw = String(rawPrompt || "").trim();
  const bp = SCENE_BLUEPRINTS.find((item) => item.match.test(cleanRaw)) || DEFAULT_BLUEPRINT;

  const isVeryShort = cleanRaw.length <= 14 && bp === DEFAULT_BLUEPRINT;
  const recommendedStyle = isVeryShort ? "align" : bp.recommended;
  const reason = isVeryShort
    ? "输入非常简短：建议先发「破词穷对齐版」索取高杠杆专家术语与路线，或直接发「激进三段式」强推上限"
    : bp.reason;

  const delusionalMixed = [
    `【核心诉求】${cleanRaw}`,
    "",
    `【妄想级双目标（@poteto 三段式）】\n${bp.coreMixed}`,
    "",
    "【铁底线安全绳（Safety Rope — 严禁为凑指标越界）】\n- 不删减既有核心业务功能，不破坏对外 API / CLI / 协议格式与历史数据兼容性；\n- 所有现有测试、类型检查与构建必须 100% 绿灯；严禁删除或弱化现有测试（Don't touch the tests）。",
    "",
    `【实证交卷标准（Be Empirical. Prove it with numbers）】\n${bp.deliverMixed}`,
  ].join("\n");

  const delusionalZh = [
    `【核心诉求】${cleanRaw}`,
    "",
    `【妄想级双目标（三段式公式）】\n${bp.coreZh}`,
    "",
    "【铁底线安全绳（绝不能为了凑数字破坏）】\n- 不删减已有业务功能，不破坏对外接口、协议格式与历史数据兼容性；\n- 所有现有测试、类型检查与构建必须 100% 通过，严禁删改或弱化现有测试。",
    "",
    `【实证交卷标准（全程用真实数字证明）】\n${bp.deliverZh}`,
  ].join("\n");

  const alignMixed = [
    `【原始诉求】${cleanRaw}`,
    "",
    "在写任何代码或改文件之前，先帮我完成「破词穷 + 意图锐化」（Do NOT execute edits yet）：",
    "1. **Vocabulary Unlock（词汇即能力）**：I lack the full expert vocabulary—give me 8–12 precision domain terms tailored to this task, ranked by how dramatically each term changes what gets built (with 1-line trade-offs).",
    "2. **Reframe & Options**：把我的口语诉求映射到专业工程坐标系，给出 2–3 套截然不同的实现方案（含最简奥卡姆剃刀方案 vs 结构级跃迁方案）并点明各自死穴；",
    "3. **Sharpen & Safety Rope**：补齐没明说的隐含前提、绝不能碰的底线安全绳，以及可量化的 Empirical 实测验收标准；",
    "4. **In Your Own Words**：用你自己的话复述最终目标与明确不做什么，停下来等我拍板再动手。",
  ].join("\n");

  const alignZh = [
    `【原始诉求】${cleanRaw}`,
    "",
    "在写第一行代码或修改文件前，请先完成「破词穷 + 专家级对齐」（先不要直接动手）：",
    "1. **专家黑话解锁（词汇即能力）**：请针对这件任务列出 8–12 个最关键的领域专家术语，按「用上这个概念会在多大程度上改变最终做出来的东西」从高到低排序，并附一句话解释与取舍；",
    "2. **专业重述与路线对比**：把我的大白话映射到准确专业概念上，给出 2–3 种截然不同的方案（包含一套最土但能解决 90% 问题的极简方案 vs 彻底重构方案）及优劣对比；",
    "3. **补齐底线与实证标准**：补全我没明说的前提约束、绝对不能破坏的安全底线，以及怎样用实测数字证明交付成功；",
    "4. **复述确认**：用你自己的话复述核心目标与明确不做什么，等我选定后再执行。",
  ].join("\n");

  const redteamMixed = [
    `【审查与攻坚对象】${cleanRaw}`,
    "",
    "请切换为「异构盲审首席工程师 + 无情红队攻击者」双重视角（Never review with author defensive bias）：",
    "1. **Find Implicit Invariants**：挖出当前实现/方案里所有“大家默认成立但没写进代码硬约束”的隐含不变量与潜规则；",
    "2. **Assume 3 Silent Failures**：先假设当前路径至少藏着 3 处「不报错但结果偷偷算错、竞态脏数据或资源泄漏」的暗坑，构造极端输入、并发或抖动反例（Counterexamples）并实际跑出铁证；",
    "3. **Root-Cause Fix & Red-Green Moat**：拒绝创可贴补丁（Quick fixes considered harmful），从根因修复问题，并补上在旧逻辑上必挂（红）、新逻辑上必过（绿）的性质测试（禁止 vacuously true 空真测试）。Be empirical.",
  ].join("\n");

  const redteamZh = [
    `【审查与攻坚对象】${cleanRaw}`,
    "",
    "请彻底剥离原作者辩护滤镜，切换为「最挑剔首席工程师 + 无情红队攻击者」视角：",
    "1. **深挖隐含不变量**：找出当前逻辑里所有“大家默认成立但没做硬校验”的隐含假设与潜规则；",
    "2. **假设至少 3 处静默错误**：先假设当前方案至少藏着 3 个「不会报错但结果偷偷算错、并发脏数据或泄漏」的暗坑，主动构造极端边界反例并实际运行跑出复现铁证；",
    "3. **根因修复与先红后绿防线**：严禁套空判断/吞异常等创可贴补丁；从根因干净修好，并补上实证「在旧代码必红报错、新代码必绿通过」的高价值性质测试，同时确保原有测试全绿。",
  ].join("\n");

  const autonomousMixed = [
    `【自治冲刺合同】${cleanRaw}`,
    "",
    "按「@poteto 过夜自动驾驶合同 + SWARM 并行饱和调度」端到端闭环交付：",
    "1. **SWARM Decomposition**：若任务包含多个独立子面（核心实现、界面/接口、极端边界压测），拆分为文件互不冲突的并行子任务（Parallel Subagents）饱和推进；STOP OVERCOOKING——严禁堆砌没人要的炫技抽象层；",
    "2. **Safety Rope & Done Means**：不破坏既有对外契约、严禁删弱现有测试；先定义硬性可执行验收命令（测试 + 构建 + 真实基准/冒烟脚本全绿）并循环迭代直到 100% 达标；",
    "3. **Decision Log & Stop-Loss**：常规技术细节按仓库规范自主拍板免打扰；保留一份简明《Decision & Empirical Log》汇总关键取舍与实测前后数据；若遇无法绕过的外部死卡点，干净停下并输出清晰的止损交接单。",
  ].join("\n");

  const autonomousZh = [
    `【自治冲刺合同】${cleanRaw}`,
    "",
    "按「无人值守自动驾驶合同 + 蜂群并行拆解」端到端闭环跑通：",
    "1. **蜂群并行与反熵增**：将任务拆解为边界清晰、无写冲突的并行子战线全速推进；同时严守反过度工程纪律（禁止堆砌花哨多余的中间抽象层）；",
    "2. **安全绳与完成定义（Done Means）**：严禁破坏既有功能接口与现有测试；先立下可执行的硬验收检查（测试套件 + 构建 + 真实冒烟/对比脚本），自主循环验证直到全部 100% 绿灯；",
    "3. **决策日志与止损交接**：常规细节自主拍板中途免打扰；输出一份精炼《决策与实测验证日志》（含修改前后数字对比）；若遇真实外部硬阻碍，干净停下并写清已排雷路径与卡点交接单。",
  ].join("\n");

  const rawEval = evaluatePromptPower(cleanRaw);
  const newEval = evaluatePromptPower(delusionalMixed);

  return {
    ok: true,
    engineUsed: "local",
    isFallback: false,
    durationMs: 0,
    detectedScene: bp.scene,
    detectedCategory: bp.category,
    recommendedStyle,
    reason,
    suggestedTerms: bp.terms,
    powerReport: {
      beforeScore: rawEval.score,
      beforeGrade: rawEval.grade,
      afterScore: newEval.score,
      afterGrade: newEval.grade,
    },
    variants: {
      delusional: { label: "🔥 激进三段式", mixed: delusionalMixed, zh: delusionalZh },
      align: { label: "🎯 破词穷对齐", mixed: alignMixed, zh: alignZh },
      redteam: { label: "🛡️ 红队反例排雷", mixed: redteamMixed, zh: redteamZh },
      autonomous: { label: "🐝 自治/蜂群冲刺", mixed: autonomousMixed, zh: autonomousZh },
    },
    aiDeepRewrite: buildAiDeepRewrite(cleanRaw),
  };
}

export function resolveAgyExe() {
  if (process.env.AGY_BIN) return process.env.AGY_BIN;
  const home = os.homedir();
  const candidates =
    process.platform === "win32"
      ? [
          path.join(home, "AppData", "Local", "agy", "bin", "agy.exe"),
          path.join(home, "AppData", "Local", "agy", "bin", "agy.EXE"),
          path.join(home, ".local", "bin", "agy.exe"),
        ]
      : [
          path.join(home, ".local", "bin", "agy"),
          path.join(home, ".agy", "bin", "agy"),
          "/opt/antigravity/bin/agy",
          "/opt/homebrew/bin/agy",
          "/usr/local/bin/agy",
        ];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {}
  }
  return "agy";
}

function cleanupEphemeralConversation(conversationId) {
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!conversationId || !addr || !csrf) return;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    fetch(`http://${addr}/product.v1.ConversationService/DeleteConversation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-antigravity-csrf-token": csrf,
      },
      body: JSON.stringify({ conversationId }),
      signal: ctrl.signal,
    })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
  } catch {}
}

export function extractJsonObject(text) {
  const raw = String(text || "").trim();
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {}
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(raw.slice(start, end + 1));
  }
  throw new Error("模型未返回有效 JSON");
}

function isSafeConversationId(id) {
  if (!id || id.length < 6 || id.length > 220) return false;
  if (id.includes("..") || id.includes("\\") || id.startsWith("/")) return false;
  const segments = id.split("/");
  return segments.every((seg) => /^[a-zA-Z0-9._-]{1,128}$/.test(seg));
}

export function readConversationContext(conversationId) {
  const id = String(conversationId || "").trim();
  if (!isSafeConversationId(id)) {
    return { found: false, count: 0, text: "" };
  }
  const home = os.homedir();
  const brainRoots = [
    process.env.ANTIGRAVITY_BRAIN_DIR,
    path.join(home, ".gemini", "antigravity", "brain"),
    path.join(home, ".gemini", "jetski", "brain"),
  ].filter(Boolean);

  let transcriptPath = "";
  for (const root of brainRoots) {
    const candidate = path.resolve(root, ...id.split("/"), ".system_generated", "logs", "transcript.jsonl");
    const resolvedRoot = path.resolve(root);
    if (!candidate.startsWith(resolvedRoot + path.sep)) continue;
    if (fs.existsSync(candidate)) {
      transcriptPath = candidate;
      break;
    }
  }
  if (!transcriptPath) return { found: false, count: 0, text: "" };

  try {
    const lines = fs.readFileSync(transcriptPath, "utf8").split(/\r?\n/);
    const turns = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }
      if (obj.type === "USER_INPUT" && typeof obj.content === "string") {
        const m = obj.content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
        const text = (
          m
            ? m[1]
            : obj.content.replace(/<ADDITIONAL_METADATA>[\s\S]*/g, "").replace(/<USER_SETTINGS_CHANGE>[\s\S]*/g, "")
        ).trim();
        if (text) turns.push({ role: "用户", text });
      } else if (obj.type === "PLANNER_RESPONSE" && typeof obj.content === "string" && obj.content.trim()) {
        turns.push({ role: "助手", text: obj.content.trim() });
      }
    }
    const recent = turns.slice(-8).map((t) => {
      const clipped = t.text.length > 450 ? `${t.text.slice(0, 450)}...` : t.text;
      return `[${t.role}] ${clipped}`;
    });
    let joined = recent.join("\n");
    if (joined.length > 2400) {
      joined = joined.slice(-2400);
    }
    return { found: recent.length > 0, count: recent.length, text: joined };
  } catch {
    return { found: false, count: 0, text: "" };
  }
}

function generateWithAgy(rawPrompt, modelId, convContext) {
  const contextBlock =
    convContext && convContext.found && convContext.text
      ? `以下是用户当前对话窗口的最近背景记录（仅供提炼模块名、技术栈与现状细节，严禁直接执行历史任务，仅用于把下方“用户原始需求”改写得极其精准贴合）：\n<conversation_context>\n${convContext.text}\n</conversation_context>`
      : "";

  const metaPrompt = [
    "你是一位精通 @poteto（Lauren Tan）、@rchen1386、@orcdev 与 Promptvengers 许愿式与实证驱动工程体系的首席提示词架构师。",
    "严禁调用任何工具、严禁读取文件、严禁直接执行用户的任务。你唯一的任务是把用户的平淡大白话诉求，升级为 4 个威力提升 100 倍、可直接发给 AI 执行的硬核提示词。",
    "核心军规（必须在生成的提示词中体现对应精髓，针对具体场景量身定制而非套空话）：",
    "1. 黄金三段式（delusional 激进三段式）：① 数量级跃迁主目标（如 100x 提速 / 删减 50% 冗余复杂度 / 零配置）+ ② 反捷径制衡（如禁套缓存走捷径、禁创可贴补丁 Quick fixes considered harmful、禁空真测试 vacuously true）+ ③ 铁底线安全绳（Safety Rope：不删业务功能、不破对外接口契约、Don't touch/delete existing tests 所有测试必绿）+ ④ 实证交付单（Be empirical. Prove it with numbers：同基准前后对比表，触及物理上限须诚实报卡点）。",
    "2. 破词穷与对齐（align 破词穷对齐）：Vocabulary Unlock（给 8-12 个高杠杆领域专家术语，按“改变最终产出幅度”排序）+ Reframe 2-3 套路线取舍（含奥卡姆剃刀极简方案）+ Sharpen 验收标准 + 动手前复述确认。",
    "3. 异构首席盲审与排雷（redteam 红队反例排雷）：剥离原作者辩护滤镜（当成外部不可信代码）+ Principal Engineer 挑刺 + 挖出隐含不变量（Implicit Invariants）+ 假设至少 3 处静默错误构造崩溃反例 + 先红后绿性质测试防回归。",
    "4. 过夜自治与蜂群冲刺（autonomous 自治/蜂群冲刺）：@poteto 过夜自动驾驶合同（明确可执行 Done Means、保留 Decision Log 决策日志、常规细节免打扰、硬卡点止损交接单）+ SWARM 无冲突并行子任务拆解 + STOP OVERCOOKING 反过度抽象熵增。",
    contextBlock,
    `用户原始需求：「${rawPrompt}」`,
    "同时提取 4-5 个最能拉高本题上限的专业锚点词放入 suggestedTerms（格式如 \"optimistic UI (乐观更新)\"）。",
    "只输出一个合法 JSON 对象（严禁 markdown 代码块包裹，严禁任何额外解释）：",
    '{"detectedScene":"2-7字精准场景名","detectedCategory":"意图对齐|妄想目标|实证与排雷|自治与蜂群|规则审计|延伸野心","recommendedStyle":"delusional|align|redteam|autonomous","reason":"一句话点明推荐理由与切入点","suggestedTerms":["术语1 (中文)","术语2 (中文)"],"variants":{"delusional":{"mixed":"中英高效激进三段式","zh":"纯中文激进三段式"},"align":{"mixed":"中英高效破词穷对齐版","zh":"纯中文破词穷对齐版"},"redteam":{"mixed":"中英高效红队反例排雷版","zh":"纯中文红队反例排雷版"},"autonomous":{"mixed":"中英高效自治蜂群版","zh":"纯中文自治蜂群版"}}}',
  ]
    .filter(Boolean)
    .join("\n");

  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    execFile(
      resolveAgyExe(),
      ["--model", modelId, "--disable-slash-commands", "--output-format", "json", "--print-timeout", "75s", "--print", metaPrompt],
      { cwd: os.tmpdir(), timeout: 85000, maxBuffer: 2 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          return reject(new Error((stderr || err.message || "agy 调用失败").trim()));
        }
        try {
          const outer = JSON.parse(String(stdout || "").trim());
          cleanupEphemeralConversation(outer.conversation_id);
          if (outer.status && outer.status !== "SUCCESS") {
            return reject(new Error(`agy status: ${outer.status}`));
          }
          const parsed = extractJsonObject(outer.response);
          const v = parsed && parsed.variants;
          if (!v || !v.delusional?.mixed || !v.delusional?.zh || !v.align?.mixed || !v.align?.zh || !v.redteam?.mixed || !v.redteam?.zh) {
            return reject(new Error("模型返回字段不完整"));
          }
          const localFallbackAuto = generateDelusionalPromptLocal(rawPrompt).variants.autonomous;
          const autoVar =
            v.autonomous?.mixed && v.autonomous?.zh
              ? { label: "🐝 自治/蜂群冲刺", mixed: String(v.autonomous.mixed), zh: String(v.autonomous.zh) }
              : localFallbackAuto;

          const rec = ["delusional", "align", "redteam", "autonomous"].includes(parsed.recommendedStyle)
            ? parsed.recommendedStyle
            : "delusional";

          const rawEval = evaluatePromptPower(rawPrompt);
          const newEval = evaluatePromptPower(String(v.delusional.mixed));
          const terms = Array.isArray(parsed.suggestedTerms)
            ? parsed.suggestedTerms.map((x) => String(x).trim()).filter(Boolean).slice(0, 6)
            : [];

          resolve({
            ok: true,
            engineUsed: modelId,
            isFallback: false,
            contextUsed: Boolean(convContext && convContext.found),
            contextTurns: (convContext && convContext.count) || 0,
            durationMs: Date.now() - t0,
            detectedScene: String(parsed.detectedScene || "深度定制场景"),
            detectedCategory: String(parsed.detectedCategory || "妄想目标"),
            recommendedStyle: rec,
            reason: String(parsed.reason || "已结合需求完成三段式深度定制"),
            suggestedTerms: terms,
            powerReport: {
              beforeScore: rawEval.score,
              beforeGrade: rawEval.grade,
              afterScore: newEval.score,
              afterGrade: newEval.grade,
            },
            variants: {
              delusional: { label: "🔥 激进三段式", mixed: String(v.delusional.mixed), zh: String(v.delusional.zh) },
              align: { label: "🎯 破词穷对齐", mixed: String(v.align.mixed), zh: String(v.align.zh) },
              redteam: { label: "🛡️ 红队反例排雷", mixed: String(v.redteam.mixed), zh: String(v.redteam.zh) },
              autonomous: autoVar,
            },
            aiDeepRewrite: buildAiDeepRewrite(rawPrompt),
          });
        } catch (e) {
          reject(e);
        }
      }
    );
  });
}

export async function handleGenerate(body) {
  const rawPrompt = String((body && body.rawPrompt) || "").trim();
  if (!rawPrompt) {
    return { ok: false, error: "请先输入一句简单需求或提示词" };
  }
  const store = readStore();
  const engine = body && ALLOWED_ENGINES.has(body.engine) ? body.engine : store.genEngine;
  const useContext = body && typeof body.useContext === "boolean" ? body.useContext : store.useContext;
  const conversationId = String((body && body.conversationId) || "").trim();
  const skipHistory = Boolean(body && body.skipHistory);

  let result;
  if (engine === "local") {
    result = { ...generateDelusionalPromptLocal(rawPrompt), contextUsed: false, contextTurns: 0 };
  } else {
    const convContext =
      useContext && conversationId ? readConversationContext(conversationId) : { found: false, count: 0, text: "" };
    try {
      result = await generateWithAgy(rawPrompt, engine, convContext);
    } catch (err) {
      const fallback = generateDelusionalPromptLocal(rawPrompt);
      result = {
        ...fallback,
        contextUsed: false,
        contextTurns: 0,
        isFallback: true,
        fallbackReason: String((err && err.message) || err).slice(0, 140),
      };
    }
  }

  if (result && result.ok && !skipHistory) {
    recordHistoryEntry({
      id: `hist-${Date.now()}`,
      createdAt: Date.now(),
      rawPrompt,
      engineUsed: result.engineUsed,
      detectedScene: result.detectedScene,
      detectedCategory: result.detectedCategory,
      recommendedStyle: result.recommendedStyle,
      reason: result.reason,
      suggestedTerms: result.suggestedTerms || [],
      powerReport: result.powerReport,
      variants: result.variants,
      aiDeepRewrite: result.aiDeepRewrite,
    });
  }

  return result;
}

function tryParseJson(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    const s = Buffer.from(val).toString("utf8").trim();
    if (!s) return null;
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  }
  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return null;
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  }
  if (typeof val === "object" && !Array.isArray(val) && Object.keys(val).length > 0) {
    return val;
  }
  return null;
}

export async function extractJsonBody(req) {
  if (!req || typeof req !== "object") return {};

  // Branch A: Node HTTP IncomingMessage stream
  if (typeof req.on === "function") {
    const raw = await new Promise((resolve) => {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      req.on("error", () => resolve(""));
    });
    const fromStream = tryParseJson(raw);
    if (fromStream) return fromStream;
    if (typeof req.url === "string" && req.url.includes("?")) {
      try {
        const u = new URL(req.url, "http://127.0.0.1");
        const fromUrl = tryParseJson(u.searchParams.get("payload"));
        if (fromUrl) return fromUrl;
      } catch {}
    }
    return {};
  }

  // Branch B: Antigravity sidecar_sdk passes a flat merged object (searchParams + JSON body)
  const fromPayload = tryParseJson(req.payload);
  if (fromPayload) return fromPayload;

  const fromBody = tryParseJson(req.body) || tryParseJson(req.rawBody) || tryParseJson(req.data);
  if (fromBody) return fromBody;

  if (typeof req.json === "function") {
    try {
      const parsed = tryParseJson(await req.json());
      if (parsed) return parsed;
    } catch {}
  }
  if (typeof req.text === "function") {
    try {
      const parsed = tryParseJson(await req.text());
      if (parsed) return parsed;
    } catch {}
  }
  if (req.query && typeof req.query === "object") {
    const fromQueryPayload = tryParseJson(req.query.payload);
    if (fromQueryPayload) return fromQueryPayload;
    if (Object.keys(req.query).length > 0) return req.query;
  }
  if (!Array.isArray(req) && Object.keys(req).length > 0) {
    return req;
  }
  return {};
}

export function createStandaloneServer() {
  return http.createServer(async (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const sendJson = (code, data) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };

    try {
      if (urlPath === "/preload.js" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store" });
        return res.end("/* standalone preload noop */");
      }
      if (urlPath === "/healthz" && req.method === "GET") return sendJson(200, { ok: true, version: "2.0.0" });
      if (urlPath === "/api/state" && req.method === "GET") return sendJson(200, buildState());
      if (urlPath === "/api/export-backup" && req.method === "GET") return sendJson(200, handleExportBackup());

      const hasQueryPayload = typeof req.url === "string" && req.url.includes("payload=");
      if (req.method === "POST" || (req.method === "GET" && hasQueryPayload)) {
        const body = await extractJsonBody(req);
        if (urlPath === "/api/save-card") return sendJson(200, handleSaveCard(body));
        if (urlPath === "/api/delete-card") return sendJson(200, handleDeleteCard(body));
        if (urlPath === "/api/toggle-favorite") return sendJson(200, handleToggleFavorite(body));
        if (urlPath === "/api/prefs") return sendJson(200, handlePrefs(body));
        if (urlPath === "/api/reset-builtins") return sendJson(200, handleResetBuiltins());
        if (urlPath === "/api/clear-history") return sendJson(200, handleClearHistory());
        if (urlPath === "/api/import-backup") return sendJson(200, handleImportBackup(body));
        if (urlPath === "/api/evaluate") return sendJson(200, { ok: true, ...evaluatePromptPower(body.text || "") });
        if (urlPath === "/api/generate") return sendJson(200, await handleGenerate(body));
      }

      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(readHtml());
    } catch (err) {
      sendJson(500, { ok: false, error: String((err && err.message) || err) });
    }
  });
}

async function start() {
  if (process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN && process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    const { SidecarApp } = await import("sidecar_sdk");
    const app = new SidecarApp();
    app.page("/", () => readHtml());
    app.api("/healthz", () => ({ ok: true, version: "2.0.0" }), "GET");
    app.api("/api/state", () => buildState(), "GET");
    app.api("/api/export-backup", () => handleExportBackup(), "GET");
    app.api("/api/save-card", async (req) => handleSaveCard(await extractJsonBody(req)), "POST");
    app.api("/api/delete-card", async (req) => handleDeleteCard(await extractJsonBody(req)), "POST");
    app.api("/api/toggle-favorite", async (req) => handleToggleFavorite(await extractJsonBody(req)), "POST");
    app.api("/api/prefs", async (req) => handlePrefs(await extractJsonBody(req)), "POST");
    app.api("/api/reset-builtins", () => handleResetBuiltins(), "POST");
    app.api("/api/clear-history", () => handleClearHistory(), "POST");
    app.api("/api/import-backup", async (req) => handleImportBackup(await extractJsonBody(req)), "POST");
    app.api("/api/evaluate", async (req) => ({ ok: true, ...evaluatePromptPower((await extractJsonBody(req)).text || "") }), "POST");
    app.api("/api/generate", async (req) => handleGenerate(await extractJsonBody(req)), "POST");
    await app.run();
    return;
  }

  if (process.env.PROMPT_PANEL_STANDALONE !== "1") {
    console.error("[prompt-panel] Antigravity sidecar_sdk environment not detected. Set PROMPT_PANEL_STANDALONE=1 for local debugging.");
    process.exit(1);
  }

  const PORT = Number(process.env.PORT || 18932);
  const server = createStandaloneServer();
  server.listen(PORT, "127.0.0.1", () => {
    console.log("Prompt Panel standalone v2.0.0 listening on http://127.0.0.1:" + PORT);
  });
}

const isDirectMain =
  process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isDirectMain) {
  start();
}
