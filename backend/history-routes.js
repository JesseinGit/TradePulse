// ============================================
// 历史记录 — API 路由
// 存储：backend/history-store.json
// ============================================

const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const router = express.Router();

const STORE_PATH = path.join(__dirname, "history-store.json");

function loadStore() {
  if (!fs.existsSync(STORE_PATH)) return { records: [] };
  try { return JSON.parse(fs.readFileSync(STORE_PATH, "utf-8")); }
  catch (_) { return { records: [] }; }
}

function saveStore(store) {
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf-8");
}

function generateId() {
  return "h_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex");
}

// GET /api/history — 获取历史列表
router.get("/", (req, res) => {
  try {
    const store = loadStore();
    let records = store.records;

    if (req.query.search) {
      const kw = req.query.search.toLowerCase();
      records = records.filter(r =>
        (r.parsedFields?.companyName || "").toLowerCase().includes(kw) ||
        (r.parsedFields?.productName || "").toLowerCase().includes(kw) ||
        (r.parsedFields?.contactName || "").toLowerCase().includes(kw) ||
        (r.inquiryText || "").toLowerCase().includes(kw)
      );
    }

    records.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    const page = parseInt(req.query.page) || 1;
    const pageSize = parseInt(req.query.pageSize) || 20;
    const total = records.length;
    const items = records.slice((page - 1) * pageSize, page * pageSize);

    res.json({ items, total, page, pageSize });
  } catch (e) {
    res.status(500).json({ error: "读取历史记录失败：" + e.message });
  }
});

// POST /api/history — 保存一条记录
router.post("/", (req, res) => {
  try {
    const store = loadStore();
    const { inquiryText, parsedFields, smartTips, generatedEmail, emailTone, emailKeyPoints } = req.body;

    if (!inquiryText || !parsedFields) {
      return res.status(400).json({ error: "缺少必要信息" });
    }

    const record = {
      id: generateId(),
      inquiryText,
      parsedFields,
      smartTips: smartTips || null,
      generatedEmail: generatedEmail || null,
      emailTone: emailTone || "",
      emailKeyPoints: emailKeyPoints || "",
      createdAt: new Date().toISOString(),
    };

    store.records.push(record);

    // 最多保留 200 条
    if (store.records.length > 200) {
      store.records = store.records.slice(-200);
    }

    saveStore(store);
    res.status(201).json({ id: record.id, message: "已保存到历史记录" });
  } catch (e) {
    res.status(500).json({ error: "保存历史记录失败：" + e.message });
  }
});

// GET /api/history/:id — 获取单条详情
router.get("/:id", (req, res) => {
  try {
    const store = loadStore();
    const record = store.records.find(r => r.id === req.params.id);
    if (!record) return res.status(404).json({ error: "记录不存在" });
    res.json(record);
  } catch (e) {
    res.status(500).json({ error: "读取记录失败：" + e.message });
  }
});

// DELETE /api/history/:id — 删除一条记录
router.delete("/:id", (req, res) => {
  try {
    const store = loadStore();
    const idx = store.records.findIndex(r => r.id === req.params.id);
    if (idx === -1) return res.status(404).json({ error: "记录不存在" });
    store.records.splice(idx, 1);
    saveStore(store);
    res.json({ message: "已删除" });
  } catch (e) {
    res.status(500).json({ error: "删除失败：" + e.message });
  }
});

module.exports = router;
