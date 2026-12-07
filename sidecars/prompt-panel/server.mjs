import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";

const ALLOWED_ENGINES = new Set(["gemini-4-hydrogen-low", "gemini-4-neon-low", "gemini-4-carbon-low", "claude-sonnet-5-5-low", "local"]);

const HTML_PATH = new URL("./index.html", import.meta.url);
const DEFAULTS_PATH = new URL("./default-prompts.json", import.meta.url);
const DATA_FILE = process.env.PROMPT_PANEL_DATA_FILE || path.join(os.homedir(), ".ai-shared", "prompt-panel-data.json");

function readHtml() {
  return fs.readFileSync(HTML_PATH, "utf8");
}

function readDefaults() {
  try {
    const raw = JSON.parse(fs.readFileSync(DEFAULTS_PATH, "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function emptyStore() {
  return {
    schemaVersion: 1,
    langMode: "mixed",
    genEngine: "gemini-4-hydrogen-low",
    useContext: true,
    favorites: [],
    customCards: [],
    overrides: {},
    deletedBuiltins: [],
  };
}

function readStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return emptyStore();
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!raw || typeof raw !== "object") return emptyStore();
    return {
      schemaVersion: 1,
      langMode: raw.langMode === "zh" ? "zh" : "mixed",
      genEngine: ALLOWED_ENGINES.has(raw.genEngine) ? raw.genEngine : "gemini-4-hydrogen-low",
      useContext: typeof raw.useContext === "boolean" ? raw.useContext : true,
      favorites: Array.isArray(raw.favorites) ? raw.favorites.map(String) : [],
      customCards: Array.isArray(raw.customCards) ? raw.customCards : [],
      overrides: raw.overrides && typeof raw.overrides === "object" ? raw.overrides : {},
      deletedBuiltins: Array.isArray(raw.deletedBuiltins) ? raw.deletedBuiltins.map(String) : [],
    };
  } catch {
    return emptyStore();
  }
}

function saveStore(store) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  const tmp = `${DATA_FILE}.tmp.${process.pid}.${Date.now()}`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
  fs.renameSync(tmp, DATA_FILE);
}

function buildState() {
  const store = readStore();
  const defaults = readDefaults();
  const favSet = new Set(store.favorites);
  const deletedSet = new Set(store.deletedBuiltins);
  const cards = [];

  for (const d of defaults) {
    if (!d || !d.id || deletedSet.has(d.id)) continue;
    const ov = store.overrides[d.id];
    const merged = ov ? { ...d, ...ov, id: d.id, builtin: true, isEdited: true } : { ...d, builtin: true, isEdited: false };
    merged.isFavorite = favSet.has(merged.id);
    merged.isCustom = false;
    cards.push(merged);
  }

  for (const c of store.customCards) {
    if (!c || !c.id) continue;
    cards.push({
      ...c,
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
    cards,
  };
}

function normalizeCardInput(body) {
  const title = String(body.title || "").trim();
  const category = String(body.category || "自定义").trim() || "自定义";
  const scene = String(body.scene || "").trim();
  const promptMixed = String(body.promptMixed || "").trim();
  const promptZh = String(body.promptZh || "").trim();
  const tags = Array.isArray(body.tags)
    ? body.tags.map((t) => String(t).trim()).filter(Boolean)
    : String(body.tags || "")
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
  return {
    id: body.id ? String(body.id).trim() : "",
    title,
    category,
    scene,
    tags,
    promptMixed: promptMixed || promptZh,
    promptZh: promptZh || promptMixed,
  };
}

function handleSaveCard(body) {
  const input = normalizeCardInput(body);
  if (!input.title || (!input.promptMixed && !input.promptZh)) {
    return { ok: false, error: "标题和提示词内容不能为空" };
  }
  const store = readStore();
  const defaults = readDefaults();
  const isBuiltinId = defaults.some((d) => d.id === input.id);

  if (input.id && isBuiltinId) {
    store.overrides[input.id] = {
      title: input.title,
      category: input.category,
      scene: input.scene,
      tags: input.tags,
      promptMixed: input.promptMixed,
      promptZh: input.promptZh,
    };
    store.deletedBuiltins = store.deletedBuiltins.filter((x) => x !== input.id);
  } else if (input.id) {
    const idx = store.customCards.findIndex((c) => c.id === input.id);
    const card = {
      id: input.id,
      title: input.title,
      category: input.category,
      scene: input.scene,
      tags: input.tags,
      promptMixed: input.promptMixed,
      promptZh: input.promptZh,
      builtin: false,
    };
    if (idx >= 0) store.customCards[idx] = card;
    else store.customCards.unshift(card);
  } else {
    const newId = `custom-${Date.now()}`;
    store.customCards.unshift({
      id: newId,
      title: input.title,
      category: input.category,
      scene: input.scene,
      tags: input.tags,
      promptMixed: input.promptMixed,
      promptZh: input.promptZh,
      builtin: false,
    });
  }

  saveStore(store);
  return buildState();
}

function handleDeleteCard(body) {
  const id = String(body.id || "").trim();
  const action = String(body.action || "delete").trim();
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

function handleToggleFavorite(body) {
  const id = String(body.id || "").trim();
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

function handlePrefs(body) {
  const store = readStore();
  if (body.langMode === "zh" || body.langMode === "mixed") {
    store.langMode = body.langMode;
  }
  if (ALLOWED_ENGINES.has(body.genEngine)) {
    store.genEngine = body.genEngine;
  }
  if (typeof body.useContext === "boolean") {
    store.useContext = body.useContext;
  }
  saveStore(store);
  return buildState();
}

function handleResetBuiltins() {
  const store = readStore();
  store.overrides = {};
  store.deletedBuiltins = [];
  saveStore(store);
  return buildState();
}

function buildAiDeepRewrite(rawPrompt) {
  return {
    mixed: `请先不要直接执行下面这个任务，先帮我做一次「@poteto 许愿式提示词改写」：\n我的大白话需求是：「${rawPrompt}」\n\n请你结合当前项目上下文，帮我改写成 2 个可直接执行的升级版提示词：\n1. **意图对齐版**（Reframe + Sharpen + In Your Own Words）；\n2. **妄想级实证版**（设定数量级跃迁目标 + Be empirical 验收标准 + 防止丑陋补丁）。\n输出这两个版本后停下来，等我拍板再动手。`,
    zh: `请先不要直接执行下面这个任务，先帮我做一次「许愿式提示词深度改写」：\n我的大白话需求是：「${rawPrompt}」\n\n请你结合当前项目上下文，帮我改写成 2 个可直接执行的升级版提示词：\n1. **意图对齐版**（重述校准 + 补齐验收标准 + 复述确认）；\n2. **妄想级实证版**（设定高野心目标 + 实测对比要求 + 保持结构干净）。\n输出这两个版本后停下来，等我选定后再动手。`
  };
}

function generateDelusionalPromptLocal(rawPrompt) {

  let detectedScene = "通用复杂任务";
  let detectedCategory = "妄想目标";
  let recommendedStyle = rawPrompt.length <= 16 ? "align" : "delusional";
  let reason = rawPrompt.length <= 16
    ? "输入较简短，建议先用「先对齐再动手版」校准预期，再切激进执行"
    : "已自动套用「妄想级目标 + 实证交卷」结构";
  let ambitiousMixed = `Delete unnecessary complexity, aim 10x–100x higher on quality/speed, and prove empirically that the result beats the baseline.`;
  let ambitiousZh = `不要做不痛不痒的小修小补，直接追求数量级的体验或效率跃迁，并用实测结果证明最终效果远超基线。`;

  if (/慢|卡顿?|提速|性能|耗时|加速|优化速度|渲染慢|导出慢|faster|slow|perf|speed|latency/i.test(rawPrompt)) {
    detectedScene = "性能提速";
    detectedCategory = "妄想目标";
    recommendedStyle = "delusional";
    reason = "检测到性能/耗时诉求，推荐用 100x 妄想目标逼出结构级优化";
    ambitiousMixed = `Make this 100x faster. Be empirical.\n先实测当前完整耗时与各阶段占比；禁止表面微调，直接找数量级提速的结构性方案（缓存、并行、算法或删冗余）。改完用同一份输入重跑计时，给出前后对比表并证明输出质量未降。`;
    ambitiousZh = `把这个流程提速 100 倍，全程讲实证。\n先实测当前完整耗时与各阶段占比；不要做不痛不痒的小微调，直接寻找能带来数量级提速的结构性方案。改完用同一份输入重跑计时，给出前后对比表并证明结果质量没有下降。`;
  } else if (/agents\.md|gemini\.md|skill|cursor\s*rule|规则|提示词.*长|文档.*长|上下文|token|消融|审计/i.test(rawPrompt)) {
    detectedScene = "规则与文档审计";
    detectedCategory = "规则审计";
    recommendedStyle = "delusional";
    reason = "检测到规则/文档瘦身诉求，推荐转成硬护栏并做消融实测";
    ambitiousMixed = `Audit all agent-facing text and replace as much as possible with executable checks, types, or tests. Prove empirically what earns its context window.\n把每条规则分成三类：复述常识（删）、可机械检查（转自动校验后删文字）、不可替代的判断（极简保留）。挑 1–2 个真实任务实测对比“精简版 vs 原版”，没带来明显提升的句子全部删掉。`;
    ambitiousZh = `全面审计给 AI 看的规则与文档，能转成自动校验/测试的条款全部转成硬护栏并删掉文字。挑 1–2 个真实任务实测对比“精简版 vs 原版”，没有带来可观察提升的句子全部删掉。`;
  } else if (/臃肿|重构|整理|删|精简|太乱|冗余|依赖|简化|refactor|clean|bloat|delete|simplify/i.test(rawPrompt)) {
    detectedScene = "代码与架构瘦身";
    detectedCategory = "妄想目标";
    recommendedStyle = "delusional";
    reason = "检测到臃肿/重构诉求，推荐「删一半代码 + 清单确认 + 实证一致」";
    ambitiousMixed = `Delete half the codebase without breaking anything. Prove empirically that nothing broke.\n先不要直接删文件：先列出一份“可删减清单”（重复逻辑、死分支、过度封装、冗余配置），说明影响范围等我确认后再执行瘦身，并用真实输入输出对比证明核心功能 100% 一致。`;
    ambitiousZh = `在不破坏任何现有功能的前提下，尝试删掉一半代码，并用实证证明没有改坏任何东西。\n先不要直接删文件：请先列出一份“可删减清单”（重复轮子、死分支、过度封装、多余配置），等我确认后再执行，并用真实输入输出对比证明核心功能完全一致。`;
  } else if (/bug|报错|出错|失败|黑屏|乱码|崩|修复|修一下|老是|反复|总是|复发|error|fix|crash|broken/i.test(rawPrompt)) {
    detectedScene = "根治复发 Bug";
    detectedCategory = "妄想目标";
    recommendedStyle = "delusional";
    reason = "检测到排错/防复发诉求，推荐把故障模式沉淀为自动化性质测试";
    ambitiousMixed = `Fix the root cause and turn this failure mode into a property test / automated check so it is mechanically impossible to regress silently. Be empirical.\n不要只在文档里加口头提醒；找出触发这类错误的边界输入写成自动校验，并实证证明：修之前会稳定报警，修之后稳定通过。`;
    ambitiousZh = `彻底根治根因，并把这类故障模式变成自动化性质测试或校验脚本，从机制上杜绝静默复发。\n不要只在文档里写“以后注意”；请实证证明：修复前能稳定拦截报错，修复后能稳定通过。`;
  } else if (/高级|电影感|舒服|好看|质感|说不清|形容|风格|动效|配色|排版|不知道怎么|想要一种|感觉|vibe|feel|aesthetic|style/i.test(rawPrompt)) {
    detectedScene = "模糊需求校准";
    detectedCategory = "意图对齐";
    recommendedStyle = "align";
    reason = "检测到风格/手感类模糊描述，强烈推荐先用专业术语对齐再动手";
    ambitiousMixed = `I lack the vocabulary to describe what I want. Reframe my intuition into proper domain terminology, list 2–3 distinct directions with trade-offs, and sharpen this into empirical acceptance criteria before making any edits.`;
    ambitiousZh = `我缺少专业词汇来准确描述想要的效果。请先充当翻译官，把我的直觉映射到行业准确概念上，给出 2–3 种方向及取舍，并锐化成可实测的验收标准，等我选定后再动手。`;
  } else if (/检查|审查|排查|隐患|漏洞|边界|稳不稳|靠谱|review|edge\s*case|invariant/i.test(rawPrompt)) {
    detectedScene = "隐含暗坑排查";
    detectedCategory = "实证与排雷";
    recommendedStyle = "redteam";
    reason = "检测到审查/排雷诉求，推荐用红队反例模式主动打穿隐含假设";
    ambitiousMixed = `Find all implicit invariants and assume this implementation is silently wrong in at least 3 ways. Act as an adversary and find concrete counterexamples, proving each failure empirically.`;
    ambitiousZh = `找出所有没明说但默认成立的隐含前提，并假设当前方案至少藏着 3 个不会报错但结果不对的暗坑。请你扮演攻击者找出具体反例，并逐个跑出实证。`;
  } else if (/配置|安装|参数太多|难用|启动|开箱即用|上手|setup|config/i.test(rawPrompt)) {
    detectedScene = "零配置极简改造";
    detectedCategory = "延伸野心";
    recommendedStyle = "delusional";
    reason = "检测到易用性/配置复杂诉求，推荐挑战「零配置开箱即用」";
    ambitiousMixed = `Make this runnable with zero configuration and zero manual setup steps—if any setting can be safely inferred, delete the config option. Prove empirically on a clean run.`;
    ambitiousZh = `改造成“零配置、零手工准备”就能直接跑通——凡是能安全自动推断的设置项全部砍掉，并在干净环境下实测跑通证明。`;
  }

  const alignMixed = `【原始需求】${rawPrompt}\n\n在写代码或改文件前，请先完成意图对齐：\n1. I lack the vocabulary to describe what I want — 若我的表述含糊，请先用领域准确术语重述（Reframe），给出 2–3 种可行方向及取舍；\n2. Sharpen：补齐我没明说但必须考虑的前提约束、边界条件与可实测的验收标准；\n3. In your own words：用你自己的话复述最终目标、核心问题与明确不做什么，等我确认后再动手。`;
  const alignZh = `【原始需求】${rawPrompt}\n\n在写代码或改文件前，请先完成意图对齐：\n1. 如果我的表述含糊或缺少专业词汇，请先用行业准确概念重述，给出 2–3 种可行方向及各自取舍；\n2. 补齐我没明说但必须考虑的前提约束、边界条件与可实测的验收标准；\n3. 用你自己的话复述最终目标、核心问题与明确不做什么，等我确认后再动手。`;

  const redteamMixed = `【原始需求】${rawPrompt}\n\nAssume this current approach/implementation is silently wrong in at least 3 ways, and find all implicit invariants. Act as an adversary: construct concrete inputs or edge cases that break it, and prove each finding empirically.\n不要只说“看起来没问题”，给出可复现的反例或实测证据；修补时保持结构干净，禁止堆砌丑陋补丁。`;
  const redteamZh = `【原始需求】${rawPrompt}\n\n先假设当前方案至少藏着 3 个不会报错但结果不对的暗坑，并找出所有“没明说但默认成立”的隐含前提。请你扮演攻击者构造能打穿它的具体反例，并逐个跑出实证；不要只说“看起来没问题”，同时保持结构干净，禁止堆砌丑陋补丁。`;

  const delusionalMixed = `【目标】${rawPrompt}\n\n${ambitiousMixed}\n\nBe empirical. Prove empirically with before/after measurements or concrete verification, and keep the architecture clean.`;
  const delusionalZh = `【目标】${rawPrompt}\n\n${ambitiousZh}\n\n全程讲实证，必须给出修改前后的实测对比数据或可复现验证结果，并保持结构干净简洁。`;

  const aiDeepRewrite = buildAiDeepRewrite(rawPrompt);

  return {
    ok: true,
    engineUsed: "local",
    isFallback: false,
    durationMs: 0,
    detectedScene,
    detectedCategory,
    recommendedStyle,
    reason,
    variants: {
      delusional: { label: "激进实证版", mixed: delusionalMixed, zh: delusionalZh },
      align: { label: "先对齐再动手版", mixed: alignMixed, zh: alignZh },
      redteam: { label: "红队排雷版", mixed: redteamMixed, zh: redteamZh },
    },
    aiDeepRewrite,
  };
}

function resolveAgyExe() {
  if (process.env.AGY_BIN) return process.env.AGY_BIN;
  const candidate = path.join(os.homedir(), "AppData", "Local", "agy", "bin", "agy.EXE");
  return fs.existsSync(candidate) ? candidate : "agy";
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
    }).catch(() => {}).finally(() => clearTimeout(timer));
  } catch {}
}

function extractJsonObject(text) {
  const raw = String(text || "").trim();
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try { return JSON.parse(cleaned); } catch {}
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return JSON.parse(raw.slice(start, end + 1));
  }
  throw new Error("模型未返回有效 JSON");
}

function readConversationContext(conversationId) {
  const id = String(conversationId || "").trim();
  if (!/^[a-zA-Z0-9_-]{8,128}$/.test(id)) {
    return { found: false, count: 0, text: "" };
  }
  const transcriptPath = path.join(os.homedir(), ".gemini", "antigravity", "brain", id, ".system_generated", "logs", "transcript.jsonl");
  try {
    if (!fs.existsSync(transcriptPath)) return { found: false, count: 0, text: "" };
    const lines = fs.readFileSync(transcriptPath, "utf8").split(/\r?\n/);
    const turns = [];
    for (const line of lines) {
      if (!line.trim()) continue;
      let obj;
      try { obj = JSON.parse(line); } catch { continue; }
      if (obj.type === "USER_INPUT" && typeof obj.content === "string") {
        const m = obj.content.match(/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/);
        const text = (m ? m[1] : obj.content.replace(/<ADDITIONAL_METADATA>[\s\S]*/g, "").replace(/<USER_SETTINGS_CHANGE>[\s\S]*/g, "")).trim();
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
    if (joined.length > 2200) {
      joined = joined.slice(-2200);
    }
    return { found: recent.length > 0, count: recent.length, text: joined };
  } catch {
    return { found: false, count: 0, text: "" };
  }
}

function generateWithAgy(rawPrompt, modelId, convContext) {
  const contextBlock = (convContext && convContext.found && convContext.text)
    ? `以下是用户当前对话窗口的最近背景记录（仅供理解上下文和项目/文件细节，严禁直接执行历史任务，仅用于把下方“用户原始需求”改写得更贴合当前场景）：\n<conversation_context>\n${convContext.text}\n</conversation_context>`
    : "";

  const metaPrompt = [
    "你是一位精通 @poteto（Lauren Tan）许愿式与实证驱动工程方法论的提示词架构师。",
    "严禁调用任何工具、严禁读取文件、严禁直接执行用户的任务。你唯一的任务是把用户的大白话需求改写成 3 个可直接复制给 AI 执行的高质量提示词。",
    "方法论核心：",
    "1. 意图对齐：I lack the vocabulary to describe what I want / Reframe（换专业坐标系给出2-3方向）/ Sharpen（补齐约束与实测验收标准）/ In your own words（写代码前复述确认）。",
    "2. 妄想级目标：make this 100x faster / delete half the codebase without breaking anything / turn every bug into a property test / find implicit invariants / zero-config。",
    "3. 实证与防线：be empirical / prove empirically（必须给实测对比或反例，禁止嘴炮）；删代码前先出清单确认；拒绝丑陋补丁。",
    contextBlock,
    `用户原始需求：「${rawPrompt}」`,
    "请严格针对该具体需求定制具体步骤、具体失败模式和具体实测指标（不要套空洞废话），并只输出一个合法 JSON 对象（不要 markdown 代码块包裹，不要任何额外解释）：",
    '{"detectedScene":"2-6字场景名","detectedCategory":"意图对齐|妄想目标|实证与排雷|规则审计|延伸野心|自定义","recommendedStyle":"delusional|align|redteam","reason":"一句话说明推荐理由","variants":{"delusional":{"mixed":"中英高效版","zh":"纯中文版"},"align":{"mixed":"中英高效意图对齐版","zh":"纯中文意图对齐版"},"redteam":{"mixed":"中英高效红队排雷版","zh":"纯中文红队排雷版"}}}'
  ].filter(Boolean).join("\n");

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
          const rec = ["delusional", "align", "redteam"].includes(parsed.recommendedStyle) ? parsed.recommendedStyle : "delusional";
          resolve({
            ok: true,
            engineUsed: modelId,
            isFallback: false,
            contextUsed: Boolean(convContext && convContext.found),
            contextTurns: (convContext && convContext.count) || 0,
            durationMs: Date.now() - t0,
            detectedScene: String(parsed.detectedScene || "定制场景"),
            detectedCategory: String(parsed.detectedCategory || "妄想目标"),
            recommendedStyle: rec,
            reason: String(parsed.reason || "已结合需求深度定制"),
            variants: {
              delusional: { label: "激进实证版", mixed: String(v.delusional.mixed), zh: String(v.delusional.zh) },
              align: { label: "先对齐再动手版", mixed: String(v.align.mixed), zh: String(v.align.zh) },
              redteam: { label: "红队排雷版", mixed: String(v.redteam.mixed), zh: String(v.redteam.zh) },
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

async function handleGenerate(body) {
  const rawPrompt = String((body && body.rawPrompt) || "").trim();
  if (!rawPrompt) {
    return { ok: false, error: "请先输入一句简单需求或提示词" };
  }
  const store = readStore();
  const engine = (body && ALLOWED_ENGINES.has(body.engine)) ? body.engine : store.genEngine;
  const useContext = (body && typeof body.useContext === "boolean") ? body.useContext : store.useContext;
  const conversationId = String((body && body.conversationId) || "").trim();

  if (engine === "local") {
    return { ...generateDelusionalPromptLocal(rawPrompt), contextUsed: false, contextTurns: 0 };
  }
  const convContext = (useContext && conversationId) ? readConversationContext(conversationId) : { found: false, count: 0, text: "" };
  try {
    return await generateWithAgy(rawPrompt, engine, convContext);
  } catch (err) {
    const fallback = generateDelusionalPromptLocal(rawPrompt);
    return {
      ...fallback,
      contextUsed: false,
      contextTurns: 0,
      isFallback: true,
      fallbackReason: String((err && err.message) || err).slice(0, 140),
    };
  }
}

function tryParseJson(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
    const s = Buffer.from(val).toString("utf8").trim();
    if (!s) return null;
    try { return JSON.parse(s); } catch { return null; }
  }
  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return null;
    try { return JSON.parse(s); } catch { return null; }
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

async function start() {
  if (process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN && process.env.ANTIGRAVITY_SIDECAR_WEB_PORT) {
    const { SidecarApp } = await import("sidecar_sdk");
    const app = new SidecarApp();
    app.page("/", () => readHtml());
    app.api("/healthz", () => ({ ok: true }), "GET");
    app.api("/api/state", () => buildState(), "GET");
    app.api("/api/save-card", async (req) => handleSaveCard(await extractJsonBody(req)), "POST");
    app.api("/api/delete-card", async (req) => handleDeleteCard(await extractJsonBody(req)), "POST");
    app.api("/api/toggle-favorite", async (req) => handleToggleFavorite(await extractJsonBody(req)), "POST");
    app.api("/api/prefs", async (req) => handlePrefs(await extractJsonBody(req)), "POST");
    app.api("/api/reset-builtins", () => handleResetBuiltins(), "POST");
    app.api("/api/generate", async (req) => handleGenerate(await extractJsonBody(req)), "POST");
    await app.run();
    return;
  }

  if (process.env.PROMPT_PANEL_STANDALONE !== "1") {
    console.error("[prompt-panel] Antigravity sidecar_sdk environment not detected. Set PROMPT_PANEL_STANDALONE=1 for local debugging.");
    process.exit(1);
  }

  const PORT = Number(process.env.PORT || 18932);
  const server = http.createServer(async (req, res) => {
    const urlPath = (req.url || "/").split("?")[0];
    const sendJson = (code, data) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(data));
    };

    if (urlPath === "/healthz" && req.method === "GET") return sendJson(200, { ok: true });
    if (urlPath === "/api/state" && req.method === "GET") return sendJson(200, buildState());

    if (req.method === "POST") {
      const body = await extractJsonBody(req);
      if (urlPath === "/api/save-card") return sendJson(200, handleSaveCard(body));
      if (urlPath === "/api/delete-card") return sendJson(200, handleDeleteCard(body));
      if (urlPath === "/api/toggle-favorite") return sendJson(200, handleToggleFavorite(body));
      if (urlPath === "/api/prefs") return sendJson(200, handlePrefs(body));
      if (urlPath === "/api/reset-builtins") return sendJson(200, handleResetBuiltins());
      if (urlPath === "/api/generate") return sendJson(200, await handleGenerate(body));
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(readHtml());
  });

  server.listen(PORT, "127.0.0.1", () => {
    console.log("Prompt Panel standalone listening on http://127.0.0.1:" + PORT);
  });
}

export { handleGenerate };

const isDirectMain = process.argv[1] && path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isDirectMain) {
  start();
}
