// ============================================
// 行业知识库 — API 路由
// 功能：知识条目 CRUD、文件上传与文字提取、知识库加载
// ============================================

const express = require("express");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const router = express.Router();

// ---------- multer 配置 ----------
const uploadDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}
const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, Date.now() + "-" + Math.round(Math.random() * 1e9) + ext);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB
  fileFilter: (_req, file, cb) => {
    const allowed = [
      ".pdf", ".docx", ".doc",
      ".xlsx", ".xls",
      ".txt", ".md", ".csv", ".html",
    ];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`不支持的文件格式：${ext}。支持：PDF/Word/Excel/纯文本`));
    }
  },
});

// ---------- 知识库存储路径 ----------
const STORE_PATH = path.join(__dirname, "knowledge-store.json");

// ---------- 读取知识库 ----------
function loadStore() {
  if (!fs.existsSync(STORE_PATH)) {
    return { items: [], settings: { autoReferenceEnabled: true } };
  }
  try {
    return JSON.parse(fs.readFileSync(STORE_PATH, "utf-8"));
  } catch (_e) {
    return { items: [], settings: { autoReferenceEnabled: true } };
  }
}

// ---------- 写入知识库 ----------
function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf-8");
}

// ---------- 生成 ID ----------
function generateId() {
  return "k_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex");
}

// ============================================
// 公开函数：加载知识库（供 server.js 调用）
// ============================================
function loadKnowledgeBase() {
  const store = loadStore();
  if (!store.settings.autoReferenceEnabled) {
    return { items: [], settings: store.settings };
  }
  return store;
}

// ============================================
// GET /api/knowledge/items — 获取知识条目列表
// ============================================
router.get("/items", (_req, res) => {
  try {
    const store = loadStore();
    let items = store.items;

    // 筛选
    if (_req.query.type) {
      items = items.filter((i) => i.type === _req.query.type);
    }
    if (_req.query.category) {
      items = items.filter((i) => i.category === _req.query.category);
    }
    if (_req.query.market) {
      items = items.filter((i) => i.market === _req.query.market);
    }
    if (_req.query.search) {
      const kw = _req.query.search.toLowerCase();
      items = items.filter(
        (i) =>
          i.content.toLowerCase().includes(kw) ||
          i.tags.some((t) => t.toLowerCase().includes(kw)) ||
          (i.sourceFile || "").toLowerCase().includes(kw)
      );
    }

    // 按更新时间倒序
    items.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    res.json({ items, total: items.length, settings: store.settings });
  } catch (e) {
    res.status(500).json({ error: "读取知识库失败：" + e.message });
  }
});

// ============================================
// POST /api/knowledge/items — 新增知识条目
// ============================================
router.post("/items", (req, res) => {
  try {
    const store = loadStore();
    const { type, category, market, content, tags, source, sourceFile } = req.body;

    if (!content || !content.trim()) {
      return res.status(400).json({ error: "内容不能为空" });
    }
    if (!["certification_advice", "terms_checklist", "risk_signal", "general_knowledge"].includes(type)) {
      return res.status(400).json({ error: "无效的条目类型" });
    }

    const item = {
      id: generateId(),
      type: type || "general_knowledge",
      category: category || "general",
      market: market || "all",
      content: content.trim(),
      source: source || "user_input",
      sourceFile: sourceFile || "",
      tags: Array.isArray(tags) ? tags : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    store.items.push(item);
    saveStore(store);

    res.status(201).json({ item, message: "知识条目已保存" });
  } catch (e) {
    res.status(500).json({ error: "保存失败：" + e.message });
  }
});

// ============================================
// PUT /api/knowledge/items/:id — 修改知识条目
// ============================================
router.put("/items/:id", (req, res) => {
  try {
    const store = loadStore();
    const idx = store.items.findIndex((i) => i.id === req.params.id);

    if (idx === -1) {
      return res.status(404).json({ error: "条目不存在" });
    }

    const { type, category, market, content, tags } = req.body;
    const item = store.items[idx];

    if (type) item.type = type;
    if (category) item.category = category;
    if (market) item.market = market;
    if (content !== undefined) item.content = content.trim();
    if (tags !== undefined) item.tags = Array.isArray(tags) ? tags : [];
    item.updatedAt = new Date().toISOString();

    saveStore(store);
    res.json({ item, message: "知识条目已更新" });
  } catch (e) {
    res.status(500).json({ error: "更新失败：" + e.message });
  }
});

// ============================================
// DELETE /api/knowledge/items/:id — 删除知识条目
// ============================================
router.delete("/items/:id", (req, res) => {
  try {
    const store = loadStore();
    const idx = store.items.findIndex((i) => i.id === req.params.id);

    if (idx === -1) {
      return res.status(404).json({ error: "条目不存在" });
    }

    const removed = store.items.splice(idx, 1)[0];
    saveStore(store);

    res.json({ item: removed, message: "知识条目已删除" });
  } catch (e) {
    res.status(500).json({ error: "删除失败：" + e.message });
  }
});

// ============================================
// POST /api/knowledge/upload — 上传文件并提取文字
// ============================================
router.post("/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "请选择要上传的文件" });
    }

    const filePath = req.file.path;
    const originalName = req.file.originalname;
    const ext = path.extname(originalName).toLowerCase();

    let extractedText = "";

    // ---- Word (.docx) ----
    if ([".docx", ".doc"].includes(ext)) {
      const mammoth = require("mammoth");
      const result = await mammoth.extractRawText({ path: filePath });
      extractedText = result.value || "";
    }
    // ---- Excel (.xlsx / .xls) ----
    else if ([".xlsx", ".xls"].includes(ext)) {
      const XLSX = require("xlsx");
      const workbook = XLSX.readFile(filePath);
      const texts = [];
      for (const sheetName of workbook.SheetNames) {
        const sheet = workbook.Sheets[sheetName];
        const csvText = XLSX.utils.sheet_to_csv(sheet);
        if (csvText.trim()) {
          texts.push(`[Sheet: ${sheetName}]\n${csvText}`);
        }
      }
      extractedText = texts.join("\n\n");
    }
    // ---- PDF ----
    else if (ext === ".pdf") {
      const pdfParse = require("pdf-parse");
      const buffer = fs.readFileSync(filePath);
      const data = await pdfParse(buffer);
      extractedText = data.text || "";
    }
    // ---- 纯文本 ----
    else {
      extractedText = fs.readFileSync(filePath, "utf-8");
    }

    // 清理上传的临时文件
    try { fs.unlinkSync(filePath); } catch (_) {}

    if (!extractedText.trim()) {
      return res.status(400).json({ error: "未能从文件中提取到文字内容，请确认文件不是纯图片扫描版" });
    }

    res.json({
      fileName: originalName,
      extractedText: extractedText.trim(),
      charCount: extractedText.trim().length,
      message: `已从 ${originalName} 中提取 ${extractedText.trim().length} 个字符`,
    });
  } catch (e) {
    // 清理临时文件
    try { fs.unlinkSync(req.file.path); } catch (_) {}
    res.status(500).json({ error: "文件解析失败：" + e.message });
  }
});

// ============================================
// POST /api/knowledge/import — 批量导入文字为知识条目
// ============================================
router.post("/import", (req, res) => {
  try {
    const { items: importItems } = req.body;
    if (!Array.isArray(importItems) || importItems.length === 0) {
      return res.status(400).json({ error: "请提供要导入的知识条目" });
    }

    const store = loadStore();
    let imported = 0;

    for (const raw of importItems) {
      if (!raw.content || !raw.content.trim()) continue;
      if (!["certification_advice", "terms_checklist", "risk_signal", "general_knowledge"].includes(raw.type)) {
        continue;
      }

      store.items.push({
        id: generateId(),
        type: raw.type,
        category: raw.category || "general",
        market: raw.market || "all",
        content: raw.content.trim(),
        source: raw.source || "user_input",
        sourceFile: raw.sourceFile || "",
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      imported++;
    }

    saveStore(store);
    res.json({ imported, total: store.items.length, message: `成功导入 ${imported} 条知识` });
  } catch (e) {
    res.status(500).json({ error: "导入失败：" + e.message });
  }
});

// ============================================
// GET /api/knowledge/stats — 知识库统计
// ============================================
router.get("/stats", (_req, res) => {
  try {
    const store = loadStore();
    const stats = {
      total: store.items.length,
      byType: {},
      byCategory: {},
      byMarket: {},
      bySource: {},
    };

    for (const item of store.items) {
      stats.byType[item.type] = (stats.byType[item.type] || 0) + 1;
      stats.byCategory[item.category] = (stats.byCategory[item.category] || 0) + 1;
      stats.byMarket[item.market] = (stats.byMarket[item.market] || 0) + 1;
      stats.bySource[item.source] = (stats.bySource[item.source] || 0) + 1;
    }

    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: "统计失败：" + e.message });
  }
});

// ============================================
// 导出
// ============================================
module.exports = { router, loadKnowledgeBase };
