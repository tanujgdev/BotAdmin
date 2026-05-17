require("dotenv").config();
const TelegramBot  = require("node-telegram-bot-api");
const axios        = require("axios");
const fs           = require("fs");
const path         = require("path");
const bcrypt       = require("bcryptjs");

const db           = require("./config/db");
const processExcel = require("./services/excelService");
const askAI        = require("./ai/ai");

const {
  addMedicine, updateStock, deleteMedicine,
  deleteAll, searchMedicine, normalizeExpiry,
} = require("./services/medicineService");

const {
  handleStock, handleStockCallback,
  handleCount, handleLowStock, handleRange,
  handleSearch, handleExport,
} = require("./handlers/stockHandlers");

const {
  handleSales, handleProfit, handleSell,
  confirmSell, handleExportSales,
} = require("./handlers/salesHandlers");

const { handleRegFlow, handleLoginFlow } = require("./handlers/authHandlers");
const { startAddFlow, handleAddFlow }    = require("./handlers/addMedicineHandler");

// ── State ─────────────────────────────────────────────────────
const userStates     = {};
const pendingActions = {};
const MAX_MSG_LEN    = 4000;

// Clean up stale pending actions every 5 min
setInterval(() => {
  const now = Date.now();
  for (const key of Object.keys(pendingActions)) {
    const ts = parseInt(key.split("_").pop()) || 0;
    if (now - ts > 10 * 60 * 1000) delete pendingActions[key];
  }
}, 5 * 60 * 1000);

// ── Language cache ─────────────────────────────────────────────
const langCache      = new Map();
const LANG_CACHE_TTL = 10 * 60 * 1000;

// ══════════════════════════════════════════════════════════════
// LANGUAGE STRINGS
// ══════════════════════════════════════════════════════════════
const L = {
  en: {
    welcome:     "👋 *Welcome to MediStore Bot!* 💊\nYour smart pharmacy assistant.\n\nWhat would you like to do?",
    btnNew:      "🆕 New User Registration",
    btnExisting: "👤 Existing User Login",
    step1:       "📝 *Step 1/5* — Enter your *Full Name*:",
    step2:       "📞 *Step 2/5* — *Phone Number* (10-15 digits):",
    step3:       "📧 *Step 3/5* — *Email* (or type `skip`):",
    step4:       "🪪 *Step 4/5* — *Employee Code*:",
    step5:       "🔒 *Step 5/5* — Set *Password* (min 6 chars):\n⚠️ _Message deleted instantly for security_",
    confirmPw:   "🔒 *Confirm Password*:\n⚠️ _Message will be deleted_",
    pwMismatch:  "❌ Passwords don't match! Try again:",
    pwShort:     "❌ Min 6 characters required:",
    badPhone:    "❌ Invalid phone. 10-15 digits only:",
    dupEmp:      "⚠️ *Employee Code already exists!*\nUse /start to login.",
    regOk:       (n, p, e) => `✅ *Registered!* 🎉\n👤 ${n} | 📞 ${p} | 🪪 ${e}\n\n_Login below_ 👇`,
    loginEmp:    "🔐 Enter *Employee Code*:",
    loginPw:     "🔒 Enter *Password*:\n⚠️ _Will be deleted after reading_",
    loginOk:     (n) => `✅ *Login Successful!* 👋\n\nWelcome back, *${n}*!\n\nType /menu for all commands.\n💬 _Chat in English, Bengali or Hindi!_`,
    loginFail:   "❌ *Wrong Password!* Try /start again.",
    notFound:    "❌ Employee Code not found. Register with /start.",
    menu: `📋 *MediStore Commands*

💊 *Stock*
/stock — View medicines (20/page, sortable)
/search \`name\` — Find medicine
/count — Inventory summary
/lowstock \`[n]\` — Items below n units
/range \`min max\` — Filter by price

➕ *Manage*
/add — Add medicine (step-by-step)
/update \`name new\_stock\`
/delete \`name\`
/deleteall — ⚠️ Remove everything

🛒 *Sales*
/sell \`name qty price\`
/sales — Today's summary
/profit — P&L report

📤 *Export*
/export — Stock as Excel + PDF
/exportsales — Today's sales as Excel + PDF

🤖 /ai \`question\`
💬 /feedback
🌐 /language
📋 /menu`,
  },

  bn: {
    welcome:     "👋 *মেডিস্টোর বটে স্বাগতম!* 💊\nআপনার স্মার্ট ফার্মেসি সহকারী।\n\nআপনি কী করতে চান?",
    btnNew:      "🆕 নতুন ব্যবহারকারী",
    btnExisting: "👤 পুরানো ব্যবহারকারী",
    step1:       "📝 *ধাপ ১/৫* — *পুরো নাম* লিখুন:",
    step2:       "📞 *ধাপ ২/৫* — *ফোন নম্বর* (১০-১৫ সংখ্যা):",
    step3:       "📧 *ধাপ ৩/৫* — *ইমেইল* (বা `skip` লিখুন):",
    step4:       "🪪 *ধাপ ৪/৫* — *কর্মচারী কোড*:",
    step5:       "🔒 *ধাপ ৫/৫* — *পাসওয়ার্ড* সেট করুন (কমপক্ষে ৬ অক্ষর):\n⚠️ _বার্তা তাৎক্ষণিক মুছে যাবে_",
    confirmPw:   "🔒 *পাসওয়ার্ড নিশ্চিত করুন*:\n⚠️ _পড়ার পর মুছে যাবে_",
    pwMismatch:  "❌ পাসওয়ার্ড মিলছে না! আবার দিন:",
    pwShort:     "❌ কমপক্ষে ৬ অক্ষর দিন:",
    badPhone:    "❌ ভুল ফোন। ১০-১৫ সংখ্যা দিন:",
    dupEmp:      "⚠️ *কর্মচারী কোড আছে!*\nলগইনের জন্য /start করুন।",
    regOk:       (n, p, e) => `✅ *নিবন্ধন সফল!* 🎉\n👤 ${n} | 📞 ${p} | 🪪 ${e}\n\n_লগইন করুন_ 👇`,
    loginEmp:    "🔐 *কর্মচারী কোড* লিখুন:",
    loginPw:     "🔒 *পাসওয়ার্ড* লিখুন:\n⚠️ _পড়ার পর মুছে যাবে_",
    loginOk:     (n) => `✅ *লগইন সফল!* 👋\n\nস্বাগতম, *${n}*!\n\n/menu লিখুন সব কমান্ড দেখতে।\n💬 _বাংলা, English বা Hindi-তে কথা বলুন!_`,
    loginFail:   "❌ *ভুল পাসওয়ার্ড!* /start দিয়ে আবার চেষ্টা করুন।",
    notFound:    "❌ কোড পাওয়া যায়নি। /start দিয়ে নিবন্ধন করুন।",
    menu: `📋 *কমান্ড সমূহ*

💊 *স্টক*
/stock — ওষুধ দেখুন (২০/পৃষ্ঠা, সর্টযোগ্য)
/search \`নাম\` — খুঁজুন
/count — ইনভেন্টরি সারাংশ
/lowstock \`[n]\` — কম স্টক
/range \`min max\` — দাম ফিল্টার

➕ *পরিচালনা*
/add — ওষুধ যোগ করুন (ধাপে ধাপে)
/update \`নাম নতুন\_স্টক\`
/delete \`নাম\`
/deleteall — ⚠️ সব মুছুন

🛒 *বিক্রয়*
/sell \`নাম পরিমাণ দাম\`
/sales — আজকের বিক্রয়
/profit — লাভ-ক্ষতি

📤 *এক্সপোর্ট*
/export — স্টক Excel ও PDF
/exportsales — আজকের বিক্রয় Excel ও PDF

🤖 /ai \`প্রশ্ন\`
💬 /feedback
🌐 /language
📋 /menu`,
  },

  hi: {
    welcome:     "👋 *MediStore Bot में स्वागत है!* 💊\nआपका स्मार्ट फार्मेसी सहायक।\n\nआप क्या करना चाहते हैं?",
    btnNew:      "🆕 नया उपयोगकर्ता",
    btnExisting: "👤 मौजूदा उपयोगकर्ता",
    step1:       "📝 *चरण 1/5* — *पूरा नाम* दर्ज करें:",
    step2:       "📞 *चरण 2/5* — *फ़ोन नंबर* (10-15 अंक):",
    step3:       "📧 *चरण 3/5* — *ईमेल* (या `skip` टाइप करें):",
    step4:       "🪪 *चरण 4/5* — *कर्मचारी कोड*:",
    step5:       "🔒 *चरण 5/5* — *पासवर्ड* सेट करें (न्यूनतम 6 अक्षर):\n⚠️ _संदेश तुरंत डिलीट होगा_",
    confirmPw:   "🔒 *पासवर्ड पुष्टि करें*:\n⚠️ _पढ़ने के बाद डिलीट होगा_",
    pwMismatch:  "❌ पासवर्ड मेल नहीं खाते! दोबारा दें:",
    pwShort:     "❌ न्यूनतम 6 अक्षर चाहिए:",
    badPhone:    "❌ अमान्य फ़ोन। 10-15 अंक दें:",
    dupEmp:      "⚠️ *कर्मचारी कोड पहले से है!*\nलॉगिन के लिए /start करें।",
    regOk:       (n, p, e) => `✅ *पंजीकरण सफल!* 🎉\n👤 ${n} | 📞 ${p} | 🪪 ${e}\n\n_लॉगिन करें_ 👇`,
    loginEmp:    "🔐 *कर्मचारी कोड* दर्ज करें:",
    loginPw:     "🔒 *पासवर्ड* दर्ज करें:\n⚠️ _पढ़ने के बाद डिलीट होगा_",
    loginOk:     (n) => `✅ *लॉगिन सफल!* 👋\n\nस्वागत है, *${n}*!\n\n/menu से सभी कमांड देखें।\n💬 _Hindi, Bengali या English में बात करें!_`,
    loginFail:   "❌ *गलत पासवर्ड!* /start से दोबारा करें।",
    notFound:    "❌ कोड नहीं मिला। /start से पंजीकरण करें।",
    menu: `📋 *कमांड*

💊 *स्टॉक*
/stock — दवाएं देखें (20/पेज, सॉर्टेबल)
/search \`नाम\` — खोजें
/count — सारांश
/lowstock \`[n]\` — कम स्टॉक
/range \`min max\` — मूल्य फ़िल्टर

➕ *प्रबंधन*
/add — दवा जोड़ें (चरण-दर-चरण)
/update \`नाम नया\_स्टॉक\`
/delete \`नाम\`
/deleteall — ⚠️ सब हटाएं

🛒 *बिक्री*
/sell \`नाम मात्रा मूल्य\`
/sales — आज की बिक्री
/profit — लाभ-हानि

📤 *निर्यात*
/export — स्टॉक Excel और PDF
/exportsales — आज की बिक्री Excel और PDF

🤖 /ai \`प्रश्न\`
💬 /feedback
🌐 /language
📋 /menu`,
  },
};

// ── Bot init ──────────────────────────────────────────────────
const bot = new TelegramBot(process.env.BOT_TOKEN, {
  polling: { interval: 1000, autoStart: true, params: { timeout: 10 } },
});
console.log("🚀 MediStore Bot Started");

// ── Helpers ───────────────────────────────────────────────────
async function getUserLang(telegramId) {
  const cached = langCache.get(telegramId);
  if (cached && Date.now() - cached.ts < LANG_CACHE_TTL) return cached.lang;
  try {
    const r = await db.query(`SELECT language FROM users WHERE telegram_id=$1`, [telegramId]);
    const lang = r.rows[0]?.language || "en";
    langCache.set(telegramId, { lang, ts: Date.now() });
    return lang;
  } catch { return "en"; }
}

async function setUserLang(telegramId, lang) {
  langCache.set(telegramId, { lang, ts: Date.now() });
  await db.query(
    `INSERT INTO users (telegram_id, language) VALUES ($1,$2)
     ON CONFLICT (telegram_id) DO UPDATE SET language=$2`,
    [telegramId, lang]
  ).catch(err => console.log("setUserLang error:", err.message));
}

function t(lang, key, ...args) {
  const val = L[lang]?.[key] ?? L.en[key];
  return typeof val === "function" ? val(...args) : (val ?? key);
}

async function safeSend(chatId, text, options = {}) {
  if (!text) return;
  try {
    if (text.length > 12000) {
      const fp = path.join(__dirname, `resp_${Date.now()}.txt`);
      fs.writeFileSync(fp, text);
      await bot.sendDocument(chatId, fp, { caption: "📄 Too long — sent as file" });
      fs.unlinkSync(fp);
      return;
    }
    const chunks = text.match(new RegExp(`.{1,${MAX_MSG_LEN}}`, "gs")) || [text];
    for (const chunk of chunks) {
      await bot.sendChatAction(chatId, "typing");
      try {
        await bot.sendMessage(chatId, chunk, { parse_mode: "Markdown", ...options });
      } catch {
        await bot.sendMessage(chatId, chunk.replace(/[*_`[\]()~>#+=|{}.!\-]/g, "\\$&"), options);
      }
    }
  } catch (err) { console.log("safeSend:", err.message); }
}

async function tryDelete(chatId, msgId) {
  try { await bot.deleteMessage(chatId, msgId); } catch {}
}

// ── DB Setup ──────────────────────────────────────────────────
async function ensureTables() {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS users (
        id          SERIAL PRIMARY KEY,
        telegram_id BIGINT UNIQUE NOT NULL,
        username    TEXT,
        full_name   TEXT,
        name        TEXT,
        language    TEXT DEFAULT 'en',
        joined_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS registered_users (
        id            SERIAL PRIMARY KEY,
        telegram_id   BIGINT UNIQUE,
        full_name     TEXT NOT NULL,
        phone         TEXT NOT NULL,
        email         TEXT,
        emp_code      TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS medicines (
        id         SERIAL PRIMARY KEY,
        name       TEXT NOT NULL UNIQUE,
        stock      INTEGER DEFAULT 0,
        price      NUMERIC(10,2) DEFAULT 0,
        company    TEXT,
        expiry     TEXT,
        cost_price NUMERIC(10,2) DEFAULT 0
      )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS sales (
        id                  SERIAL PRIMARY KEY,
        medicine_name       TEXT,
        quantity            INTEGER,
        total_price         NUMERIC(10,2) DEFAULT 0,
        sell_price          NUMERIC(10,2) DEFAULT 0,
        cost_price          NUMERIC(10,2) DEFAULT 0,
        profit              NUMERIC(10,2) DEFAULT 0,
        sold_by_telegram_id BIGINT,
        sold_at             TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);
    await db.query(`
      CREATE TABLE IF NOT EXISTS feedback (
        id           SERIAL PRIMARY KEY,
        telegram_id  BIGINT,
        message      TEXT NOT NULL,
        submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`);

    await db.query(`CREATE INDEX IF NOT EXISTS idx_med_name ON medicines (LOWER(name))`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_reg_emp  ON registered_users (LOWER(emp_code))`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_usr_tid  ON users (telegram_id)`);
    await db.query(`CREATE INDEX IF NOT EXISTS idx_sales_at ON sales (sold_at)`);
    console.log("✅ Tables ready");
  } catch (err) { console.log("Table setup error:", err.message); }
}
ensureTables();

// ════════════════════════════════════════════════════════════════
// /start
// ════════════════════════════════════════════════════════════════
bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const tid    = msg.from.id;
  try {
    await db.query(
      `INSERT INTO users (telegram_id, full_name, username, language)
       VALUES ($1,$2,$3,'en')
       ON CONFLICT (telegram_id) DO NOTHING`,
      [tid, msg.from.first_name, msg.from.username || ""]
    );
  } catch {}
  const lang = await getUserLang(tid);
  userStates[chatId] = { step: "start" };
  await bot.sendMessage(chatId, t(lang, "welcome"), {
    parse_mode: "Markdown",
    reply_markup: {
      inline_keyboard: [
        [{ text: t(lang, "btnNew"),      callback_data: "user_new" }],
        [{ text: t(lang, "btnExisting"), callback_data: "user_existing" }],
        [{ text: "🌐 Language / ভাষা / भाषा", callback_data: "change_language" }],
      ],
    },
  });
});

// ════════════════════════════════════════════════════════════════
// /menu
// ════════════════════════════════════════════════════════════════
bot.onText(/\/menu/, async (msg) => {
  await safeSend(msg.chat.id, t(await getUserLang(msg.from.id), "menu"));
});

// ════════════════════════════════════════════════════════════════
// /language
// ════════════════════════════════════════════════════════════════
bot.onText(/\/language/, async (msg) => { await langMenu(msg.chat.id); });

async function langMenu(chatId) {
  await bot.sendMessage(chatId, "🌐 *Select language:*", {
    parse_mode: "Markdown",
    reply_markup: {
      inline_keyboard: [
        [{ text: "🇬🇧 English", callback_data: "lang_en" }],
        [{ text: "🇧🇩 বাংলা",   callback_data: "lang_bn" }],
        [{ text: "🇮🇳 हिंदी",   callback_data: "lang_hi" }],
      ],
    },
  });
}

// ════════════════════════════════════════════════════════════════
// /feedback
// ════════════════════════════════════════════════════════════════
bot.onText(/\/feedback/, async (msg) => {
  const lang = await getUserLang(msg.from.id);
  const p = { en: "💬 Type your feedback below 👇", bn: "💬 নিচে মতামত লিখুন 👇", hi: "💬 नीचे प्रतिक्रिया लिखें 👇" };
  userStates[msg.chat.id] = { step: "feedback" };
  await bot.sendMessage(msg.chat.id, p[lang] || p.en, { parse_mode: "Markdown" });
});

// ════════════════════════════════════════════════════════════════
// /count
// ════════════════════════════════════════════════════════════════
bot.onText(/\/count/, async (msg) => {
  const lang = await getUserLang(msg.from.id);
  await handleCount(bot, msg.chat.id, lang);
});

// ════════════════════════════════════════════════════════════════
// /lowstock [n]
// ════════════════════════════════════════════════════════════════
bot.onText(/\/lowstock(?:\s+(\d+))?/, async (msg, match) => {
  await handleLowStock(bot, msg.chat.id, parseInt(match[1]) || 10);
});

// ════════════════════════════════════════════════════════════════
// /range min max
// ════════════════════════════════════════════════════════════════
bot.onText(/\/range (.+)/, async (msg, match) => {
  const args = match[1].trim().split(/\s+/);
  if (args.length < 2)
    return bot.sendMessage(msg.chat.id,
      "❌ Format: `/range min max`\n\n_Example: `/range 5 100`_",
      { parse_mode: "Markdown" });
  await handleRange(bot, msg.chat.id, parseFloat(args[0]), parseFloat(args[1]));
});

// ════════════════════════════════════════════════════════════════
// /stock
// ════════════════════════════════════════════════════════════════
bot.onText(/\/stock/, async (msg) => {
  await handleStock(bot, msg.chat.id);
});

// ════════════════════════════════════════════════════════════════
// /search keyword
// ════════════════════════════════════════════════════════════════
bot.onText(/\/search (.+)/, async (msg, match) => {
  await handleSearch(bot, msg.chat.id, match[1].trim());
});

// ════════════════════════════════════════════════════════════════
// /add  (interactive, no inline args)
// ════════════════════════════════════════════════════════════════
bot.onText(/\/add$/, async (msg) => {
  await startAddFlow(bot, msg.chat.id, userStates);
});

// ════════════════════════════════════════════════════════════════
// /update name newstock
// ════════════════════════════════════════════════════════════════
bot.onText(/\/update (.+)/, async (msg, match) => {
  try {
    const a = match[1].trim().split(/\s+/);
    if (a.length < 2)
      return bot.sendMessage(msg.chat.id,
        "❌ *Format:* `/update name newstock`\n\n📌 *Example:* `/update Paracetamol 150`",
        { parse_mode: "Markdown" });

    const stock = parseInt(a[a.length - 1]);
    const name  = a.slice(0, a.length - 1).join(" ");

    if (isNaN(stock) || stock < 0)
      return bot.sendMessage(msg.chat.id, "❌ Invalid stock number.");

    const cId = `confirm_update_${Date.now()}`;
    pendingActions[cId] = { name, stock };

    await bot.sendMessage(msg.chat.id,
      `🔄 *Update stock?*\n\n💊 *${name}*\n📦 New stock: *${stock}* units`,
      {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [[
            { text: "✅ Update", callback_data: cId },
            { text: "❌ Cancel", callback_data: cId.replace("confirm", "cancel") },
          ]],
        },
      }
    );
  } catch (err) { bot.sendMessage(msg.chat.id, "❌ " + err.message); }
});

// ════════════════════════════════════════════════════════════════
// /delete name
// ════════════════════════════════════════════════════════════════
bot.onText(/\/delete (.+)/, async (msg, match) => {
  try {
    const name = match[1].trim();
    const cId  = `confirm_delete_${Date.now()}`;
    pendingActions[cId] = { name };
    await bot.sendMessage(msg.chat.id,
      `🗑 *Delete medicine?*\n\n💊 *${name}*\n⚠️ _This cannot be undone!_`,
      {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [[
            { text: "🗑 Delete", callback_data: cId },
            { text: "❌ Cancel", callback_data: cId.replace("confirm", "cancel") },
          ]],
        },
      }
    );
  } catch (err) { bot.sendMessage(msg.chat.id, "❌ " + err.message); }
});

// ════════════════════════════════════════════════════════════════
// /deleteall
// ════════════════════════════════════════════════════════════════
bot.onText(/\/deleteall/, async (msg) => {
  await bot.sendMessage(msg.chat.id,
    "⚠️ *Delete ALL medicines?*\n\n_This will remove every medicine from your inventory. This cannot be undone!_",
    {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [[
          { text: "⚠️ Yes, Delete All", callback_data: "confirm_deleteall" },
          { text: "❌ Cancel",          callback_data: "cancel_deleteall" },
        ]],
      },
    }
  );
});

// ════════════════════════════════════════════════════════════════
// /sell name qty price
// ════════════════════════════════════════════════════════════════
bot.onText(/\/sell (.+)/, async (msg, match) => {
  const args = match[1].trim().split(/\s+/);
  await handleSell(bot, msg.chat.id, args, msg.from.id, pendingActions);
});

// ════════════════════════════════════════════════════════════════
// /sales  /profit  /export  /exportsales  /ai
// ════════════════════════════════════════════════════════════════
bot.onText(/\/sales/,        async (msg) => { await handleSales(bot, msg.chat.id); });
bot.onText(/\/profit/,       async (msg) => { await handleProfit(bot, msg.chat.id); });
bot.onText(/\/export$/,      async (msg) => { await handleExport(bot, msg.chat.id); });
bot.onText(/\/exportsales/,  async (msg) => { await handleExportSales(bot, msg.chat.id); });

bot.onText(/\/ai (.+)/, async (msg, match) => {
  const chatId = msg.chat.id;
  try {
    await bot.sendChatAction(chatId, "typing");
    const answer = await askAI(match[1]);
    await safeSend(chatId, `🤖 *AI*\n\n${answer}`);
  } catch { bot.sendMessage(chatId, "❌ AI unavailable right now."); }
});

// ════════════════════════════════════════════════════════════════
// CALLBACKS
// ════════════════════════════════════════════════════════════════
bot.on("callback_query", async (query) => {
  try {
    const chatId = query.message.chat.id;
    const tid    = query.from.id;
    const data   = query.data;
    await bot.answerCallbackQuery(query.id);

    // ── Stock pagination / sort ───────────────────────────────
    if (data.startsWith("stock_page_")) {
      return handleStockCallback(bot, query);
    }

    // ── Language ──────────────────────────────────────────────
    if (data === "change_language") return langMenu(chatId);
    if (data.startsWith("lang_")) {
      const lang = data.replace("lang_", "");
      await setUserLang(tid, lang);
      if (userStates[chatId]) userStates[chatId].lang = lang;
      const m = { en: "✅ Language set: *English* 🇬🇧", bn: "✅ ভাষা সেট হয়েছে: *বাংলা* 🇧🇩", hi: "✅ भाषा सेट हुई: *हिंदी* 🇮🇳" };
      return bot.sendMessage(chatId, m[lang] || m.en, { parse_mode: "Markdown" });
    }

    // ── Registration / Login ──────────────────────────────────
    if (data === "user_new") {
      const lang = await getUserLang(tid);
      userStates[chatId] = { step: "reg_full_name", lang };
      return bot.sendMessage(chatId, t(lang, "step1"), { parse_mode: "Markdown" });
    }
    if (data === "user_existing") {
      const lang = await getUserLang(tid);
      userStates[chatId] = { step: "login_emp_id", lang };
      return bot.sendMessage(chatId, t(lang, "loginEmp"), { parse_mode: "Markdown" });
    }

    // ── Add medicine ──────────────────────────────────────────
    if (data.startsWith("confirm_add_")) {
      const med = pendingActions[data];
      if (!med) return bot.sendMessage(chatId, "❌ Request expired. Try /add again.");
      await addMedicine(med);
      delete pendingActions[data];
      return bot.sendMessage(chatId,
        `✅ *${med.name}* added!\n📦 ${med.stock} units | 💰 ₹${med.price}`,
        { parse_mode: "Markdown" });
    }
    if (data.startsWith("cancel_add_")) {
      delete pendingActions[data.replace("cancel_add", "confirm_add")];
      return bot.sendMessage(chatId, "❌ Cancelled.");
    }

    // ── Update stock ──────────────────────────────────────────
    if (data.startsWith("confirm_update_")) {
      const ud = pendingActions[data];
      if (!ud) return bot.sendMessage(chatId, "❌ Request expired.");
      await updateStock(ud.name, ud.stock);
      delete pendingActions[data];
      return bot.sendMessage(chatId,
        `✅ *${ud.name}* updated → *${ud.stock}* units`, { parse_mode: "Markdown" });
    }
    if (data.startsWith("cancel_update_")) {
      delete pendingActions[data.replace("cancel_update", "confirm_update")];
      return bot.sendMessage(chatId, "❌ Cancelled.");
    }

    // ── Delete single ─────────────────────────────────────────
    if (data.startsWith("confirm_delete_")) {
      const dd = pendingActions[data];
      if (!dd) return bot.sendMessage(chatId, "❌ Request expired.");
      await deleteMedicine(dd.name);
      delete pendingActions[data];
      return bot.sendMessage(chatId, `🗑 *${dd.name}* deleted.`, { parse_mode: "Markdown" });
    }
    if (data.startsWith("cancel_delete_")) {
      delete pendingActions[data.replace("cancel_delete", "confirm_delete")];
      return bot.sendMessage(chatId, "❌ Cancelled.");
    }

    // ── Sell ──────────────────────────────────────────────────
    if (data.startsWith("confirm_sell_")) {
      const sd = pendingActions[data];
      if (!sd) return bot.sendMessage(chatId, "❌ Request expired.");
      await confirmSell(bot, chatId, sd);
      delete pendingActions[data];
      return;
    }
    if (data.startsWith("cancel_sell_")) {
      delete pendingActions[data.replace("cancel_sell", "confirm_sell")];
      return bot.sendMessage(chatId, "❌ Sale cancelled.");
    }

    // ── Delete all ────────────────────────────────────────────
    if (data === "confirm_deleteall") {
      await deleteAll();
      return bot.sendMessage(chatId, "🗑 All medicines deleted.");
    }
    if (data === "cancel_deleteall") return bot.sendMessage(chatId, "✅ Cancelled.");

  } catch (err) {
    console.log("CB Error:", err.message);
    bot.sendMessage(query.message.chat.id, "❌ Something went wrong.");
  }
});

// ════════════════════════════════════════════════════════════════
// MESSAGE HANDLER
// ════════════════════════════════════════════════════════════════
bot.on("message", async (msg) => {
  try {
    const text = msg.text;
    if (!text || text.startsWith("/")) return;

    const chatId = msg.chat.id;
    const state  = userStates[chatId];
    const lang   = state?.lang || await getUserLang(msg.from.id);

    // ── Add medicine flow ─────────────────────────────────────
    if (["add_name","add_stock","add_price","add_company","add_expiry"].includes(state?.step)) {
      return handleAddFlow(bot, msg, state, userStates, pendingActions);
    }

    // ── Feedback ──────────────────────────────────────────────
    if (state?.step === "feedback") {
      await db.query(`INSERT INTO feedback (telegram_id, message) VALUES ($1,$2)`, [msg.from.id, text.trim()]);
      delete userStates[chatId];
      const tk = { en: "🙏 *Thanks for your feedback!*", bn: "🙏 *মতামতের জন্য ধন্যবাদ!*", hi: "🙏 *धन्यवाद!*" };
      return bot.sendMessage(chatId, tk[lang] || tk.en, { parse_mode: "Markdown" });
    }

    // ── Registration flow ─────────────────────────────────────
    const regSteps = ["reg_full_name","reg_phone","reg_email","reg_emp_code","reg_password","reg_confirm_password"];
    if (regSteps.includes(state?.step)) {
      return handleRegFlow(bot, msg, state, userStates, t, tryDelete);
    }

    // ── Login flow ────────────────────────────────────────────
    if (["login_emp_id","login_password"].includes(state?.step)) {
      return handleLoginFlow(bot, msg, state, userStates, t, tryDelete, setUserLang);
    }

    // ── Smart keyword shortcuts ───────────────────────────────
    const lower = text.toLowerCase();

    if (lower.includes("low stock") || lower.includes("কম স্টক") || lower.includes("कम स्टॉक")) {
      const r = await db.query(`SELECT name, stock FROM medicines WHERE stock < 10 ORDER BY stock`);
      if (!r.rows.length) return bot.sendMessage(chatId, "✅ No low stock items!");
      let reply = "⚠️ *Low Stock:*\n\n";
      r.rows.forEach(m => { reply += `${m.stock <= 5 ? "🔴" : "🟡"} *${m.name}* — ${m.stock} left\n`; });
      return safeSend(chatId, reply);
    }

    if (lower.includes("out of stock") || lower.includes("স্টক নেই") || lower.includes("खत्म")) {
      const r = await db.query(`SELECT name FROM medicines WHERE stock=0`);
      if (!r.rows.length) return bot.sendMessage(chatId, "✅ Nothing out of stock!");
      let reply = "❌ *Out of Stock:*\n\n";
      r.rows.forEach(m => { reply += `💊 ${m.name}\n`; });
      return safeSend(chatId, reply);
    }

    // DB search before AI fallback
    const db_r = await searchMedicine(lower);
    if (db_r.rows.length > 0) {
      let reply = `💊 *Found:*\n\n`;
      db_r.rows.forEach(m => {
        const e = m.stock <= 10 ? "🔴" : m.stock <= 30 ? "🟡" : "🟢";
        reply += `${e} *${m.name}*\n📦 ${m.stock} units | 💰 ₹${m.price} | 🏢 ${m.company || "—"} | 📅 ${m.expiry || "—"}\n\n`;
      });
      return safeSend(chatId, reply);
    }

    // AI fallback
    await bot.sendChatAction(chatId, "typing");
    const aiReply = await askAI(text);
    await safeSend(chatId, aiReply);

  } catch (err) { console.log("Msg Error:", err.message); }
});

// ════════════════════════════════════════════════════════════════
// EXCEL UPLOAD
// ════════════════════════════════════════════════════════════════
bot.on("document", async (msg) => {
  const chatId = msg.chat.id;
  let progressMsg = null;
  const tmpDir = path.join(__dirname, "temp");
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  try {
    if (!msg.document.file_name?.endsWith(".xlsx"))
      return bot.sendMessage(chatId,
        "❌ Please upload *.xlsx* files only.\n\n_Example columns: name, stock, price, company, expiry_",
        { parse_mode: "Markdown" });

    progressMsg = await bot.sendMessage(chatId, "⏳ *Downloading file...*", { parse_mode: "Markdown" });

    const file   = await bot.getFile(msg.document.file_id);
    const url    = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${file.file_path}`;
    const res    = await axios({ url, method: "GET", responseType: "stream", timeout: 60000 });
    const fp     = path.join(tmpDir, `upload_${Date.now()}.xlsx`);
    const writer = fs.createWriteStream(fp);

    await new Promise((resolve, reject) => {
      res.data.pipe(writer);
      writer.on("finish", resolve);
      writer.on("error", reject);
    });

    await bot.editMessageText("⏳ *Processing... please wait*", {
      chat_id: chatId, message_id: progressMsg.message_id, parse_mode: "Markdown",
    }).catch(() => {});

    let lastUpdate = Date.now();
    const result = await processExcel(fp, async (type, done, total) => {
      if (Date.now() - lastUpdate > 3000) {
        lastUpdate = Date.now();
        try {
          await bot.editMessageText(
            `⏳ *Processing...* ${type === "insert" ? "📥 Inserting" : "🔄 Updating"}: ${done}/${total}`,
            { chat_id: chatId, message_id: progressMsg.message_id, parse_mode: "Markdown" }
          );
        } catch {}
      }
    });

    let summary = `✅ *Excel Import Complete!*\n\n📊 Total rows: *${result.total}*\n🆕 Inserted: *${result.inserted}*\n🔄 Updated: *${result.updated}*\n⏭ Skipped: *${result.skipped}*`;
    if (result.duplicates?.length > 0) {
      summary += `\n\n📋 *Stock merged for:*\n`;
      result.duplicates.slice(0, 8).forEach(d => {
        summary += `💊 *${d.name}*: ${d.oldStock} + ${d.addStock} = *${d.newTotal}*\n`;
      });
      if (result.duplicates.length > 8) summary += `_...and ${result.duplicates.length - 8} more_`;
    }
    if (result.errors?.length > 0) {
      summary += `\n\n⚠️ *Errors (${result.errors.length}):*\n_${result.errors.slice(0, 3).join(", ")}_`;
    }

    await bot.editMessageText(summary, {
      chat_id: chatId, message_id: progressMsg.message_id, parse_mode: "Markdown",
    }).catch(() => bot.sendMessage(chatId, summary, { parse_mode: "Markdown" }));

  } catch (err) {
    console.log("Excel upload error:", err.message);
    const errMsg = `❌ *Excel import failed*\n\nError: \`${err.message}\`\n\nEnsure columns: \`name, stock, price, company, expiry\``;
    if (progressMsg) {
      bot.editMessageText(errMsg, { chat_id: chatId, message_id: progressMsg.message_id, parse_mode: "Markdown" })
         .catch(() => bot.sendMessage(chatId, errMsg, { parse_mode: "Markdown" }));
    } else {
      bot.sendMessage(chatId, errMsg, { parse_mode: "Markdown" });
    }
  }
});

// ════════════════════════════════════════════════════════════════
// ERROR HANDLING
// ════════════════════════════════════════════════════════════════
bot.on("polling_error", (err) => {
  console.log("Polling Error:", err.message);
  if (err.message.includes("409") || err.code === "ETELEGRAM") {
    console.log("⚠️ Conflict — restarting in 5s...");
    setTimeout(() => bot.stopPolling().then(() => bot.startPolling()), 5000);
  }
});

process.on("unhandledRejection", (r) => console.log("Rejection:", r));
process.on("uncaughtException",  (e) => console.log("Exception:", e.message));
