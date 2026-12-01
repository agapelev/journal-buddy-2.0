const { GoogleGenerativeAI } = require("@google/generative-ai");

// Получаем серверный API ключ только из переменной окружения
const API_KEY = process.env.GEMINI_API_KEY;

if (!API_KEY) {
    console.error("\x1b[31m%s\x1b[0m", "❌ Ошибка: API ключ не найден!");
    console.log("\nУстанови GEMINI_API_KEY в окружении и повтори запуск.");
    process.exit(1);
}

const genAI = new GoogleGenerativeAI(API_KEY);
const model = genAI.getGenerativeModel({ model: "gemini-3-flash-preview" });

async function run() {
    try {
        const prompt = "Расскажи о важности духовного трезвения в эпоху искусственного интеллекта.";
        console.log("📡 Соединение с Gemini 3 установлено. Ожидаю слово...");

        const result = await model.generateContent(prompt);
        const response = await result.response;
        const text = response.text();

        console.log("\n📖 ОТКРОВЕНИЕ МОДЕЛИ:");
        console.log("-----------------------------------");
        console.log(text);
        console.log("-----------------------------------");
    } catch (error) {
        console.error("❌ Ошибка в чертогах:");
        console.error(error.message);
    }
}

run();
