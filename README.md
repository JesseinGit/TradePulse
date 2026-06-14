# 外贸询盘助手 — TradePulse

**AI 驱动的智能外贸询盘分析工具**  
解析询盘 → 认证匹配 → 风险预警 → 一键生成专业回复邮件  

---

## 解决什么问题

外贸业务员每天要处理大量来自不同国家、不同语言的客户询盘。每封邮件都需要：判断客户靠谱程度、确认产品匹配哪些认证、检查是否遗漏关键条款、撰写专业回复——这些工作重复且容易出错。

TradePulse 把这条链路自动化：**粘贴询盘 → AI 智能解析 → 认证/条款/风险三块提示 → 一键生成回复邮件**，10 秒内完成从"收到询盘"到"发出报价"的全流程。

---

## 核心功能

| 功能 | 说明 |
|------|------|
| **💬 智能问答** | 外贸场景的 AI 对话助手，写邮件、翻译、分析询盘 |
| **📋 询盘解析** | 自动提取 16 个结构化字段（公司/产品/数量/价格/交期/认证等），双语支持 |
| **💡 智能提示** | 三板块：认证建议（产品×市场匹配）+ 条款检查 + 风险提示（正面信号 + 潜在风险） |
| **💌 邮件生成** | 基于解析结果一键生成英文回复邮件，支持专业/热情/坚定三种语气 |
| **📚 知识库** | 可上传 PDF/Word/Excel 文件或手写输入，持续积累行业知识，自动参与解析 |
| **📜 历史记录** | 解析记录自动保存，随时回顾和导出 |

---

## 技术架构

```
┌──────────────┐     ┌──────────────┐     ┌──────────────┐
│  React 前端   │────▶│ Express 后端  │────▶│ DeepSeek AI  │
│  Vite 构建    │◀────│  规则引擎     │     │ (字段提取+    │
│  TradePulse   │     │  知识库匹配   │     │  风险分析+    │
│  设计系统     │     │  文件解析     │     │  邮件生成)    │
└──────────────┘     └──────────────┘     └──────────────┘
                            │
                   ┌────────┴────────┐
                   │  knowledge-     │
                   │  store.json     │
                   │  history-       │
                   │  store.json     │
                   └─────────────────┘
```

- **前端**：React 18 + Vite 8，零第三方 UI 库，全部样式手写
- **后端**：Node.js + Express 5，使用 Node 内置 `fetch` 调大模型，零 AI SDK 依赖
- **AI**：DeepSeek Chat API（兼容 OpenAI 格式），通过严格的 system prompt 控制输出结构
- **文件解析**：mammoth (Word) + xlsx (Excel) + pdf-parse (PDF) + multer (上传)
- **存储**：本地 JSON 文件持久化（knowledge-store.json / history-store.json）

---

## 设计思路

### 为什么用"规则引擎 + AI"混合架构

纯 AI 对确定性知识（如"纺织品出口欧盟需要 OEKO-TEX"）可能产生幻觉；纯规则引擎又无法理解询盘中的语气和暗示。所以：

- **AI 负责**：语义理解（16 字段提取、风险语气分析、邮件生成）
- **规则引擎负责**：认证×产品×市场匹配、条款缺失检查、风险关键词扫描
- **知识库优先**：用户积累的知识优先于内置规则，做到越用越聪明

### 为什么用严格的 JSON 输出约束

大模型输出天然不稳定。在 prompt 中：
- 明确定义 16 个字段的语义（含正例/反例）
- temperature 低至 0.1 减少发散
- 后端做 JSON 格式容错（清洗 Markdown 标记）
- 解析失败时返回明确的可操作提示

### 为什么用本地 JSON 文件存储

- 零配置，不需要装数据库
- 数据在用户自己的电脑里，隐私安全
- JSON 格式可直接用记事本打开编辑
- 后续可平滑迁移到数据库或飞书多维表格

---

## 项目结构

```
AI project for InterTrade/
├── backend/
│   ├── server.js              # 主服务（API 路由 + 规则引擎）
│   ├── knowledge-routes.js    # 知识库 API（CRUD + 文件上传 + 文字提取）
│   ├── history-routes.js      # 历史记录 API
│   ├── knowledge-store.json   # 知识库数据（本地持久化）
│   ├── history-store.json     # 历史记录（本地持久化）
│   ├── .env                   # API Key 配置
│   ├── .env.example           # 配置模板
│   └── package.json
├── frontend/
│   ├── index.html             # 入口 HTML（含 Google Fonts）
│   ├── vite.config.js          # Vite 配置（API 代理）
│   └── src/
│       ├── main.jsx            # React 入口
│       ├── App.jsx             # 主组件（4 标签页 + 全功能）
│       ├── App.css             # 主样式（设计系统 + 全组件样式）
│       └── index.css           # 全局变量 + 重置
└── README.md                   # 本文件
```

---

## 快速开始

### 前提条件
- Node.js 18+（已安装）
- DeepSeek API Key（[platform.deepseek.com](https://platform.deepseek.com) 免费注册领取）

### 1. 配置 API Key

编辑 `backend/.env`：
```
DEEPSEEK_API_KEY=sk-你的API-Key
```

### 2. 安装依赖

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3. 启动

**终端 ① — 后端**
```bash
cd backend
node server.js
```

**终端 ② — 前端**
```bash
cd frontend
npx vite --host
```

浏览器打开 `http://localhost:5173` 即可使用。

---

## 设计系统

TradePulse 的视觉语言定位为"温暖 × 专业 × 微 AI 感"：

- **色彩**：暖白底（#FAF8F4）+ 鼠尾草绿品牌色（#7C9885）+ 赤陶红点睛色（#C17767，仅用于风险标记和缺失提醒）
- **字体**：Inter + Noto Sans SC，行距宽松
- **动画**：AI 处理时用呼吸流光代替生硬转圈，极度克制
- **圆角**：统一 10px，卡片式分区，轻阴影

---

## 作者

一个将日常外贸工作经验沉淀为工具的尝试。
