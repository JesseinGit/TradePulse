# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Identity

TradePulse（外贸询盘助手）— AI-driven foreign trade inquiry analysis tool. Parses inquiry emails into 16 structured fields, cross-references certifications/terms/risks via a rule engine, and generates professional reply emails in selectable tones.

## Quick Start

```bash
# Terminal 1 — Backend (port 3001)
cd backend && node server.js

# Terminal 2 — Frontend (port 5173, proxies /api → localhost:3001)
cd frontend && npx vite --host
```

Requires `backend/.env` with `DEEPSEEK_API_KEY=sk-...` (gitignored). Template at `backend/.env.example`.

## Architecture

### Hybrid AI + Rule Engine

The core parsing endpoint `POST /api/parse-inquiry` runs three layers:

1. **AI (DeepSeek Chat)** — temperature 0.1, strict system prompt defines 16 JSON fields + risk analysis. Output sanitized (Markdown fences stripped) before `JSON.parse`.
2. **Rule Engine** — Three server-side functions match certifications (`matchCertifications`), check missing terms (`buildChecklist`), and scan risk patterns (`matchRiskSignals`). Each function checks the knowledge base first, then falls back to hardcoded maps.
3. **Merge** — AI risks and rule-engine risks are de-duplicated and combined.

### API Routes

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/api/chat` | General AI chat |
| POST | `/api/parse-inquiry` | Full inquiry parsing (AI + rule engine + KB) |
| POST | `/api/generate-email` | Generate reply email (tones: professional/friendly/firm) |
| GET | `/api/health` | Health check |
| GET/POST/PUT/DELETE | `/api/knowledge/items*` | Knowledge base CRUD |
| POST | `/api/knowledge/upload` | File upload → text extraction (PDF/Word/Excel/TXT) |
| POST | `/api/knowledge/import` | Batch import KB items |
| GET/POST/DELETE | `/api/history*` | History record CRUD |

### Data Storage

No database — everything is local JSON files:
- `backend/knowledge-store.json` — `{ items: [...], settings: {...} }`
- `backend/history-store.json` — `{ records: [...] }` (capped at 200)

IDs use `Date.now() + crypto.randomBytes(3).toString("hex")` with prefixes `k_` / `h_`.

### Frontend Structure

Single-file monolithic component: `frontend/src/App.jsx` (4 tabs: chat / parse / knowledge / history). Zero third-party UI libs. All CSS hand-written in `App.css` + `index.css`. Vite dev server proxies `/api` → `localhost:3001`.

### Design System

- Fonts: Cormorant Garamond (display) + Work Sans (body), loaded from Google Fonts
- Palette: warm white `#F9F7F3`, rose-copper `#C2876F`, muted sage `#879E8A`, amber `#C49A4C`
- Border-radius: 4px (cards), 3px (buttons/inputs)
- Component naming: `kb-*` = knowledge base, field cards use 1px grid gaps

## Key Patterns

- **AI error handling**: `friendlyAIError(status, errorData)` maps HTTP 401/429/502/503 to Chinese actionable messages
- **KB priority**: All rule engine functions observe "KB first, hardcoded fallback second" — user-added knowledge items override built-in rules
- **Temperature strategy**: 0.1 for structured extraction, 0.7 for creative generation (chat/email)
- **DeepSeek API**: Called via Node built-in `fetch`, OpenAI-compatible format, no SDK dependency
