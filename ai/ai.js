const axios = require("axios");

// ==========================
// MODELS — working free models on OpenRouter
// ==========================
const MODELS = [
"inclusionai/ring-2.6-1t:free",
  "deepseek/deepseek-chat:free",
  "meta-llama/llama-3.3-8b-instruct:free",
  "mistralai/mistral-7b-instruct:free",
];

// ==========================
// SYSTEM PROMPT
// ==========================
const SYSTEM_PROMPT = `
You are Meera, a smart and friendly pharmacy assistant bot.

Rules:
- Reply in SAME language as user (Bengali → Bengali, Hindi → Hindi, English → English)
- Use emojis naturally: 💊 📦 💰 ✅ 😊
- Keep replies concise (under 120 words)
- Never invent medicine data
- If unsure: "Please consult a pharmacist or doctor 🙏"
- Be warm, professional, and practical
- Help with: medicine info, stock queries, sales help, general health questions, small talk

IMPORTANT:
If medicine stock or price is asked, ONLY answer from database data provided.
Do not hallucinate medicine availability.
`;

// ==========================
// ASK AI
// ==========================
async function askAI(message, extraContext = "") {
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
  ];

  if (extraContext) {
    messages.push({ role: "system", content: `Database Info:\n${extraContext}` });
  }

  messages.push({ role: "user", content: message });

  for (const model of MODELS) {
    try {
      const response = await axios.post(
        "https://openrouter.ai/api/v1/chat/completions",
        {
          model,
          max_tokens: 250,
          temperature: 0.3,
          messages,
        },
        {
          timeout: 12000,
          headers: {
            Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
            "Content-Type": "application/json",
            "HTTP-Referer": "https://medistore-bot.onrender.com",
            "X-Title": "MediStoreBot",
          },
        }
      );

      const text = response.data?.choices?.[0]?.message?.content;
      if (text && text.trim()) return text.trim();

    } catch (err) {
      console.log(
        `❌ AI ${model} failed:`,
        err.response?.data?.error?.message || err.message
      );
    }
  }

  return `❌ AI unavailable right now. Please try again later 🙏`;
}

module.exports = askAI;
