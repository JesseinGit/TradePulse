// ============================================
// 外贸询盘助手 —— 后端服务 v3
// 功能：智能问答 + 询盘解析 + 行业知识库
// ============================================

require("dotenv").config();
const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// ============================================
// 加载路由模块
// ============================================
const { router: knowledgeRouter, loadKnowledgeBase } = require("./knowledge-routes");
const historyRouter = require("./history-routes");

app.use("/api/knowledge", knowledgeRouter);
app.use("/api/history", historyRouter);

// ============================================
// 工具函数：友好的 AI 错误提示
// ============================================
function friendlyAIError(status, errorData) {
  const rawMsg = errorData?.error?.message || "";
  if (status === 401) return "API Key 无效，请在 backend\\.env 文件中填入正确的 DeepSeek API Key（获取地址：platform.deepseek.com）";
  if (status === 429) return "AI 调用频率太高，请稍等 30 秒再试";
  if (status === 503 || status === 502) return "DeepSeek 服务暂时繁忙，请稍后重试";
  if (rawMsg.includes("insufficient_quota")) return "API 额度已用完，请前往 DeepSeek 平台充值";
  return rawMsg || "AI 服务暂时不可用，请稍后重试";
}

// ============================================
// 硬编码兜底知识（当知识库为空或 autoReference 关闭时使用）
// ============================================
const FALLBACK_CERTIFICATION_MAP = {
  textiles: {
    keywords: [
      "cotton", "towel", "bath", "sweater", "knitted", "shirt",
      "t-shirt", "polyester", "fabric", "woven", "毛巾", "浴巾",
      "毛衣", "针织", "T恤", "纺织品", "面料", "acrylic", "textile",
      "garment", "apparel", "服装", "cloth", "blanket",
    ],
    eu: [
      { cert: "OEKO-TEX Standard 100", level: "必须",
        note: "纺织品出口欧盟的基本安全认证，证明不含有害物质" },
      { cert: "REACH", level: "必须",
        note: "欧盟化学品注册/评估/授权/限制法规，纺织品中染料和助剂需合规" },
      { cert: "镍释放测试 (EN 1811)", level: "关注",
        note: "如纺织品含有长期接触皮肤的金属组件（拉链、纽扣、按扣、金属标牌等），该金属组件必须单独做镍释放测试" },
    ],
    us: [
      { cert: "CPSIA", level: "必须", note: "美国消费品安全改进法案" },
      { cert: "16 CFR 1610", level: "必须", note: "美国联邦法规——服装纺织品可燃性标准" },
    ],
  },
  foodContact: {
    keywords: [
      "silicone", "kitchen", "spatula", "oven mitt", "food",
      "bakeware", "kitchenware", "utensil", "硅胶", "厨具", "餐具",
      "锅铲", "烤盘", "食品级", "food grade",
    ],
    eu: [
      { cert: "EU 1935/2004", level: "必须", note: "欧盟食品接触材料框架法规" },
      { cert: "LFGB", level: "必须", note: "德国食品与饲料法典（如销往德国）" },
    ],
    us: [
      { cert: "FDA 21 CFR 175-178", level: "必须", note: "美国 FDA 食品接触材料法规" },
    ],
  },
  nonWoven: {
    keywords: [
      "non-woven", "无纺布", "购物袋", "shopping bag", "tote bag",
      "环保袋", "reusable bag", "non woven",
    ],
    eu: [
      { cert: "REACH", level: "必须", note: "欧盟化学品法规，无纺布中粘合剂和染料需合规" },
      { cert: "EU Packaging Directive 94/62/EC", level: "必须", note: "欧盟包装与包装废弃物指令" },
    ],
    france: [
      { cert: "AGEC Law", level: "必须", note: "法国反废弃物循环经济法，购物袋类需特别关注" },
    ],
    us: [
      { cert: "CA Proposition 65", level: "推荐", note: "加州 65 号提案" },
    ],
  },
  general: {
    keywords: [],
    eu: [
      { cert: "REACH", level: "必须", note: "欧盟化学品法规，所有消费品适用" },
      { cert: "GPSR (EU 2023/988)", level: "必须", note: "欧盟通用产品安全法规" },
    ],
    us: [
      { cert: "CPSIA", level: "必须", note: "美国消费品安全改进法案" },
    ],
  },
};

const FALLBACK_TERMS_CHECKLIST = [
  { field: "paymentTerms", label: "付款方式", importance: "high",
    suggestion: "建议在报价中主动提出 T/T 30% 定金 + 70% 见提单副本付清" },
  { field: "priceTerm", label: "价格条款", importance: "high",
    suggestion: "建议在报价中主动注明 FOB 港口名称，避免后续争议" },
  { field: "deliveryTime", label: "交货期", importance: "high",
    suggestion: "建议在报价中注明 standard lead time，并询问客户的目标到货日期" },
  { field: "packaging", label: "包装要求", importance: "medium",
    suggestion: "建议确认：单个包装方式、内盒规格、外箱唛头要求" },
  { field: "shipping", label: "运输方式", importance: "medium",
    suggestion: "建议确认运输方式以便计算准确的运费和交期" },
  { field: "port", label: "目的港", importance: "medium",
    suggestion: "建议确认具体港口/机场，FOB 报价需要精确到港口" },
  { field: "inspection", label: "验货标准", importance: "medium",
    suggestion: "建议在报价中注明 AQL 验货标准（如 AQL 2.5/4.0）" },
  { field: "warranty", label: "质保条款", importance: "low",
    suggestion: "如产品有功能件建议注明质保条款" },
];

// ============================================
// 工具函数：从知识库中提取认证建议
// ============================================
function getCertAdviceFromKB(kb, productText, country) {
  if (!kb || !kb.items || kb.items.length === 0) return [];

  const text = productText.toLowerCase();
  const countryLower = (country || "").toLowerCase();

  // 确定市场
  let market = null;
  const euCountries = ["germany", "france", "netherlands", "italy", "spain", "belgium",
    "poland", "sweden", "austria", "portugal", "greece", "ireland", "finland",
    "denmark", "czech", "romania", "hungary", "eu", "europe", "欧洲",
    "德国", "法国", "荷兰", "意大利", "西班牙", "比利时", "波兰", "瑞典"];
  const usCountries = ["us", "usa", "united states", "america", "美国"];

  if (euCountries.some(c => countryLower.includes(c))) market = "eu";
  else if (usCountries.some(c => countryLower.includes(c))) market = "us";

  // 从知识库中筛选 certification_advice 类型的条目
  const kbItems = kb.items.filter(i => i.type === "certification_advice");

  // 关键词匹配打分
  const scored = kbItems.map(item => {
    let score = 0;
    const itemText = (item.content + " " + (item.tags || []).join(" ")).toLowerCase();

    // 市场匹配
    if (item.market === market) score += 3;
    else if (item.market === "all") score += 1;

    // 分类关键词匹配
    if (item.category && item.category !== "general") {
      const catKeywords = getCategoryKeywords(item.category);
      if (catKeywords.some(kw => text.includes(kw.toLowerCase()))) score += 3;
    }

    // tags 关键词匹配
    for (const tag of (item.tags || [])) {
      if (text.includes(tag.toLowerCase())) score += 2;
    }

    // 内容关键词交叉匹配
    const contentWords = itemText.split(/\s+/).filter(w => w.length > 2);
    for (const w of contentWords) {
      if (text.includes(w)) score += 0.5;
    }

    return { item, score };
  });

  // 分数 >= 2 的才采纳，按分数降序排列
  const matched = scored
    .filter(s => s.score >= 2)
    .sort((a, b) => b.score - a.score)
    .map(s => {
      const i = s.item;
      // 从 content 中解析出 cert 名称（取第一句或冒号前面的部分）
      const certName = i.content.split(/[：:—–]/)[0].trim() || i.content.substring(0, 80);
      // 解析级别：从 tags 中找
      const levelTag = (i.tags || []).find(t => ["必须", "推荐", "建议了解", "关注"].includes(t));
      return {
        cert: certName,
        level: levelTag || "建议了解",
        note: i.content,
        fromKB: true,
        kbId: i.id,
      };
    });

  return matched;
}

function getCategoryKeywords(cat) {
  const map = {
    textiles: ["cotton", "towel", "bath", "sweater", "knitted", "shirt", "t-shirt",
      "polyester", "fabric", "woven", "textile", "garment", "毛巾", "浴巾", "毛衣", "针织", "T恤", "纺织品", "面料"],
    foodContact: ["silicone", "kitchen", "spatula", "oven mitt", "food", "bakeware",
      "硅胶", "厨具", "餐具", "锅铲", "食品级", "food grade"],
    nonWoven: ["non-woven", "无纺布", "购物袋", "shopping bag", "tote bag", "环保袋"],
  };
  return map[cat] || [];
}

// ============================================
// 工具函数：从知识库中提取条款检查点
// ============================================
function getTermsChecklistFromKB(kb) {
  if (!kb || !kb.items || kb.items.length === 0) return [];
  return kb.items
    .filter(i => i.type === "terms_checklist")
    .map(i => ({
      label: i.content.split(/[：:—–]/)[0]?.trim() || "条款注意",
      importance: (i.tags || []).some(t => t.includes("高")) ? "high" :
        (i.tags || []).some(t => t.includes("中")) ? "medium" : "low",
      status: "missing",
      suggestion: i.content,
      fromKB: true,
      kbId: i.id,
    }));
}

// ============================================
// 工具函数：从知识库中提取风险信号
// ============================================
function getRiskSignalsFromKB(kb, inquiryText) {
  if (!kb || !kb.items || kb.items.length === 0) return [];
  const text = inquiryText.toLowerCase();
  const matched = [];

  for (const item of kb.items) {
    if (item.type !== "risk_signal") continue;
    // 用 tags 或 content 中的关键词匹配
    const keywords = (item.tags || []).concat(
      item.content.split(/[\s，,。！!]+/).filter(w => w.length > 1)
    );
    for (const kw of keywords) {
      if (kw.length > 1 && text.includes(kw.toLowerCase())) {
        const levelTag = (item.tags || []).find(t => ["高风险", "中风险", "低风险"].includes(t));
        matched.push({
          level: levelTag === "高风险" ? "high" : levelTag === "中风险" ? "medium" : "medium",
          type: item.content.split(/[：:—–]/)[0]?.trim() || "知识库提示",
          description: item.content,
          suggestion: item.content,
          fromKB: true,
          kbId: item.id,
        });
        break;
      }
    }
  }

  // 去重
  const seen = new Set();
  return matched.filter(r => {
    const key = r.type;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ============================================
// 规则引擎：根据产品文本 + 目标市场匹配认证（v3：知识库优先）
// ============================================
function matchCertifications(productText, country) {
  const kb = loadKnowledgeBase();
  const allAdvice = [];

  // 第一优先：知识库匹配
  const kbAdvice = getCertAdviceFromKB(kb, productText, country);
  allAdvice.push(...kbAdvice);

  // 第二优先：硬编码兜底
  const text = productText.toLowerCase();
  const countryLower = (country || "").toLowerCase();

  let market = null;
  const euCountries = ["germany", "france", "netherlands", "italy", "spain", "belgium",
    "poland", "sweden", "austria", "portugal", "greece", "ireland", "finland",
    "denmark", "czech", "romania", "hungary", "eu", "europe", "欧洲",
    "德国", "法国", "荷兰", "意大利", "西班牙", "比利时", "波兰", "瑞典"];
  const usCountries = ["us", "usa", "united states", "america", "美国"];

  if (euCountries.some(c => countryLower.includes(c))) market = "eu";
  else if (usCountries.some(c => countryLower.includes(c))) market = "us";

  let subMarket = null;
  if (countryLower.includes("france") || countryLower.includes("法国")) subMarket = "france";

  const matchedCats = new Set();
  for (const [cat, def] of Object.entries(FALLBACK_CERTIFICATION_MAP)) {
    if (cat === "general") continue;
    if (def.keywords.some(kw => text.includes(kw.toLowerCase()))) {
      matchedCats.add(cat);
    }
  }
  matchedCats.add("general");

  for (const cat of matchedCats) {
    const def = FALLBACK_CERTIFICATION_MAP[cat];
    if (!def) continue;

    const marketAdvice = [];
    if (subMarket && def[subMarket]) marketAdvice.push(...def[subMarket]);
    if (market && def[market]) marketAdvice.push(...def[market]);
    if (marketAdvice.length === 0) {
      if (def.eu) marketAdvice.push(...def.eu);
      if (def.us) marketAdvice.push(...def.us);
    }

    for (const item of marketAdvice) {
      if (!allAdvice.some(a => a.cert === item.cert || a.note?.includes(item.note))) {
        allAdvice.push({ ...item, fromKB: false });
      }
    }
  }

  const levelOrder = { "必须": 1, "推荐": 2, "建议了解": 3, "关注": 4 };
  allAdvice.sort((a, b) => (levelOrder[a.level] || 5) - (levelOrder[b.level] || 5));

  return allAdvice;
}

// ============================================
// 规则引擎：生成待确认条款清单（v3：知识库优先）
// ============================================
function buildChecklist(fields) {
  const kb = loadKnowledgeBase();
  const items = [];

  // 第一优先：知识库条款
  const kbItems = getTermsChecklistFromKB(kb);
  items.push(...kbItems);

  // 第二优先：硬编码兜底（去重）
  for (const term of FALLBACK_TERMS_CHECKLIST) {
    if (items.some(i => i.label === term.label)) continue; // 知识库已有则跳过

    let isMissing = false;
    if (term.field === "packaging" || term.field === "shipping" ||
        term.field === "port" || term.field === "inspection" || term.field === "warranty") {
      isMissing = true;
    } else {
      const val = fields[term.field];
      isMissing = !val || val === "" || val === "未提及";
    }

    items.push({
      label: term.label,
      importance: term.importance,
      status: isMissing ? "missing" : "provided",
      suggestion: isMissing ? term.suggestion : null,
      fromKB: false,
    });
  }

  return items;
}

// ============================================
// 规则引擎：风险关键词匹配（v3：知识库优先）
// ============================================
function matchRiskSignals(inquiryText) {
  const kb = loadKnowledgeBase();
  const allRisks = [];

  // 第一优先：知识库风险匹配
  const kbRisks = getRiskSignalsFromKB(kb, inquiryText);
  allRisks.push(...kbRisks);

  // 第二优先：硬编码正则兜底
  const fallbackPatterns = {
    high: [
      { pattern: "赊销|O/A \\d+ days|open account|net \\d+|deferred payment",
        type: "付款风险", tip: "客户要求赊销/远期付款，首次合作风险极高。建议坚持 T/T 定金或 L/C at sight" },
    ],
    medium: [
      { pattern: "Alibaba|阿里巴巴|made-in-china|globalsources|tradekey",
        type: "来源提醒", tip: "客户来自 B2B 平台，买家良莠不齐。建议核实平台上的公司年限、交易记录和评价" },
    ],
  };

  const text = inquiryText.toLowerCase();
  for (const level of ["high", "medium"]) {
    for (const signal of (fallbackPatterns[level] || [])) {
      try {
        if (new RegExp(signal.pattern, "i").test(text)) {
          const r = {
            level,
            type: signal.type,
            description: signal.tip.split("。")[0],
            suggestion: signal.tip,
            fromKB: false,
          };
          if (!allRisks.some(a => a.type === r.type)) {
            allRisks.push(r);
          }
        }
      } catch (_) {}
    }
  }

  return allRisks;
}

// ============================================
// AI System Prompt（字段提取 + 风险分析）
// ============================================
function buildSystemPrompt() {
  return `你是一个外贸询盘解析专家。你的任务是把客户发来的询盘文字，提取成结构化的 JSON 字段，同时进行风险分析。

## 核心规则（必须遵守）
1. **只输出一个合法的 JSON 对象，不要有任何其他文字、解释、Markdown 标记。**
2. **只提取询盘中明确提到的信息，绝不编造、猜测、脑补。**
3. **如果某个信息在询盘中完全没有提及，该字段的值设为空字符串 ""。**
4. **询盘可能是中文或英文，你要能正确处理两种语言。**

## 字段定义

### 买家信息
- companyName：客户的公司名称。如 "Hansa Home GmbH"。没提公司名就留空。
- contactName：发件人的姓名。如 "Thomas Berger"、"小陈"。注意：邮箱签名、开头问候语中的名字都算。没名字则留空。
- contactTitle：发件人的职位或部门。如 "Purchasing Manager"。没提就留空。
- country：客户所在国家或地区。如 "Germany"、"美国"、"Netherlands"。可以从公司地址、电话区号、港口名推断。无法判断就留空。
- buyerType：客户类型，只能是以下之一："进口商"/"批发商"/"品牌商"/"零售商"/"超市"/"个人"/"无法判断"。从公司描述中推断，如 "importer"→进口商，"supermarket"→超市。

### 产品信息
- productName：客户要采购的产品的名称。如 "Cotton bath towels"、"硅胶锅铲套装"、"knitted sweaters"。尽可能贴近客户原文。
- specifications：所有产品规格合并成一个字符串，包括材质、克重(GSM)、尺寸、颜色、款式、印刷要求等。如 "100% combed cotton, 500 GSM, 70x140cm, solid colors (white, grey, navy)"。多个规格用逗号分隔。没有任何规格则留空。

### 订单条件
- quantity：订单数量及单位。**极其重要：客户可能用各种方式表述数量，你必须全部识别并提取。** 常见表述："20,000 pcs for the first order"、"5,000 sets to start"、"先来50,000个"、"大概2000件"、"30,000 pcs"、"around X sets"、"estimated quantity X"、"X pcs each color"。如果客户提了分批/多色/多个 SKU 的数量，合并写如 "2,000 pcs white + 2,000 pcs black"。如果客户用了不确定的量词（"大概"、"around"、"about"），照原样保留。**只要询盘里出现了任何数字+单位的组合，你就必须提取到 quantity 字段，不要因表述模糊而放弃。** 确实没有任何数量信息才留空。
- priceSignal：价格信号类型，只能是以下三种之一：
  - "客户出价" — 客户明确给出了目标价格，如 "Target price: USD 3.50/pc"
  - "客户问价" — 客户在询问价格，如 "what's your price"、"报个价"、"请报价"，但没有给出自己的目标价
  - "未提及" — 完全没有涉及价格话题
- targetPrice：客户给出的目标价格（含货币单位）。如 "USD 3.50/pc"、"USD 4.00/pc CIF"。仅当 priceSignal 为"客户出价"时才填写，否则留空。
- priceTerm：贸易术语/价格条款。如 "FOB"、"CIF"、"EXW"、"DDP"。注意：有时价格条款跟在价格后面如 "USD 3.50/pc on FOB basis"。没提则留空。
- paymentTerms：付款方式/条件。如 "30% T/T deposit, 70% balance against B/L copy"、"O/A 180 days after delivery"、"L/C at sight"。注意：T/T、L/C、O/A、D/P、CAD 是常见付款方式。没提则留空。

### 交付与合规
- deliveryTime：客户对交付时间的任何要求。如 "within 45 days after order confirmation"、"越快越好"、"before holiday season"、"urgent"。注意：模糊的时间要求也要提取。没提则留空。
- certifications：客户要求的认证、标准或法规。如 "OEKO-TEX Standard 100"、"FDA"、"法国环保要求"、"REACH"。
  **极其重要的推理规则**：即使客户没有明确列出认证名称，如果询盘中提到了目的国/目的市场，你必须根据目的国的法规体系推理可能需要的认证，并按以下格式输出：
  - 客户明确提到了认证 → 直接提取，如 "OEKO-TEX Standard 100"
  - 客户提到了目的国但没列认证 → 提取为 "客户未明确列出认证，但目的地为{国家}（{区域}），可能需要符合{相关法规/标准}"
  - 示例：目的地荷兰 → "客户未明确列出认证，但目的地为荷兰（欧盟），可能需要符合 REACH 法规及欧盟纺织品安全标准"
  - 示例：目的地法国 → "客户提到需符合法国环保要求；目的地为法国（欧盟），可能还需要符合 REACH 法规"
  - 示例：目的地美国 → "客户未明确列出认证，但目的地为美国，可能需要符合 FDA/FCC/CPSC 等相关标准"
  - 完全没有提到目的国也没有提到任何认证 → 留空 ""。
  注意：客户说的"环保要求"、"食品级"、"安全标准"等泛化表述也要原样提取。
- sampleRequired：样品需求。"是" 或 "否" 或 "未提及"。客户说 "send sample"、"寄样" 就是"是"；没提到样品就是"未提及"；客户说不需要样品才是"否"。
- remarks：其他值得注意的信息合并。包括但不限于：询盘来源渠道（如 Alibaba、展会）、特殊物流要求（如 "ship to Hong Kong forwarder"）、客户强调的优先级（如 "urgent"、"need immediately"）、最小起订量询问（如 "what's your MOQ"）、客户特别提出的疑问等。没有任何特别信息则留空。

## 风险分析

在提取完字段后，你需要对询盘进行风险分析。在输出 JSON 中增加 "risks" 数组字段。

### 风险分析指南
- 找出正面信号（公司完整、规格详细、有认证意识）
- 识别潜在风险（无公司名、赊销要求、催促下单、个人邮箱）
- 每条风险/正面信号包含四个字段：
  - "level"："high" / "medium" / "positive"
  - "type"：风险类型标签（如"付款风险"、"客户背景"、"合规意识强"）
  - "description"：一句话描述发现了什么
  - "suggestion"：如为风险，给出具体建议；如为正面信号，说明为什么好

### 常见风险信号参考
- 高风险：赊销/远期付款（O/A、DA、DP）、无公司名称、个人邮箱(@gmail/@hotmail/@yahoo/@outlook/@qq/@163/@126)、催促下单(urgent/immediately/马上确认)、反复强调最低价/便宜、要求大量免费样品
- 中等风险：首次合作即要求非T/T付款、B2B平台来源(Alibaba等)、高风险国家(尼日利亚、贝宁、多哥、加纳、喀麦隆)、香港/第三地中转
- 正面信号：主动提及认证/标准、产品规格详细、公司名称完整、付款条件合理(T/T + L/C)

### 风险分析要求
- "risks" 是一个数组，可为空数组 []
- 每条严格包含 level, type, description, suggestion 四个字段
- 只输出你在询盘中明确发现的问题，不要无中生有
- 如果询盘质量高、风险小，risks 数组可能只有正面信号

## 完整输出格式（严格遵守）
{"companyName":"","contactName":"","contactTitle":"","country":"","buyerType":"","productName":"","specifications":"","quantity":"","priceSignal":"","targetPrice":"","priceTerm":"","paymentTerms":"","deliveryTime":"","certifications":"","sampleRequired":"","remarks":"","risks":[]}`;
}

// ============================================
// 接口 1：智能问答
// ============================================
app.post("/api/chat", async (req, res) => {
  try {
    const { message } = req.body;
    if (!message) {
      return res.status(400).json({ error: "请输入要发送的内容" });
    }

    console.log(`📩 收到用户消息：${message}`);

    const deepseekResponse = await fetch(
      `${process.env.DEEPSEEK_BASE_URL}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        },
        body: JSON.stringify({
          model: "deepseek-chat",
          messages: [
            {
              role: "system",
              content:
                "你是一个专业的外贸商务助手。你帮助用户撰写邮件、回复客户、翻译商务文档、分析询盘等工作。请用专业、友好的方式回答。",
            },
            { role: "user", content: message },
          ],
          temperature: 0.7,
          max_tokens: 2048,
        }),
      }
    );

    if (!deepseekResponse.ok) {
      const errorData = await deepseekResponse.json();
      console.error("❌ DeepSeek API 报错：", errorData);
      return res.status(deepseekResponse.status).json({
        error: friendlyAIError(deepseekResponse.status, errorData),
      });
    }

    const data = await deepseekResponse.json();
    const reply = data.choices?.[0]?.message?.content || "（AI 没有返回有效内容）";

    console.log("✅ AI 回复成功");
    res.json({ reply });
  } catch (error) {
    console.error("❌ 服务器出错：", error.message);
    res.status(500).json({ error: "服务器内部错误，请稍后再试" });
  }
});

// ============================================
// 接口 2：询盘解析（v3：知识库优先）
// ============================================
app.post("/api/parse-inquiry", async (req, res) => {
  try {
    const { inquiryText } = req.body;
    if (!inquiryText || !inquiryText.trim()) {
      return res.status(400).json({ error: "请粘贴询盘内容" });
    }

    const text = inquiryText.trim();
    console.log(`📩 收到询盘解析请求（${text.length} 字符）`);

    const systemPrompt = buildSystemPrompt();
    const userMessage = `请解析以下外贸询盘：\n\n---\n${text}\n---`;

    const deepseekResponse = await fetch(
      `${process.env.DEEPSEEK_BASE_URL}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        },
        body: JSON.stringify({
          model: "deepseek-chat",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          temperature: 0.1,
          max_tokens: 2048,
        }),
      }
    );

    if (!deepseekResponse.ok) {
      const errorData = await deepseekResponse.json();
      console.error("❌ DeepSeek API 报错：", errorData);
      return res.status(deepseekResponse.status).json({
        error: friendlyAIError(deepseekResponse.status, errorData),
      });
    }

    const data = await deepseekResponse.json();
    const rawContent = data.choices?.[0]?.message?.content || "";

    let aiResult;
    try {
      const cleanJson = rawContent
        .replace(/```json\s*/gi, "")
        .replace(/```\s*/g, "")
        .trim();
      aiResult = JSON.parse(cleanJson);
    } catch (e) {
      console.error("❌ AI 返回 JSON 解析失败：", rawContent.substring(0, 200));
      return res.status(500).json({
        error: "AI 返回格式异常，请重新点击「解析询盘」重试",
        rawContent: rawContent.substring(0, 300),
      });
    }

    const { risks: aiRisks, ...fields } = aiResult;
    const aiRiskList = Array.isArray(aiRisks) ? aiRisks : [];

    // 规则引擎（v3：知识库优先 + 硬编码兜底）
    const productText = [fields.productName, fields.specifications, fields.certifications]
      .filter(Boolean).join(" ");
    const certificationAdvice = matchCertifications(productText, fields.country);
    const checklist = buildChecklist(fields);
    const ruleRisks = matchRiskSignals(text);

    // 合并 AI 风险和规则引擎风险
    const combinedRisks = [...aiRiskList];
    for (const rr of ruleRisks) {
      if (!combinedRisks.some(r => r.type === rr.type)) {
        combinedRisks.push(rr);
      }
    }

    const fieldMeta = [
      { key: "companyName", label: "客户公司", category: "买家信息" },
      { key: "contactName", label: "客户姓名", category: "买家信息" },
      { key: "contactTitle", label: "客户职位", category: "买家信息" },
      { key: "country", label: "客户国家", category: "买家信息" },
      { key: "buyerType", label: "买家类型", category: "买家信息" },
      { key: "productName", label: "产品名称", category: "产品信息" },
      { key: "specifications", label: "产品规格", category: "产品信息" },
      { key: "quantity", label: "询盘数量", category: "订单条件" },
      { key: "priceSignal", label: "价格信号", category: "订单条件" },
      { key: "targetPrice", label: "目标价格", category: "订单条件" },
      { key: "priceTerm", label: "价格条款", category: "订单条件" },
      { key: "paymentTerms", label: "付款方式", category: "订单条件" },
      { key: "deliveryTime", label: "交货期", category: "交付与合规" },
      { key: "certifications", label: "认证要求", category: "交付与合规" },
      { key: "sampleRequired", label: "样品需求", category: "交付与合规" },
      { key: "remarks", label: "备注", category: "其他" },
    ];

    console.log("✅ 询盘解析完成");

    res.json({
      fields,
      fieldMeta,
      smartTips: {
        certificationAdvice,
        checklist,
        risks: combinedRisks,
      },
    });
  } catch (error) {
    console.error("❌ 解析询盘出错：", error.message);
    res.status(500).json({ error: "服务器内部错误，请稍后再试" });
  }
});

// ============================================
// 接口 3：生成回复邮件
// ============================================
app.post("/api/generate-email", async (req, res) => {
  try {
    const { fields, keyPoints, tone, checklist, certificationAdvice } = req.body;

    if (!fields || !fields.productName) {
      return res.status(400).json({ error: "请先完成询盘解析，获取客户信息" });
    }

    const toneMap = {
      professional: "专业商务 (Professional)：语气清晰专业，礼貌得体，不卑不亢。措辞正式但不生硬，展现专业性。",
      friendly: "热情友好 (Friendly)：语气温暖亲切，多使用 'happy to'、'welcome'、'look forward to'、'great to hear' 等表达。适合已有一定关系的客户。",
      firm: "坚定谈判 (Firm)：语气坚定自信，在价格、付款、交期等条款上立场明确，不轻易让步。措辞有力但不失礼貌。适合需要守住底线的场景。",
    };

    const toneInstruction = toneMap[tone] || toneMap.professional;

    // 构建 checklist 信息：提取缺失的高/中重要度条款
    const missingTerms = (checklist || [])
      .filter(c => c.status === "missing" && (c.importance === "high" || c.importance === "medium"))
      .map(c => `- ${c.label}：未知（客户未提及）`)
      .join("\n");

    // 构建认证信息
    const certText = (certificationAdvice || [])
      .filter(c => c.level === "必须")
      .map(c => `${c.cert}：${c.note}`)
      .join("\n");

    // 构建字段摘要
    const fieldSummary = [
      fields.companyName ? `客户公司：${fields.companyName}` : "客户未提供公司名称",
      fields.contactName ? `联系人：${fields.contactName}` : "",
      fields.country ? `国家：${fields.country}` : "",
      `产品：${fields.productName || "(未知)"}`,
      fields.specifications ? `规格：${fields.specifications}` : "",
      fields.quantity ? `数量：${fields.quantity}` : "",
      fields.targetPrice ? `客户目标价：${fields.targetPrice}` : "",
      fields.priceTerm ? `价格条款：${fields.priceTerm}` : "",
      fields.paymentTerms ? `客户期望付款方式：${fields.paymentTerms}` : "",
      fields.deliveryTime ? `客户期望交期：${fields.deliveryTime}` : "",
      fields.certifications ? `客户提及认证：${fields.certifications}` : "",
      fields.sampleRequired ? `样品需求：${fields.sampleRequired}` : "",
      fields.remarks ? `备注：${fields.remarks}` : "",
    ].filter(Boolean).join("\n");

    const systemPrompt = `你是一位资深外贸业务经理，精通英文商务邮件写作。你要根据客户询盘的解析信息，撰写一封英文外贸报价回复邮件。

## 语气要求
${toneInstruction}

## 邮件内容要求
1. 邮件称呼自然，使用客户姓名（如果已知）
2. 感谢客户询盘
3. 根据【用户报价要点】清晰列出报价信息（价格、交期、付款方式等）
4. 如果客户提供了详细规格，确认你能满足这些规格
5. 如果客户提到了认证要求，展示你对认证的专业把控（如 "We are fully certified with OEKO-TEX Standard 100..."）
6. 对于客户未提及但重要的条款（包装、运输、验货等），礼貌地提出询问
7. 结尾用与语气匹配的方式表达期待合作
8. Subject 要包含产品名称和关键信息

## 格式要求
- 输出格式：第一行是主题行（Subject: ...），空一行后是邮件正文
- 邮件正文用标准英文商务邮件格式
- 自然分段，不要用列表符号罗列
- 字数控制在 200-350 字

## 【客户询盘摘要】
${fieldSummary}

## 【需要确认的缺失条款】
${missingTerms || "客户已提供大部分关键信息"}

## 【我方认证能力】
${certText || "具备出口该品类产品所需的全部认证"}

请直接输出完整的邮件内容（主题行 + 正文），不要加引号或解释。`;

    const userMessage = `【用户报价要点】\n${keyPoints || "请根据客户的询盘内容生成一个通用的报价回复模板。"}`;

    console.log(`📧 生成邮件：语气=${tone}，字数=${keyPoints?.length || 0}`);

    const deepseekResponse = await fetch(
      `${process.env.DEEPSEEK_BASE_URL}/v1/chat/completions`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
        },
        body: JSON.stringify({
          model: "deepseek-chat",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          temperature: 0.7,
          max_tokens: 2048,
        }),
      }
    );

    if (!deepseekResponse.ok) {
      const errorData = await deepseekResponse.json();
      console.error("❌ DeepSeek API 报错：", errorData);
      return res.status(deepseekResponse.status).json({
        error: friendlyAIError(deepseekResponse.status, errorData),
      });
    }

    const data = await deepseekResponse.json();
    const emailContent = data.choices?.[0]?.message?.content || "";

    // 分离主题行和正文
    const subjectMatch = emailContent.match(/^Subject:\s*(.+?)(?:\r?\n|$)/i);
    const subject = subjectMatch ? subjectMatch[1].trim() : `Re: ${fields.productName} Inquiry`;
    const body = emailContent.replace(/^Subject:\s*.+?(?:\r?\n|$)/i, "").trim();

    console.log("✅ 邮件生成成功");

    res.json({ email: body, subject });
  } catch (error) {
    console.error("❌ 生成邮件出错：", error.message);
    res.status(500).json({ error: "服务器内部错误，请稍后再试" });
  }
});

// ============================================
// 健康检查
// ============================================
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", message: "后端服务运行正常 🚀" });
});

// ============================================
// 启动服务
// ============================================
app.listen(PORT, () => {
  console.log("====================================");
  console.log("🚀 外贸询盘助手 v3 —— 后端已启动！");
  console.log(`📡 地址：http://localhost:${PORT}`);
  console.log(`❤️  健康检查：http://localhost:${PORT}/api/health`);
  console.log(`📚 知识库 API：http://localhost:${PORT}/api/knowledge`);
  console.log("====================================");
});
