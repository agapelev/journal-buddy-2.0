# STATUS PROJECT — journal-buddy-2.0

> *«Дело, сделанное в пристройке, — уже полдела в хоромах»* — о том, что стабильно работающий прод важнее новых идей.

## Дата проверки: 2026-12-06 — ✅ PRODUCTION WORKS

Подтверждено Левом вживую на проде: вход по ключу, ответы Gemini, синхронизация записей в KV — всё работает.

### Что работает в проде (Vercel + Upstash KV)

- **Авторизация:** двухэтапная (identity + Google check), HMAC-cookie `journal_session` 8 ч, rate-limit 5/15 мин, same-origin на всех мутациях.
- **Журналы:** 3 шт (`dev_log`, `shekinah`, `ai_insights`), записи/Q&A с `kind`, `id`, `pinned`.
- **Функции записей:** Markdown-рендер с предпросмотром, редактирование, pin/unpin, удаление по одной и «Удалить все записи».
- **AI:** `gemini-2.5-flash`, `temperature 0.7`, `maxOutputTokens 8192`, retry ×3 на 429/5xx, таймаут 25 с, `maxDuration` 30 с.
- **Хранилище:** Vercel KV `upstash-kv-emerald-park` (Pay As You Go), ключ `journal_v2_<sha256>`; localStorage — офлайн-страховка.
- **Ретенция:** cron `GET /api/entries/prune` ежедневно **03:00 по Алматы (22:00 UTC)**, Bearer `CRON_SECRET`; записи >90 дней удаляются, `pinned` — никогда. Дополнительно prune при каждом save.

### Проверки (локально, 06.12)

- `npm test -- --run` — **30/30** ✅
- `npx tsc --noEmit -p tsconfig.app.json` — чисто ✅
- `npx eslint src tests` — чисто ✅
- `npm run build` — успешно, без budget-warnings ✅

### Env-переменные в Vercel (Production+Preview)

`GEMINI_API_KEY`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `KV_URL`, `KV_REST_API_READ_ONLY_TOKEN`, `REDIS_URL`, `CRON_SECRET` (Production).

### Коммиты сессии

`93accb6` → `aadf632` → `3b65757` → `e2e3046` → `6b36d74` (+ финальный docs-коммит).

---

## ⏸ ТОЧКА ОСТАНОВА — 2026-12-06 (объявлена Левом)

**«Победа над духами Vercel» зафиксирована.** Сессия закрыта, прод стабилен.

### Открытые идеи на следующую сессию

1. **Convex DB** — Лев подумывает мигрировать журнал на Convex (как в `journal-of-thoughts`, где уже работает `robust-cormorant-42`). Обсудить: та же БД для двух журналов или отдельная.
2. Кнопка «🧹 Очистить >90 дней» в UI (ручной prune уже доступен через POST, но не выведен в интерфейс).
3. Возможно вернуть постоянную сессию (сейчас при каждом запуске — forced logout и повторный ввод ключа; осознанное решение, задокументировано в DEVELOPMENT.md).

### Что НЕ проверено в проде

- Первый реальный прогон cron (завтра 22:00 UTC) — после него проверить логи `/api/entries/prune`.
- Долгосрочная работа retry при затяжном 503 Gemini.
