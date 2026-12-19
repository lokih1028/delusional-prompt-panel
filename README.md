# 许愿提示词工作台（Delusional Prompt Panel v2.0 · 100x Edition）

基于 [@poteto (Lauren Tan)](https://x.com/poteto)「许愿式与实证驱动工程」原版方法论，融合 [@rchen1386](https://x.com/rchen1386) 十条实战扩展、[@orcdev](https://x.com/orcdev) 异构盲审与对抗辩论，以及 `Promptvengers / xQc` 蜂群并行与反过度工程理念（参考 [@vista8 深度盘点长文](https://x.com/vista8/status/2134277200216199429)）打造的 **Antigravity 右侧常驻提示词工作台插件**。

拒绝“差不多能用”的保守微调，也拒绝“无底线凑指标删功能”的危险许愿——用**双量化目标 + 反捷径铁律 + 铁底线安全绳（Safety Rope）+ 实证数字锁**逼出 AI 的真正上限。

---

## v2.0 核心升级（Empirical Before vs. After）

在 14 组高频真实大白话诉求（性能优化、架构瘦身、老 Bug 复发、动效词穷、营销文案/SEO、第一性原理重构、并发压测、凌晨 3 点 P0 日志、去黑盒依赖、防呆 API、规则消融、过夜自动驾驶、蜂群并行）上的自动化基准实测（`node scripts/verify-and-bench.mjs`）：

| 维度 | 原始大白话输入 | v1.1.0 基线 | **v2.0.0 (100x Edition)** |
| :--- | :---: | :---: | :---: |
| **五维提示词战力均分**（满分 100） | `3.9` | `62.1` | **`99.3`** |
| **铁底线安全绳（Safety Rope）覆盖率** | `0%` (0/14) | `21.4%` (3/14) | **`100%` (14/14)** |
| **反捷径禁令（禁套缓存/禁空真测试/禁创可贴）** | `0%` (0/14) | `14.3%` (2/14) | **`100%` (14/14)** |
| **生成变体矩阵** | — | 3 种 | **4 种**（新增 `🐝 自治/蜂群冲刺`） |
| **内置大师咒语卡片** | — | 14 张 | **33 张**（支持 `{{槽位}}` 动态填空） |
| **专家黑话破壁词典** | — | 无 | **20 组高杠杆术语对比 + 一键直发索词** |
| **本地引擎单次生成耗时**（零外部依赖） | — | < 1ms | **`~0.3ms`**（支持离线优雅降级） |

---

## 四大常驻工作台

1. **✨ 许愿生成（14 场景智能识别 × 4 大变体）**
   - 输入一句大白话，瞬时输出 **`🔥 激进三段式`**、**`🎯 破词穷对齐`**、**`🛡️ 红队反例排雷`**、**`🐝 自治/蜂群冲刺`** 四套提示词。
   - **实时五维战力体检仪**：实时检测 `量级目标`、`禁走捷径`、`铁底线安全绳`、`实证数字锁`、`专家锚点词` 五项指标；缺哪项直接点胶囊**一键补齐护栏**。
   - **场景专家锚点词推荐 & 最近许愿历史**：自动推荐当前场景高权重英文术语点击织入，自动持久化最近 15 条生成记录。
2. **🗂️ 咒语库（33 张溯源卡片 + 内联槽位填空）**
   - 覆盖**意图对齐、妄想目标、实证与排雷、自治与蜂群、规则审计、延伸野心**六大分类，完整收录三段式黄金公式、禁套缓存 100x、先红后绿性质测试、凌晨 3 点 P0 标准、过夜自动驾驶合同、异构盲审、双方案死磕辩论、SWARM 蜂群拆解与 STOP OVERCOOKING 急刹车。
   - 含 `{{槽位}}` 的合同类卡片自动渲染内联填空框，边填边替换预览；保留全部 v1.1.0 卡片 ID 无缝兼容老用户数据。
3. **🧱 积木工坊（六段式自由拼装 + 5 套大师配方）**
   - 内置**土豆姐黄金三段式、过夜自动驾驶合同、异构盲审×双方案死磕、蜂群满火力+防过度工程、词穷破壁先对齐** 5 套一键配方，可按阀门、主目标、反捷径、安全绳、实证调度自由组合。
4. **📖 词典破壁（“词汇即能力”专家术语武器库）**
   - 一键向当前会话 AI 索取「按对最终产出的改变幅度排序的 8–12 个领域专家词」。
   - 内置 20 组高频专家黑话（`perceived latency`、`optimistic UI`、`progressive disclosure`、`information scent`、`hitstop`、`coyote time`、`linearizability`、`vacuously true`、`Poka-Yoke`、`strangler fig` 等），直观对比 `❌ 外行模糊说法` vs `✅ 专家精准锚点`，一键织入许愿器或工坊。

---

## 安装与更新（Antigravity 桌面端插件）

将本仓库克隆到 Antigravity 的全局插件目录 `~/.gemini/config/plugins/prompt-panel` 即可生效。

### macOS / Linux

```bash
git clone https://github.com/lokih1028/delusional-prompt-panel.git ~/.gemini/config/plugins/prompt-panel
```

### Windows (PowerShell)

```powershell
git clone https://github.com/lokih1028/delusional-prompt-panel.git "$env:USERPROFILE\.gemini\config\plugins\prompt-panel"
```

### 启用与更新

1. 打开 Antigravity 左侧 **Customizations（自定义 / 插件管理） → Installed**，确认 **许愿提示词工作台 (@poteto 100x)** 已启用，即可在右侧边栏打开常驻面板。
2. 升级已有安装：
   ```bash
   cd ~/.gemini/config/plugins/prompt-panel && git pull
   ```

---

## 本地独立调试与自动化实证测试

```bash
# 运行全部性质回归测试 + v1.1.0 vs v2.0.0 基准对比
node ./scripts/verify-and-bench.mjs

# 独立启动浏览器本地预览（默认监听 http://127.0.0.1:18932）
PROMPT_PANEL_STANDALONE=1 node ./sidecars/prompt-panel/server.mjs
```

---

## 数据存储与环境变量

- 默认持久化路径：`~/.ai-shared/prompt-panel-data.json`（支持面板底部一键**导出 JSON 备份**与**导入恢复**，兼容 v1 旧版备份）
- 可选环境变量：
  - `PROMPT_PANEL_DATA_FILE`：自定义本地数据文件路径
  - `AGY_BIN`：自定义 `agy` 可执行文件路径（默认自动探测 Windows / macOS / Linux 常见安装路径）
  - `ANTIGRAVITY_BRAIN_DIR`：自定义会话上下文日志根目录
  - `PROMPT_PANEL_STANDALONE=1`：以独立本地 HTTP 服务模式启动
  - `PORT`：独立模式监听端口（默认 `18932`）

---

## 目录结构

```text
delusional-prompt-panel/
├── plugin.json                         # Antigravity 插件清单 (v2.0.0)
├── assets/
│   └── logo.svg                        # 插件图标
├── scripts/
│   └── verify-and-bench.mjs            # 零依赖性质回归测试与前后基准评分脚本
└── sidecars/
    └── prompt-panel/
        ├── sidecar.json                # 右侧边栏 Sidecar 配置
        ├── server.mjs                  # 零依赖 Node.js 后端、14 场景四变体引擎与五维评分器
        ├── index.html                  # 单文件四维工作台前端（含离线优雅降级引擎）
        └── default-prompts.json        # 内置 33 张溯源方法论咒语卡片
```

---

## 致谢与协议

- 方法论灵感来源：[@poteto (Lauren Tan)](https://x.com/poteto)、[@rchen1386](https://x.com/rchen1386)、[@orcdev](https://x.com/orcdev)、[@vista8 (向阳乔木)](https://x.com/vista8)
- 开源协议：[MIT License](./LICENSE)
