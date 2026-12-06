# DEVIN.md — рабочие заметки агента (journal-buddy-2.0)

> Точка входа для Devin/агентов. Канон проекта — `GEMINI.md`, статус — `STATUS_PROJECT.md`.

## Стек и запуск

- Angular 17 + Vercel Serverless (`api/*.js`) + `@vercel/kv` (Upstash) + Gemini.
- Локально: `npm run dev` (API :3001 + ng serve :4200 с прокси `/api`). `npm run dev:ng` — без API, авторизация не работает.
- Проверки: `npm test -- --run`, `npx tsc --noEmit -p tsconfig.app.json`, `npx eslint src tests`, `npm run build`.

## Архитектура (кратко)

- `src/server/auth.js` — единое ядро: `GEMINI_API_KEY` эталон, `normalizeApiKey`, HMAC-cookie сессия 8 ч, same-origin, rate-limit логина, `secretsMatch` (timing-safe).
- `api/auth/*` — login/session/logout. `api/entries/load|save|prune` — KV-хранилище `journal_v2_<sha256(apiKey)>` (+legacy base64-ключ на чтение).
- `api/ai/ask.js` — единственный AI-прокси: `gemini-2.5-flash`, generationConfig, retry ×3.
- Все мутации записей — через `save.js` (полная перезапись документа); отдельные delete/pin/update эндпоинты удалены как мёртвый код.
- Фронт: `journal-entries.ts` (сигналы + localStorage + очередь save), `entry.component.ts` (pin/edit/delete), `journal.component.ts` (Markdown-модалка, Q&A, экспорт/импорт).

## Жёсткие правила

- Не коммитить/пушить без прямой команды Льва. Не править `.env*` файлы целиком — только дописывать, показывать diff.
- Секреты только в env Vercel / `.env.local`, никогда в git.
- Cron `0 22 * * *` = 03:00 Алматы (UTC+5); `CRON_SECRET` обязателен для `GET /api/entries/prune`.

## ⏸ Точка останова 2026-12-06

Прод работает (подтверждено). Следующие шаги — в `STATUS_PROJECT.md`: возможная миграция на Convex, ручная кнопка prune, вопрос постоянной сессии.
