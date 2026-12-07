# 许愿提示词面板（Delusional Prompt Panel）

基于 [@poteto (Lauren Tan)](https://x.com/poteto)「许愿式与实证驱动工程」方法论打造的 **Antigravity 右侧常驻提示词面板插件**。

把大白话需求一键改写成**激进实证版 / 先对齐再动手版 / 红队排雷版**提示词，内置场景卡片库与积木式拼装器，支持一键直发当前对话窗口。

---

## 核心功能

- **✨ 一键生成许愿提示词**：输入一句大白话需求，自动生成 3 种风格（激进实证版、先对齐再动手版、红队排雷版），支持调用 Antigravity 模型（可选结合当前对话上下文）或零延迟离线本地模板。
- **🗂️ 场景速查卡片库**：内置 14 张 `@poteto` 高频方法论卡片，覆盖**意图对齐、妄想目标、实证与排雷、规则审计、延伸野心**五大分类，支持关键词搜索、收藏、编辑与新建自定义卡片。
- **🧱 积木式拼装器**：自由勾选意图对齐阀门 + 妄想级目标 + 实证护栏，实时预览并一键发送或收藏为自定义卡片。
- **🌐 中英高效 / 纯中文切换**：一键切换保留英文高频锚点词的中英混排模式（效果更稳）或纯中文模式。
- **🚀 一键直发对话 & 本地持久化**：在 Antigravity 右侧面板中点击「直发对话」即可直接发送到当前会话；个人收藏、新建与修改的卡片自动保存在本地 `~/.ai-shared/prompt-panel-data.json`。

---

## 安装方式（Antigravity 插件）

将本仓库克隆到 Antigravity 的全局插件目录 `~/.gemini/config/plugins/prompt-panel` 即可生效。

### Windows (PowerShell)

```powershell
git clone https://github.com/lokih1028/delusional-prompt-panel.git "$env:USERPROFILE\.gemini\config\plugins\prompt-panel"
```

### macOS / Linux

```bash
git clone https://github.com/lokih1028/delusional-prompt-panel.git ~/.gemini/config/plugins/prompt-panel
```

### 启用与打开面板

1. 克隆完成后，打开 Antigravity 的 **Plugins / Customizations（插件管理）**，确认 **许愿提示词面板 (@poteto)** 已启用。
2. 在右侧边栏即可打开「许愿提示词」常驻面板。

### 更新插件

```bash
cd ~/.gemini/config/plugins/prompt-panel && git pull
```

---

## 本地独立调试（可选）

如果想在普通浏览器中预览面板 UI 或调试接口（使用离线本地模板），可直接运行：

### Windows (PowerShell)

```powershell
$env:PROMPT_PANEL_STANDALONE="1"; node .\sidecars\prompt-panel\server.mjs
```

### macOS / Linux

```bash
PROMPT_PANEL_STANDALONE=1 node ./sidecars/prompt-panel/server.mjs
```

启动后访问 `http://127.0.0.1:18932` 即可预览（浏览器独立模式下「直发对话」会自动降级为复制到剪贴板）。

---

## 数据存储与环境变量

- 默认持久化路径：`~/.ai-shared/prompt-panel-data.json`
- 可选环境变量：
  - `PROMPT_PANEL_DATA_FILE`：自定义本地数据文件路径
  - `AGY_BIN`：自定义 `agy` 可执行文件路径（默认自动查找）
  - `PROMPT_PANEL_STANDALONE=1`：以独立本地 HTTP 服务模式启动
  - `PORT`：独立模式监听端口（默认 `18932`）

---

## 目录结构

```text
delusional-prompt-panel/
├── plugin.json                         # Antigravity 插件清单
├── assets/
│   └── logo.svg                        # 插件图标
└── sidecars/
    └── prompt-panel/
        ├── sidecar.json                # 右侧边栏 Sidecar 配置
        ├── server.mjs                  # 零依赖 Node.js 后端与生成引擎
        ├── index.html                  # 单文件前端面板 UI
        └── default-prompts.json        # 内置 14 张 @poteto 方法论提示词卡片
```

---

## 致谢与协议

- 方法论灵感来源：[@poteto (Lauren Tan)](https://x.com/poteto)
- 开源协议：[MIT License](./LICENSE)
