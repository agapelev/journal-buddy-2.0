/**
 * Скрипт: find-models.js
 * Назначение: Опрос Google API на предмет доступных моделей для вашего ключа.
 * Документация: https://ai.google.dev/api/models
 * 
 * Назидание: "Просите, и дано будет вам; ищите, и найдете" (Мф. 7:7).
 * Мы ищем нужную модель, чтобы наш проект стоял на твердом основании актуальных технологий.
 */

// Получаем API ключ только из переменной окружения
const API_KEY = process.env.GEMINI_API_KEY;

if (!API_KEY) {
    console.error("\x1b[31m%s\x1b[0m", "❌ Ошибка: API ключ не найден!");
    console.log("\nУстанови GEMINI_API_KEY в окружении и повтори запуск.");
    process.exit(1);
}

async function listModels() {
    try {
        console.log("\x1b[36m%s\x1b[0m", "⏳ Опрашиваю небесные чертоги Google API...");

        const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
            headers: { 'x-goog-api-key': API_KEY }
        });
        const data = await response.json();

        if (data.error) {
            throw new Error(data.error.message);
        }

        console.log("\x1b[32m%s\x1b[0m", "✅ Доступные модели найдены:\n");

        console.table(data.models.map(m => ({
            "ID модели": m.name.replace('models/', ''),
                                            "Описание": m.description,
                                            "Лимит токенов": m.inputTokenLimit
        })));

        console.log("\n\x1b[33m%s\x1b[0m", "💡 Совет:");
        console.log("Для нашего дневника используйте ID, где есть 'flash' — они быстрее и дешевле.");

    } catch (error) {
        console.error("\x1b[31m%s\x1b[0m", "❌ Ошибка:", error.message);
    }
}

listModels();
