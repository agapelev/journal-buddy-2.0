# 📔 Journal Web Arystan — Цифровой дневник с серверной защитой и Vercel API

**Journal Buddy 2.0 (`journal-web-arystan`)** — персональный веб-дневник разработчика и миссионерских хроник на базе **Angular 17**, **Vercel Serverless Functions**, **Vercel KV (Redis)** и **Google Gemini**.

> 🙏 *Цифровое трезвение начинается с осознанного выбора инструментов. Технология — лишь служанка, а господин — дух, обученный в мудрости.*

> ✅ **Статус (2026-12-06): production работает** — авторизация, синхронизация в Vercel KV, ответы Gemini 2.5 Flash, pin/edit/delete, cron-ретенция 90 дней. Подробности — в [STATUS_PROJECT.md](STATUS_PROJECT.md).

---

## ⚡ Автоматическое развёртывание на Vercel

Нажмите кнопку ниже, чтобы клонировать репозиторий в свой аккаунт Vercel, автоматически задать переменную `GEMINI_API_KEY` и развернуть приложение в продакшене:

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fagapelev%2Fjournal-buddy-2.0&env=GEMINI_API_KEY&envDescription=%D0%A1%D0%B5%D1%80%D0%B2%D0%B5%D1%80%D0%BD%D1%8B%D0%B9%20%D0%BA%D0%BB%D1%8E%D1%87%20%D0%B4%D0%BB%D1%8F%20%D0%B4%D0%B2%D1%83%D1%85%D1%8D%D1%82%D0%B0%D0%BF%D0%BD%D0%BE%D0%B9%20%D0%B0%D0%B2%D1%82%D0%BE%D1%80%D0%B8%D0%B7%D0%B0%D1%86%D0%B8%D0%B8%20%D0%B8%20%D1%81%D0%B5%D1%80%D0%B2%D0%B5%D1%80%D0%BD%D1%8B%D1%85%20%D0%B7%D0%B0%D0%BF%D1%80%D0%BE%D1%81%D0%BE%D0%B2%20%D0%BA%20%D0%BC%D0%BE%D0%B4%D0%B5%D0%BB%D0%B8&project-name=journal-buddy-2&repository-name=journal-buddy-2.0)

---

## 🎯 Что реализовано в системе

1. **Закрытая двухэтапная авторизация на сервере** ([src/server/auth.js](src/server/auth.js), [api/auth/login.js](api/auth/login.js)):
   - **Этап I (Идентичность):** введённый ключ сравнивается с серверным эталоном `GEMINI_API_KEY` через SHA-256 и `timingSafeEqual`. При несовпадении внешний запрос к провайдеру не выполняется.
   - **Этап II (Подлинность):** только после совпадения сервер проверяет действительность именно введённого ключа запросом к API моделей с передачей ключа в заголовке `x-goog-api-key`.
   - **Нормализация ввода:** и серверное, и введённое значения проходят через `normalizeApiKey()` — срезаются обрамляющие пробелы и кавычки, а также префикс `GEMINI_API_KEY=`, если пользователь вставил строку из `.env` целиком.
   - **Сессия:** при успехе выдаётся подписанная HMAC-SHA256 cookie `journal_session` с флагами `HttpOnly; SameSite=Strict; Path=/` (и `Secure` в HTTPS) сроком на 8 часов.
   - **Защита от перебора и CSRF:** встроен rate limiting (до 5 неудачных попыток за 15 минут с одного IP) и проверка `SameOrigin` на `POST`-запросах.
2. **Конфиденциальный экран входа «Врата доступа»** ([src/app/auth-gate.component.ts](src/app/auth-gate.component.ts)):
   - На странице авторизации не раскрываются ни провайдер ключа, ни имена серверных переменных — интерфейс нейтрален для посторонних посетителей.
   - Поддерживаются переключатель видимости ключа (`👁️`/`🔒`), очистка значения из памяти UI перед отправкой и обработка ошибок `401` / `429` / `503`.
3. **Три журнала и защищённая синхронизация** ([api/entries/load.js](api/entries/load.js), [api/entries/save.js](api/entries/save.js), [api/entries/prune.js](api/entries/prune.js), [api/ai/ask.js](api/ai/ask.js)):
   - 🛠 **Dev Log: Web & AI** (`dev_log`)
   - ⛪ **Mission Shekinah** (`shekinah`)
   - 🧠 **AI & Philosophy** (`ai_insights`)
   - Записи синхронизируются с **Vercel KV (Redis)** под необратимым SHA-256 ключом (`journal_v2_<hash>`, с автоматическим чтением старого формата при миграции) и кэшируются локально в `LocalStorage`.
   - Запросы к Gemini выполняются исключительно на сервере через `/api/ai/ask` при активной сессии (модель `gemini-2.5-flash`, `temperature: 0.7`, `maxOutputTokens: 8192`).
4. **Полный жизненный цикл записей** ([src/app/journal-entries.ts](src/app/journal-entries.ts), [src/app/entry.component.ts](src/app/entry.component.ts)):
   - Каждая запись (дневниковая, вопрос к модели, ответ модели) поддерживает **Markdown** с живым предпросмотром, **редактирование**, **закрепление (pin)** и **удаление** — по одной записи или всех записей журнала сразу.
   - Закреплённые записи выделяются визуально и **никогда не удаляются** ретенцией.
5. **Ретенция 90 дней по cron** ([api/entries/prune.js](api/entries/prune.js), [vercel.json](vercel.json)):
   - Vercel Cron ежедневно в **03:00 по Алматы (UTC+5)** вызывает `GET /api/entries/prune`, который удаляет все незакреплённые записи старше 90 дней.
   - Эндпоинт защищён: cron принимает только `Authorization: Bearer $CRON_SECRET`; ручной запуск — `POST` с активной сессией.

---

## 🔐 Переменные окружения: где хранятся и какие нужны

| Переменная | Обязательность | Где задаётся локально | Где задаётся в продакшене (Vercel) | Назначение |
| :--- | :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Обязательная** | `.env` или `.env.local` в корне | **Project Settings → Environment Variables** | Эталон для двухэтапного входа, секрет подписи сессий и ключ серверных запросов к Gemini |
| `KV_REST_API_URL` | Для облачной синхронизации | `.env.local` (опционально) | Автоматически при подключении **Vercel KV / Upstash Redis** | URL REST-доступа к Redis для `/api/entries/*` |
| `KV_REST_API_TOKEN` | Для облачной синхронизации | `.env.local` (опционально) | Автоматически при подключении **Vercel KV / Upstash Redis** | Токен доступа к Redis для `/api/entries/*` |
| `LOCAL_API_PORT` | Опциональная | Окружение / `.env.local` | Не используется | Порт локального Node API-сервера (по умолчанию `3001`) |
| `CRON_SECRET` | **Обязательная для cron** | `.env.local` (опционально, для ручного теста prune) | **Project Settings → Environment Variables** | Секрет для Vercel Cron: любая длинная случайная строка (например, `openssl rand -hex 32`). Без неё cron-вызовы `GET /api/entries/prune` получают 403. Vercel автоматически передаёт его как `Authorization: Bearer` |

> ⚠️ **Важно:** Файлы `.env` и `.env.local` исключены из Git в `.gitignore`. Если переменные Vercel KV локально не заданы, вход и Gemini работают полностью, а записи надёжно сохраняются в `LocalStorage` браузера.

---

## 💻 Локальная разработка и запуск

### 1. Установка зависимостей и подготовка `.env`

```bash
git clone https://github.com/agapelev/journal-buddy-2.0.git
cd journal-buddy-2.0
npm install

# Создайте .env.local из шаблона (если ещё не создан .env) и укажите GEMINI_API_KEY
cp -n .env.example .env.local
```

Откройте `.env.local` (или `.env`) и пропишите ваш ключ:

```env
GEMINI_API_KEY=ваш_ключ_без_пробелов
```

### 2. Локальный запуск

Запускайте приложение привычной одной командой:

```bash
npm run dev
```

Скрипт [scripts/local-dev.mjs](scripts/local-dev.mjs) сам запускает локальный Node API-сервер [scripts/local-api-server.mjs](scripts/local-api-server.mjs) (считывает `GEMINI_API_KEY` из `.env` / `.env.local`) на `127.0.0.1:3001` и `ng serve --open` с проксированием `/api` через [proxy.conf.json](proxy.conf.json). Приложение открывается на `http://localhost:4200`.

- `npm start` или `npm run dev:local` — тот же запуск без автоматического открытия браузера (`--open`).
- `npm run dev:ng` — запуск только фронтенда Angular **без API-сервера и без прокси `/api`**: интерфейс откроется, но авторизация вернёт ошибку «API авторизации недоступен», а синхронизация журналов работать не будет. Для полноценной работы используйте `npm run dev` / `npm start`.

---

## 🧪 Тестирование и проверки перед публикацией

```bash
# 1. Unit- и route-тесты серверной авторизации, rate limit и маршрутов журналов (Vitest)
npm test -- --run

# 2. Проверка TypeScript
npx tsc --noEmit -p tsconfig.app.json

# 3. Статический анализ кода и доступности шаблонов (ESLint + Angular ESLint)
npm run lint

# 4. Production-сборка Angular (выход в dist/journal-with-gemini/browser)
npm run build
```

### CLI-утилиты проверки моделей (локально в Node.js)

```bash
GEMINI_API_KEY="ваш_ключ" node scripts/list-models.js
GEMINI_API_KEY="ваш_ключ" node scripts/find-models.js
GEMINI_API_KEY="ваш_ключ" node scripts/explain-ai.js
```

---

## 🚀 Развёртывание в продакшене на Vercel

### Шаг 1. Создание проекта и деплой
1. Нажмите кнопку **Deploy with Vercel** в начале этого документа (или импортируйте GitHub-репозиторий `agapelev/journal-buddy-2.0` вручную в [Vercel Dashboard](https://vercel.com/new)).
2. Vercel автоматически считает настройки из [vercel.json](vercel.json):
   - **Build Command:** `npm run build`
   - **Output Directory:** `./dist/journal-with-gemini/browser`
   - **Serverless Functions:** `api/**/*.js` (`memory: 128`, `maxDuration: 30` — запас для длинных ответов Gemini в `/api/ai/ask`)
   - **Cron Jobs:** `GET /api/entries/prune` по расписанию `0 22 * * *` (03:00 по Алматы, UTC+5)
   - **SPA Rewrite:** `"/((?!api/).*)" → "/index.html"` (маршруты `/api/*` не перехватываются фронтендом).

### Шаг 2. Настройка переменных окружения (Vercel Secrets)
1. Перейдите в **Project Settings → Environment Variables**.
2. Добавьте переменную:
   - **Name:** `GEMINI_API_KEY`
   - **Value:** ваш действующий API-ключ Gemini
   - **Environments:** отметьте `Production`, `Preview`, `Development` по необходимости.
3. При каждом изменении `GEMINI_API_KEY` выполните **Redeploy** последнего деплоя, чтобы серверные функции получили новое значение.

### Шаг 3. Подключение облачного хранилища записей (Vercel KV / Upstash Redis)
1. В проекте Vercel откройте вкладку **Storage → Create Database → Upstash for Redis / KV**.
2. Подключите базу к проекту — Vercel автоматически пропишет `KV_REST_API_URL` и `KV_REST_API_TOKEN` в Environment Variables.
3. После подключения выполните **Redeploy**.

### Шаг 4. Секрет для cron-очистки (`CRON_SECRET`)
1. Сгенерируйте любую длинную случайную строку: `openssl rand -hex 32`.
2. В **Project Settings → Environment Variables** добавьте `CRON_SECRET` со сгенерированным значением (окружение `Production`).
3. После добавления выполните **Redeploy**.
4. Проверка: **Project → Cron Jobs** — задача `GET /api/entries/prune` по расписанию `0 22 * * *` (03:00 по Алматы, UTC+5). Cron работает только на production-деплое.

---

## 📦 Структура проекта

```text
journal-buddy-2.0/
├── api/
│   ├── ai/ask.js                    # Защищённый серверный прокси к Gemini
│   ├── auth/
│   │   ├── login.js                 # Двухэтапная проверка ключа + выдача cookie
│   │   ├── logout.js                # Сброс сессионной cookie
│   │   └── session.js               # Проверка текущей сессии
│   └── entries/
│       ├── load.js                  # Загрузка записей из Vercel KV (SHA-256 + legacy)
│       ├── save.js                  # Сохранение 3 журналов в Vercel KV (+ отсев >90 дней)
│       └── prune.js                 # Cron-очистка записей старше 90 дней (кроме pinned)
├── scripts/
│   ├── local-api-server.mjs         # Локальный Node HTTP-раннер для api/*.js
│   ├── local-dev.mjs                # Совместный запуск API-сервера и ng serve
│   ├── explain-ai.js                # CLI-тест ответа модели
│   ├── find-models.js               # CLI-поиск моделей
│   └── list-models.js               # CLI-список доступных моделей
├── src/
│   ├── app/
│   │   ├── auth-gate.component.ts   # Конфиденциальный экран входа («Врата доступа»)
│   │   ├── app.component.ts         # Оболочка приложения и выбор журналов
│   │   ├── journal.component.ts     # Интерфейс журнала и вопросов к Gemini
│   │   ├── journal-entries.ts       # Состояние записей (сигналы + KV/LocalStorage)
│   │   ├── entry.component.ts       # Карточка отдельной записи
│   │   ├── header/header.component.ts
│   │   └── footer/footer.component.*
│   └── server/auth.js               # Криптография, 2-этапная верификация, rate limit
├── tests/
│   ├── auth.test.js                 # Unit-тесты auth.js
│   ├── auth-routes.test.js          # Тесты API-маршрутов авторизации и журналов (включая prune)
│   ├── ai-routes.test.js            # Тесты прокси к Gemini
│   ├── journal-features.test.js     # Тесты pin/edit/delete/clear записей
│   ├── app-auth-startup.test.js     # Тесты запуска сессии
│   └── markdown.test.js             # Тесты Markdown-рендера
├── proxy.conf.json                  # Прокси /api -> 127.0.0.1:3001 для dev:local
├── vercel.json                      # Конфигурация сборки, функций и маршрутов Vercel
└── package.json                     # Скрипты и зависимости проекта
```

---

## 📄 Лицензия и авторство

Распространяется под **[Apache 2.0 License](./LICENSE)**.  
**© 2026 Lev Nikolaevich — Web Development Studio "Web Arystan" & "Миссия Шехина"**
