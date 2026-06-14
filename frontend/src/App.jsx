import { useState, useRef } from "react";
import "./App.css";

// ===== 字段分类图标 =====
const CATEGORY_ICON = {
  买家信息: "👤",
  产品信息: "📦",
  订单条件: "💰",
  "交付与合规": "🚚",
  其他: "📌",
};

// ===== 级别徽章样式映射 =====
const LEVEL_CLASS = {
  必须: "badge-must",
  推荐: "badge-rec",
  建议了解: "badge-info",
  关注: "badge-warn",
};

const IMPORTANCE_CLASS = {
  high: "imp-high",
  medium: "imp-medium",
  low: "imp-low",
};

const RISK_LEVEL_CLASS = {
  high: "risk-high",
  medium: "risk-medium",
  positive: "risk-positive",
};

// ===== 通用友好错误组件 =====
function FriendlyError({ icon, title, message, actionLabel, onAction }) {
  return (
    <div className="friendly-error">
      <div className="friendly-error-icon">{icon}</div>
      <div className="friendly-error-title">{title}</div>
      <div className="friendly-error-message">{message}</div>
      {actionLabel && onAction && (
        <button className="friendly-error-btn" onClick={onAction}>{actionLabel}</button>
      )}
    </div>
  );
}

function App() {
  // ===== 通用状态 =====
  const [mode, setMode] = useState("chat");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // { icon, title, message, actionLabel, onAction } | null

  // ===== 智能问答 =====
  const [input, setInput] = useState("");
  const [reply, setReply] = useState("");
  const inputRef = useRef(null);

  // ===== 询盘解析 =====
  const [inquiryText, setInquiryText] = useState("");
  const [parsedFields, setParsedFields] = useState(null);
  const [fieldMeta, setFieldMeta] = useState([]);
  const [smartTips, setSmartTips] = useState(null);

  // ===== 知识库 =====
  const [kbItems, setKbItems] = useState([]);
  const [kbStats, setKbStats] = useState(null);
  const [kbFilter, setKbFilter] = useState({ type: "", search: "" });
  const [kbEditorMode, setKbEditorMode] = useState(null);
  const [kbUploadPreview, setKbUploadPreview] = useState(null);
  const [kbFormType, setKbFormType] = useState("certification_advice");
  const [kbFormCategory, setKbFormCategory] = useState("general");
  const [kbFormMarket, setKbFormMarket] = useState("all");
  const [kbFormContent, setKbFormContent] = useState("");
  const [kbFormTags, setKbFormTags] = useState([]);
  const [kbTagInput, setKbTagInput] = useState("");
  const [editingItemId, setEditingItemId] = useState(null);
  const [editingContent, setEditingContent] = useState("");
  const fileInputRef = useRef(null);

  // ===== 邮件生成 =====
  const [emailKeyPoints, setEmailKeyPoints] = useState("");
  const [emailTone, setEmailTone] = useState("professional");
  const [generatedEmail, setGeneratedEmail] = useState(null);
  const [emailGenerating, setEmailGenerating] = useState(false);
  const [copySuccess, setCopySuccess] = useState(false);

  // ===== 历史记录 =====
  const [historyItems, setHistoryItems] = useState([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historySearch, setHistorySearch] = useState("");
  const [historyDetail, setHistoryDetail] = useState(null);

  // ===== 清除错误 =====
  const clearError = () => setError(null);

  // ===== 切换模式 =====
  const handleModeSwitch = (newMode) => {
    setMode(newMode);
    clearError();
    setReply("");
    setInput("");
    setInquiryText("");
    setParsedFields(null);
    setSmartTips(null);
    setGeneratedEmail(null);
    setHistoryDetail(null);
    setLoading(false);
    if (newMode === "knowledge") { fetchKnowledgeItems(); fetchKnowledgeStats(); }
    if (newMode === "history") fetchHistory();
  };

  // ===== 智能问答 =====
  const handleSend = async () => {
    const message = input.trim();
    if (!message) return;
    setInput(""); clearError(); setReply(""); setLoading(true);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
      const data = await res.json();
      if (res.ok) setReply(data.reply);
      else setError({ icon: "🤖", title: "AI 暂时无法响应", message: data.error, actionLabel: "重试", onAction: handleSend });
    } catch (_) {
      setError({ icon: "🌐", title: "连接失败", message: "请确认后端服务已启动：在 backend 目录下运行 node server.js，然后刷新页面。", actionLabel: "重新连接", onAction: handleSend });
    } finally { setLoading(false); }
  };

  const handleKeyDown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); } };

  // ===== 知识库 =====
  const fetchKnowledgeItems = async (filter = kbFilter) => {
    try { const p = new URLSearchParams(); if (filter.type) p.append("type", filter.type); if (filter.search) p.append("search", filter.search); const r = await fetch(`/api/knowledge/items?${p}`); const d = await r.json(); setKbItems(d.items || []); } catch (_) {}
  };
  const fetchKnowledgeStats = async () => {
    try { const r = await fetch("/api/knowledge/stats"); setKbStats(await r.json()); } catch (_) {}
  };
  const handleFileUpload = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    clearError(); setKbUploadPreview(null); setLoading(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      const r = await fetch("/api/knowledge/upload", { method: "POST", body: fd });
      const d = await r.json();
      if (r.ok) { setKbUploadPreview({ fileName: d.fileName, extractedText: d.extractedText }); setKbFormContent(d.extractedText); }
      else setError({ icon: "📄", title: "文件解析失败", message: d.error });
    } catch (_) { setError({ icon: "🌐", title: "上传失败", message: "请确认后端已启动" }); }
    finally { setLoading(false); if (fileInputRef.current) fileInputRef.current.value = ""; }
  };
  const handleSaveKnowledgeItem = async () => {
    if (!kbFormContent.trim()) return;
    clearError(); setLoading(true);
    try {
      let r; const body = { type: kbFormType, category: kbFormCategory, market: kbFormMarket, content: kbFormContent, tags: kbFormTags };
      if (editingItemId) {
        r = await fetch(`/api/knowledge/items/${editingItemId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      } else {
        r = await fetch("/api/knowledge/items", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, source: kbUploadPreview ? "file_upload" : "user_input", sourceFile: kbUploadPreview?.fileName || "" }) });
      }
      const d = await r.json();
      if (!r.ok) { setError({ icon: "💾", title: "保存失败", message: d.error }); return; }
      resetKbForm(); await fetchKnowledgeItems(kbFilter); await fetchKnowledgeStats();
    } catch (_) { setError({ icon: "🌐", title: "网络错误", message: "请确认后端已启动" }); }
    finally { setLoading(false); }
  };
  const handleDeleteKnowledgeItem = async (id) => {
    if (!window.confirm("确定要删除这条知识吗？")) return;
    try { await fetch(`/api/knowledge/items/${id}`, { method: "DELETE" }); await fetchKnowledgeItems(kbFilter); await fetchKnowledgeStats(); }
    catch (_) { setError({ icon: "🗑", title: "删除失败", message: "请稍后重试" }); }
  };
  const handleStartEdit = (item) => { setEditingItemId(item.id); setKbFormType(item.type); setKbFormCategory(item.category); setKbFormMarket(item.market); setKbFormContent(item.content); setKbFormTags(item.tags || []); setEditingContent(item.content); };
  const handleCancelEdit = () => { setEditingItemId(null); setEditingContent(""); };
  const resetKbForm = () => { setKbEditorMode(null); setKbUploadPreview(null); setKbFormType("certification_advice"); setKbFormCategory("general"); setKbFormMarket("all"); setKbFormContent(""); setKbFormTags([]); setKbTagInput(""); setEditingItemId(null); setEditingContent(""); };

  // ===== 询盘解析 =====
  const handleParse = async () => {
    if (!inquiryText.trim()) return;
    clearError(); setParsedFields(null); setSmartTips(null); setGeneratedEmail(null); setLoading(true);
    try {
      const r = await fetch("/api/parse-inquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inquiryText }) });
      const d = await r.json();
      if (r.ok) {
        setParsedFields(d.fields); setFieldMeta(d.fieldMeta || []); setSmartTips(d.smartTips || null);
        // 自动保存历史
        try { await fetch("/api/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inquiryText, parsedFields: d.fields, smartTips: d.smartTips }) }); } catch (_) {}
      } else {
        setError({ icon: "🔍", title: "解析失败", message: d.error, actionLabel: "重试", onAction: handleParse });
      }
    } catch (_) {
      setError({ icon: "🌐", title: "连接失败", message: "请确认后端已启动：在 backend 目录下运行 node server.js" });
    } finally { setLoading(false); }
  };

  // ===== 字段分组 =====
  const groupedFields = {};
  for (const meta of fieldMeta) {
    if (!groupedFields[meta.category]) groupedFields[meta.category] = [];
    groupedFields[meta.category].push(meta);
  }

  // ===== 邮件生成 =====
  const handleGenerateEmail = async () => {
    setEmailGenerating(true); setGeneratedEmail(null); setCopySuccess(false);
    try {
      const r = await fetch("/api/generate-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields: parsedFields, keyPoints: emailKeyPoints, tone: emailTone, checklist: smartTips?.checklist || [], certificationAdvice: smartTips?.certificationAdvice || [] }) });
      const d = await r.json();
      if (r.ok) setGeneratedEmail({ subject: d.subject, email: d.email });
      else setError({ icon: "✉️", title: "邮件生成失败", message: d.error });
    } catch (_) { setError({ icon: "🌐", title: "网络错误", message: "请确认后端已启动" }); }
    finally { setEmailGenerating(false); }
  };
  const handleCopyEmail = async () => {
    if (!generatedEmail) return;
    try { await navigator.clipboard.writeText(`Subject: ${generatedEmail.subject}\n\n${generatedEmail.email}`); setCopySuccess(true); setTimeout(() => setCopySuccess(false), 2000); }
    catch (_) { setError({ icon: "📋", title: "复制失败", message: "请手动选中邮件文本后 Ctrl+C" }); }
  };

  // ===== 历史记录 =====
  const fetchHistory = async (search = historySearch) => {
    try {
      const p = new URLSearchParams(); if (search) p.append("search", search);
      const r = await fetch(`/api/history?${p}`); const d = await r.json();
      setHistoryItems(d.items || []); setHistoryTotal(d.total || 0);
    } catch (_) {}
  };
  const handleSaveToHistory = async () => {
    if (!parsedFields) return;
    try {
      const r = await fetch("/api/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inquiryText, parsedFields, smartTips, generatedEmail, emailTone, emailKeyPoints }) });
      if (r.ok) setError({ icon: "📜", title: "已保存", message: "这条询盘已存入历史记录" });
    } catch (_) {}
  };
  const handleDeleteHistory = async (id) => {
    if (!window.confirm("确定删除这条记录？")) return;
    try { await fetch(`/api/history/${id}`, { method: "DELETE" }); await fetchHistory(historySearch); setHistoryDetail(null); }
    catch (_) { setError({ icon: "🗑", title: "删除失败", message: "请稍后重试" }); }
  };
  const handleViewDetail = async (id) => {
    try { const r = await fetch(`/api/history/${id}`); setHistoryDetail(await r.json()); }
    catch (_) { setError({ icon: "📜", title: "读取失败", message: "无法加载历史详情" }); }
  };

  // ===== 标签管理 =====
  const handleAddTag = (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      const tag = kbTagInput.trim().replace(/,/g, "");
      if (tag && !kbFormTags.includes(tag)) setKbFormTags([...kbFormTags, tag]);
      setKbTagInput("");
    }
  };
  const handleRemoveTag = (tag) => { setKbFormTags(kbFormTags.filter((t) => t !== tag)); };

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>🌍 外贸询盘助手</h1>
        <p className="subtitle">AI 驱动的智能外贸询盘分析工具</p>
      </header>

      <nav className="mode-tabs">
        <button className={`mode-tab ${mode === "chat" ? "active" : ""}`} onClick={() => handleModeSwitch("chat")}>💬 智能问答</button>
        <button className={`mode-tab ${mode === "parse" ? "active" : ""}`} onClick={() => handleModeSwitch("parse")}>📋 询盘解析</button>
        <button className={`mode-tab ${mode === "knowledge" ? "active" : ""}`} onClick={() => handleModeSwitch("knowledge")}>📚 知识库</button>
        <button className={`mode-tab ${mode === "history" ? "active" : ""}`} onClick={() => handleModeSwitch("history")}>📜 历史记录</button>
      </nav>

      <main className="app-main">
        {/* 通用错误提示 */}
        {error && (
          <FriendlyError icon={error.icon || "⚠️"} title={error.title || "出错了"} message={error.message || ""} actionLabel={error.actionLabel} onAction={error.onAction} />
        )}

        {/* 通用加载 */}
        {loading && (
          <div className="loading-card">
            <div className="loading-pulse"><span className="loading-pulse-icon">✨</span></div>
            <p>AI 正在思考中…</p>
          </div>
        )}

        {/* ======== 智能问答 ======== */}
        {mode === "chat" && !loading && <>
          {!reply && !error && (
            <div className="examples">
              <p className="examples-title">💡 试试这些：</p>
              <div className="example-tags">
                {["写一封英文邮件回复客户询价", "把这段中文翻译成商务英语", "帮我分析这封外贸询盘靠不靠谱"].map((t) => (
                  <button key={t} className="example-tag" onClick={() => { setInput(t); if (inputRef.current) inputRef.current.focus(); }}>{t}</button>
                ))}
              </div>
            </div>
          )}
          {reply && <div className="reply-card"><div className="reply-header">🤖 AI 回复</div><div className="reply-content">{reply}</div></div>}
        </>}

        {/* ======== 询盘解析 ======== */}
        {mode === "parse" && !loading && <>
          <div className="inquiry-section">
            <textarea className="inquiry-textarea" placeholder="在这里粘贴客户的询盘邮件…&#10;&#10;支持中文和英文，例如：&#10;&#10;Dear Sir/Madam,&#10;We are a home textile importer based in Germany..." value={inquiryText} onChange={(e) => setInquiryText(e.target.value)} rows={12} />
            <button className="parse-button" onClick={handleParse} disabled={!inquiryText.trim()}>🔍 解析询盘</button>
          </div>

          {parsedFields && (
            <div className="parse-result">
              <h2 className="result-title">📋 解析结果</h2>
              {Object.entries(groupedFields).map(([cat, metas]) => (
                <div key={cat} className="field-category">
                  <h3 className="category-title">{CATEGORY_ICON[cat] || ""} {cat}</h3>
                  <div className="field-cards">
                    {metas.map((m) => {
                      const v = parsedFields[m.key]; const empty = v === "" || v === "未提及" || v == null;
                      return (
                        <div key={m.key} className={`field-card ${empty ? "field-missing" : ""}`}>
                          <div className="field-label">{m.label}</div>
                          <div className={`field-value ${empty ? "value-missing" : ""}`}>{empty ? "未提及" : v}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {smartTips && (
            <section className="smart-tips">
              <h2 className="result-title glow">💡 智能提示</h2>
              {smartTips.certificationAdvice?.length > 0 && (
                <div className="tip-panel tip-cert">
                  <h3 className="tip-panel-title">✅ 认证建议</h3>
                  <p className="tip-panel-desc">根据产品类型和目标市场，以下认证可能需要关注：</p>
                  <ul className="tip-list">
                    {smartTips.certificationAdvice.map((it, i) => (
                      <li key={i} className="tip-item">
                        <span className={`level-badge ${LEVEL_CLASS[it.level] || "badge-info"}`}>{it.level}</span>
                        <div className="tip-body"><strong>{it.cert}{it.fromKB && <span className="kb-from-tag">知识库</span>}</strong><p>{it.note}</p></div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {smartTips.checklist?.length > 0 && (
                <div className="tip-panel tip-checklist">
                  <h3 className="tip-panel-title">📝 待确认条款</h3>
                  <p className="tip-panel-desc">报价前建议确认以下条款：</p>
                  <ul className="tip-list">
                    {smartTips.checklist.map((it, i) => (
                      <li key={i} className={`tip-item ${it.status === "provided" ? "item-ok" : ""}`}>
                        <span className={`importance-badge ${IMPORTANCE_CLASS[it.importance] || ""}`}>{it.importance === "high" ? "高" : it.importance === "medium" ? "中" : "低"}</span>
                        <span className={`status-dot ${it.status === "provided" ? "dot-ok" : "dot-miss"}`} />
                        <div className="tip-body"><strong>{it.label}{it.fromKB && <span className="kb-from-tag">知识库</span>}</strong>{it.status === "missing" ? <p className="tip-suggestion">{it.suggestion}</p> : <p className="tip-provided">✅ 已提供</p>}</div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {smartTips.risks?.length > 0 && (
                <div className="tip-panel tip-risk">
                  <h3 className="tip-panel-title">⚠️ 风险提示</h3>
                  <ul className="tip-list">
                    {smartTips.risks.map((it, i) => (
                      <li key={i} className={`tip-item risk-item ${RISK_LEVEL_CLASS[it.level] || ""}`}>
                        <span className={`risk-badge ${RISK_LEVEL_CLASS[it.level] || ""}`}>{it.level === "high" ? "高风险" : it.level === "medium" ? "中等风险" : "正面信号"}</span>
                        <div className="tip-body"><strong>{it.type}{it.fromKB && <span className="kb-from-tag">知识库</span>}</strong><p>{it.description || it.suggestion}</p></div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {parsedFields && (
            <section className="email-gen-panel">
              <h2 className="result-title">💌 生成回复邮件</h2>
              <div className="email-gen-form">
                <div className="email-gen-row">
                  <div className="kb-form-group" style={{ flex: 1 }}>
                    <label className="kb-form-label">我的报价要点（选填，越具体邮件越精确）</label>
                    <textarea className="kb-form-textarea" style={{ minHeight: 80 }} value={emailKeyPoints} onChange={(e) => setEmailKeyPoints(e.target.value)} placeholder="示例：&#10;Price: USD 4.20/pc FOB Ningbo&#10;Delivery: 60 days&#10;Payment: 30% T/T + 70% B/L&#10;MOQ: 3,000 pcs&#10;认证：已取得 OEKO-TEX、REACH" />
                  </div>
                </div>
                <div className="email-tone-bar">
                  <span className="kb-form-label" style={{ margin: 0 }}>邮件语气：</span>
                  <button className={`email-tone-btn ${emailTone === "professional" ? "tone-active" : ""}`} onClick={() => setEmailTone("professional")}>💼 专业</button>
                  <button className={`email-tone-btn ${emailTone === "friendly" ? "tone-active" : ""}`} onClick={() => setEmailTone("friendly")}>🤝 热情</button>
                  <button className={`email-tone-btn ${emailTone === "firm" ? "tone-active" : ""}`} onClick={() => setEmailTone("firm")}>✊ 坚定</button>
                  <button className="kb-btn-primary" onClick={handleGenerateEmail} disabled={emailGenerating} style={{ marginLeft: "auto" }}>{emailGenerating ? "生成中…" : "✨ 生成邮件"}</button>
                </div>
              </div>
              {generatedEmail && (
                <div className="email-preview-card">
                  <div className="email-preview-header"><span>📧 {generatedEmail.subject}</span><button className="kb-btn-sm" onClick={handleCopyEmail}>{copySuccess ? "✅ 已复制" : "📋 一键复制"}</button></div>
                  <div className="email-preview-body">{generatedEmail.email}</div>
                </div>
              )}
              <div style={{ textAlign: "right", marginTop: 8 }}>
                <button className="kb-btn-sm" onClick={handleSaveToHistory}>📜 保存到历史记录</button>
              </div>
            </section>
          )}
        </>}

        {/* ======== 知识库 ======== */}
        {mode === "knowledge" && !loading && (
          <section className="knowledge-layout">
            <div className="kb-import-actions">
              <button className="kb-action-btn" onClick={() => { resetKbForm(); setKbEditorMode("upload"); }}>📁 上传文件</button>
              <button className="kb-action-btn" onClick={() => { resetKbForm(); setKbEditorMode("manual"); }}>📝 手写输入</button>
            </div>

            {kbEditorMode === "upload" && (
              <div className="kb-editor-panel">
                <h3 className="kb-editor-title">📁 上传文件提取知识</h3>
                {!kbUploadPreview ? (
                  <div className="kb-file-upload-area" onClick={() => fileInputRef.current?.click()}>
                    <input type="file" ref={fileInputRef} accept=".pdf,.docx,.doc,.xlsx,.xls,.txt,.md,.csv" onChange={handleFileUpload} />
                    <div className="kb-upload-icon">📤</div><div className="kb-upload-text">点击选择文件或拖拽到此处</div><div className="kb-upload-hint">支持 PDF / Word / Excel / 纯文本，最大 20MB</div>
                  </div>
                ) : (
                  <>
                    <div className="kb-extract-info">已从 <strong>{kbUploadPreview.fileName}</strong> 中提取 {kbUploadPreview.extractedText.length} 个字符：</div>
                    <div className="kb-extract-preview">{kbUploadPreview.extractedText}</div>
                  </>
                )}
                {kbUploadPreview && (
                  <>
                    <div className="kb-form-group"><label className="kb-form-label">条目类型</label><select className="kb-form-select" value={kbFormType} onChange={(e) => setKbFormType(e.target.value)}><option value="certification_advice">认证建议</option><option value="terms_checklist">条款注意点</option><option value="risk_signal">风险信号</option><option value="general_knowledge">通用知识</option></select></div>
                    <div style={{ display: "flex", gap: 12 }}>
                      <div className="kb-form-group" style={{ flex: 1 }}><label className="kb-form-label">产品分类</label><select className="kb-form-select" value={kbFormCategory} onChange={(e) => setKbFormCategory(e.target.value)}><option value="textiles">纺织品</option><option value="foodContact">食品接触</option><option value="nonWoven">无纺布/包装</option><option value="general">通用</option></select></div>
                      <div className="kb-form-group" style={{ flex: 1 }}><label className="kb-form-label">目标市场</label><select className="kb-form-select" value={kbFormMarket} onChange={(e) => setKbFormMarket(e.target.value)}><option value="eu">欧盟</option><option value="us">美国</option><option value="all">通用</option></select></div>
                    </div>
                    <div className="kb-form-group"><label className="kb-form-label">标签（按 Enter 添加）</label><div className="kb-tag-input-wrap">{kbFormTags.map((t) => <span key={t} className="kb-tag-chip">{t}<span className="kb-tag-remove" onClick={() => handleRemoveTag(t)}>×</span></span>)}<input className="kb-tag-input" value={kbTagInput} onChange={(e) => setKbTagInput(e.target.value)} onKeyDown={handleAddTag} placeholder="输入后回车…" /></div></div>
                    <div className="kb-btn-group"><button className="kb-btn-primary" onClick={handleSaveKnowledgeItem} disabled={!kbFormContent.trim()}>✅ 确认导入知识库</button><button className="kb-btn-secondary" onClick={resetKbForm}>取消</button></div>
                  </>
                )}
              </div>
            )}

            {kbEditorMode === "manual" && (
              <div className="kb-editor-panel">
                <h3 className="kb-editor-title">📝 手写知识条目</h3>
                <div className="kb-form-group"><label className="kb-form-label">条目类型</label><select className="kb-form-select" value={kbFormType} onChange={(e) => setKbFormType(e.target.value)}><option value="certification_advice">认证建议</option><option value="terms_checklist">条款注意点</option><option value="risk_signal">风险信号</option><option value="general_knowledge">通用知识</option></select></div>
                <div style={{ display: "flex", gap: 12 }}>
                  <div className="kb-form-group" style={{ flex: 1 }}><label className="kb-form-label">产品分类</label><select className="kb-form-select" value={kbFormCategory} onChange={(e) => setKbFormCategory(e.target.value)}><option value="textiles">纺织品</option><option value="foodContact">食品接触</option><option value="nonWoven">无纺布/包装</option><option value="general">通用</option></select></div>
                  <div className="kb-form-group" style={{ flex: 1 }}><label className="kb-form-label">目标市场</label><select className="kb-form-select" value={kbFormMarket} onChange={(e) => setKbFormMarket(e.target.value)}><option value="eu">欧盟</option><option value="us">美国</option><option value="all">通用</option></select></div>
                </div>
                <div className="kb-form-group"><label className="kb-form-label">内容</label><textarea className="kb-form-textarea" value={kbFormContent} onChange={(e) => setKbFormContent(e.target.value)} placeholder="输入你的行业知识…" /></div>
                <div className="kb-form-group"><label className="kb-form-label">标签（按 Enter 添加）</label><div className="kb-tag-input-wrap">{kbFormTags.map((t) => <span key={t} className="kb-tag-chip">{t}<span className="kb-tag-remove" onClick={() => handleRemoveTag(t)}>×</span></span>)}<input className="kb-tag-input" value={kbTagInput} onChange={(e) => setKbTagInput(e.target.value)} onKeyDown={handleAddTag} placeholder="输入后回车…" /></div></div>
                <div className="kb-btn-group"><button className="kb-btn-primary" onClick={handleSaveKnowledgeItem} disabled={!kbFormContent.trim()}>💾 保存知识条目</button><button className="kb-btn-secondary" onClick={resetKbForm}>取消</button></div>
              </div>
            )}

            <div className="kb-filter-bar">
              <select className="kb-form-select" style={{ width: "auto", minWidth: 130 }} value={kbFilter.type} onChange={(e) => { const f = { ...kbFilter, type: e.target.value }; setKbFilter(f); fetchKnowledgeItems(f); }}>
                <option value="">全部类型</option><option value="certification_advice">认证建议</option><option value="terms_checklist">条款注意点</option><option value="risk_signal">风险信号</option><option value="general_knowledge">通用知识</option>
              </select>
              <input className="kb-form-input" style={{ flex: 1, minWidth: 150 }} placeholder="搜索知识库…" value={kbFilter.search} onChange={(e) => { const f = { ...kbFilter, search: e.target.value }; setKbFilter(f); }} onKeyDown={(e) => { if (e.key === "Enter") fetchKnowledgeItems(kbFilter); }} />
              <button className="kb-btn-sm" onClick={() => fetchKnowledgeItems(kbFilter)}>🔍 搜索</button>
            </div>

            {kbStats && (
              <div className="kb-stats-bar">
                <span className="kb-stat-item">📊 共 <strong>{kbStats.total}</strong> 条</span>
                {Object.entries(kbStats.byType || {}).map(([t, c]) => <span key={t} className="kb-stat-item">{t === "certification_advice" ? "✅" : t === "terms_checklist" ? "📝" : t === "risk_signal" ? "⚠️" : "📌"} <strong>{c}</strong></span>)}
              </div>
            )}

            <div className="kb-item-list">
              {kbItems.length === 0 && <div className="kb-empty"><div className="kb-empty-icon">📭</div><p>知识库还没有条目，上传文件或手写输入来添加第一条吧</p></div>}
              {kbItems.map((item) => (
                <div key={item.id} className="kb-item-card">
                  {editingItemId === item.id ? (
                    <div className="kb-edit-inline"><textarea className="kb-form-textarea" value={editingContent} onChange={(e) => { setEditingContent(e.target.value); setKbFormContent(e.target.value); }} /><div className="kb-btn-group"><button className="kb-btn-primary" onClick={handleSaveKnowledgeItem}>💾 保存修改</button><button className="kb-btn-secondary" onClick={handleCancelEdit}>取消</button></div></div>
                  ) : (
                    <>
                      <div className="kb-item-header">
                        <span className={`kb-item-type-badge ${item.type === "certification_advice" ? "kb-type-cert" : item.type === "terms_checklist" ? "kb-type-terms" : item.type === "risk_signal" ? "kb-type-risk" : "kb-type-general"}`}>{item.type === "certification_advice" ? "认证" : item.type === "terms_checklist" ? "条款" : item.type === "risk_signal" ? "风险" : "通用"}</span>
                        <span className="kb-source-badge">{item.source === "file_upload" ? `📁 ${item.sourceFile || "文件导入"}` : item.source === "seed" ? "🌱 初始数据" : "✍️ 手写"}</span>
                        <span className="kb-item-meta" style={{ marginLeft: "auto" }}>{new Date(item.updatedAt).toLocaleDateString("zh-CN")}</span>
                      </div>
                      <div className="kb-item-content">{item.content}</div>
                      {item.tags?.length > 0 && <div className="kb-item-tags">{item.tags.map((t) => <span key={t} className="kb-item-tag">{t}</span>)}</div>}
                      <div className="kb-item-actions"><button className="kb-btn-sm" onClick={() => handleStartEdit(item)}>✏️ 编辑</button><button className="kb-btn-danger" onClick={() => handleDeleteKnowledgeItem(item.id)}>🗑 删除</button></div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ======== 历史记录 ======== */}
        {mode === "history" && !loading && (
          <section className="history-layout">
            {historyDetail ? (
              <div className="history-detail">
                <div className="history-detail-header">
                  <button className="history-detail-back" onClick={() => setHistoryDetail(null)}>← 返回列表</button>
                  <span className="history-card-date">{new Date(historyDetail.createdAt).toLocaleString("zh-CN")}</span>
                </div>

                <h3 style={{ fontSize: 14, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 8 }}>原始询盘</h3>
                <div className="history-original-inquiry">{historyDetail.inquiryText}</div>

                <h2 className="result-title">📋 解析结果</h2>
                {historyDetail.parsedFields && Object.entries(
                  (() => {
                    const meta = [
                      { key: "companyName", label: "客户公司", category: "买家信息" },{ key: "contactName", label: "客户姓名", category: "买家信息" },{ key: "contactTitle", label: "客户职位", category: "买家信息" },{ key: "country", label: "客户国家", category: "买家信息" },{ key: "buyerType", label: "买家类型", category: "买家信息" },
                      { key: "productName", label: "产品名称", category: "产品信息" },{ key: "specifications", label: "产品规格", category: "产品信息" },
                      { key: "quantity", label: "询盘数量", category: "订单条件" },{ key: "priceSignal", label: "价格信号", category: "订单条件" },{ key: "targetPrice", label: "目标价格", category: "订单条件" },{ key: "priceTerm", label: "价格条款", category: "订单条件" },{ key: "paymentTerms", label: "付款方式", category: "订单条件" },
                      { key: "deliveryTime", label: "交货期", category: "交付与合规" },{ key: "certifications", label: "认证要求", category: "交付与合规" },{ key: "sampleRequired", label: "样品需求", category: "交付与合规" },{ key: "remarks", label: "备注", category: "其他" },
                    ];
                    const g = {};
                    for (const m of meta) { if (!g[m.category]) g[m.category] = []; g[m.category].push(m); }
                    return g;
                  })()
                ).map(([cat, metas]) => (
                  <div key={cat} className="field-category">
                    <h3 className="category-title">{CATEGORY_ICON[cat] || ""} {cat}</h3>
                    <div className="field-cards">
                      {metas.map((m) => {
                        const v = historyDetail.parsedFields[m.key]; const empty = v === "" || v === "未提及" || v == null;
                        return <div key={m.key} className={`field-card ${empty ? "field-missing" : ""}`}><div className="field-label">{m.label}</div><div className={`field-value ${empty ? "value-missing" : ""}`}>{empty ? "未提及" : v}</div></div>;
                      })}
                    </div>
                  </div>
                ))}

                {historyDetail.generatedEmail && (
                  <div className="email-preview-card" style={{ marginTop: 16 }}>
                    <div className="email-preview-header"><span>📧 {historyDetail.generatedEmail.subject}</span></div>
                    <div className="email-preview-body">{historyDetail.generatedEmail.email}</div>
                  </div>
                )}
                <div style={{ marginTop: 12 }}><button className="kb-btn-danger" onClick={() => handleDeleteHistory(historyDetail.id)}>🗑 删除此记录</button></div>
              </div>
            ) : (
              <>
                <div className="history-search-bar">
                  <input className="kb-form-input" style={{ flex: 1 }} placeholder="搜索历史记录…（客户名 / 产品名）" value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") fetchHistory(historySearch); }} />
                  <button className="kb-btn-sm" onClick={() => fetchHistory(historySearch)}>🔍 搜索</button>
                </div>
                <div className="kb-stats-bar"><span className="kb-stat-item">📜 共 <strong>{historyTotal}</strong> 条记录</span></div>
                <div className="history-list">
                  {historyItems.length === 0 && <div className="kb-empty"><div className="kb-empty-icon">📭</div><p>还没有历史记录，去「询盘解析」解析一封询盘吧</p></div>}
                  {historyItems.map((r) => (
                    <div key={r.id} className="history-card" onClick={() => handleViewDetail(r.id)}>
                      <div className="history-card-header">
                        <span className="history-card-title">{r.parsedFields?.productName || "未知产品"} {r.parsedFields?.companyName ? `— ${r.parsedFields.companyName}` : ""}</span>
                        <span className="history-card-date">{new Date(r.createdAt).toLocaleString("zh-CN")}</span>
                      </div>
                      <div className="history-card-preview">{r.inquiryText?.substring(0, 120)}{r.inquiryText?.length > 120 ? "…" : ""}</div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </main>

      {/* 底部输入区 */}
      {mode === "chat" && (
        <footer className="app-footer">
          <div className="input-row">
            <textarea ref={inputRef} className="input-box" placeholder="在这里输入你的外贸问题（比如：写一封询价回复邮件）" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={handleKeyDown} rows={3} disabled={loading} />
            <button className="send-button" onClick={handleSend} disabled={loading || !input.trim()}>{loading ? "发送中…" : "发送 ✈️"}</button>
          </div>
          <p className="input-hint">按 Enter 发送 · Shift + Enter 换行</p>
        </footer>
      )}
    </div>
  );
}

export default App;
