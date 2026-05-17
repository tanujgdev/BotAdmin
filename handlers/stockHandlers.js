// handlers/stockHandlers.js
const {
  getStock, searchMedicine, getLowStock,
  getStockByRange, getCount, getAllMedicines,
  addMedicine, updateStock, deleteMedicine, deleteAll,
  normalizeExpiry,
} = require("../services/medicineService");
const { exportExcel, exportPDF, deleteFile } = require("../services/exportService");
const db = require("../config/db");
const path = require("path");
const fs   = require("fs");

// ── helpers ──────────────────────────────────────────────────────
function stockEmoji(s) {
  return s <= 10 ? "🔴" : s <= 30 ? "🟡" : "🟢";
}

function buildStockText(rows, page, totalPages, sortBy) {
  const sortLabels = {
    id:         "Latest Entry",
    stock_asc:  "Stock ↑ Low→High",
    stock_desc: "Stock ↓ High→Low",
    price_asc:  "Price ↑ Low→High",
    price_desc: "Price ↓ High→Low",
    expiry:     "Expiry Date",
    name:       "Name A→Z",
  };
  let text = `📦 *Medicine Stock* _(${sortLabels[sortBy] || sortBy} | Page ${page}/${totalPages})_\n\n`;
  rows.forEach((m, i) => {
    const e = stockEmoji(m.stock);
    text += `${(page - 1) * 20 + i + 1}. ${e} *${m.name}*\n`;
    text += `   📦 ${m.stock} units | 💰 ₹${m.price} | 🏢 ${m.company || "—"} | 📅 ${m.expiry || "—"}\n\n`;
  });
  return text;
}

function stockNavKeyboard(page, totalPages, sortBy) {
  const nav = [];
  if (page > 1)          nav.push({ text: "◀ Prev", callback_data: `stock_page_${page - 1}_${sortBy}` });
  if (page < totalPages) nav.push({ text: "Next ▶", callback_data: `stock_page_${page + 1}_${sortBy}` });

  const sortButtons = [
    [
      { text: "📈 Stock ↑", callback_data: `stock_page_1_stock_asc` },
      { text: "📉 Stock ↓", callback_data: `stock_page_1_stock_desc` },
    ],
    [
      { text: "💰 Price ↑", callback_data: `stock_page_1_price_asc` },
      { text: "💰 Price ↓", callback_data: `stock_page_1_price_desc` },
    ],
    [
      { text: "📅 Expiry",  callback_data: `stock_page_1_expiry` },
      { text: "🔤 Name",   callback_data: `stock_page_1_name` },
      { text: "🆕 Latest", callback_data: `stock_page_1_id` },
    ],
  ];

  const keyboard = nav.length ? [nav, ...sortButtons] : sortButtons;
  return { inline_keyboard: keyboard };
}

// ════════════════════════════════════════════════════════════════
// /stock
// ════════════════════════════════════════════════════════════════
async function handleStock(bot, chatId, page = 1, sortBy = "id") {
  try {
    const result = await getStock(page, sortBy);
    if (!result.rows.length) {
      return bot.sendMessage(chatId,
        "📦 No medicines yet.\n\n📌 *Add one:*\n`/add`",
        { parse_mode: "Markdown" });
    }
    const text = buildStockText(result.rows, result.page, result.totalPages, result.sortBy);
    await bot.sendMessage(chatId, text, {
      parse_mode: "Markdown",
      reply_markup: stockNavKeyboard(result.page, result.totalPages, result.sortBy),
    });
  } catch (err) {
    bot.sendMessage(chatId, "❌ " + err.message);
  }
}

// ════════════════════════════════════════════════════════════════
// stock pagination callback  →  stock_page_2_price_asc
// ════════════════════════════════════════════════════════════════
async function handleStockCallback(bot, query) {
  const chatId = query.message.chat.id;
  const parts  = query.data.split("_");          // ["stock","page","2","price","asc"]
  const page   = parseInt(parts[2]) || 1;
  const sortBy = parts.slice(3).join("_") || "id";

  try {
    const result = await getStock(page, sortBy);
    const text   = buildStockText(result.rows, result.page, result.totalPages, result.sortBy);
    await bot.editMessageText(text, {
      chat_id:      chatId,
      message_id:   query.message.message_id,
      parse_mode:   "Markdown",
      reply_markup: stockNavKeyboard(result.page, result.totalPages, result.sortBy),
    });
  } catch (err) {
    bot.sendMessage(chatId, "❌ " + err.message);
  }
}

// ════════════════════════════════════════════════════════════════
// /count
// ════════════════════════════════════════════════════════════════
async function handleCount(bot, chatId, lang) {
  try {
    const c = (await getCount()).rows[0];
    const m = {
      en: `📊 *Inventory Summary*\n\n💊 Medicines: *${c.total}*\n📦 Total Units: *${c.total_stock}*\n💰 Inventory Value: *₹${parseFloat(c.total_value || 0).toFixed(2)}*`,
      bn: `📊 *ইনভেন্টরি সারাংশ*\n\n💊 ওষুধ: *${c.total}*\n📦 মোট ইউনিট: *${c.total_stock}*\n💰 মোট মূল্য: *₹${parseFloat(c.total_value || 0).toFixed(2)}*`,
      hi: `📊 *इन्वेंटरी सारांश*\n\n💊 दवाएं: *${c.total}*\n📦 कुल इकाइयां: *${c.total_stock}*\n💰 कुल मूल्य: *₹${parseFloat(c.total_value || 0).toFixed(2)}*`,
    };
    await bot.sendMessage(chatId, m[lang] || m.en, { parse_mode: "Markdown" });
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// /lowstock
// ════════════════════════════════════════════════════════════════
async function handleLowStock(bot, chatId, threshold = 10) {
  try {
    const r = await getLowStock(threshold);
    if (!r.rows.length)
      return bot.sendMessage(chatId,
        `✅ All stocks OK (threshold: ${threshold} units)\n\n_Try: /lowstock 20_`,
        { parse_mode: "Markdown" });

    let text = `⚠️ *Low Stock* (< ${threshold} units)\n\n`;
    r.rows.forEach((m, i) => {
      text += `${i + 1}. ${m.stock <= 5 ? "🔴" : "🟡"} *${m.name}* — ${m.stock} left | ₹${m.price}\n`;
    });
    text += `\n_Use /update name newstock to restock_`;
    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// /range
// ════════════════════════════════════════════════════════════════
async function handleRange(bot, chatId, mn, mx) {
  try {
    const r = await getStockByRange(mn, mx);
    if (!r.rows.length)
      return bot.sendMessage(chatId, `❌ Nothing found in ₹${mn} – ₹${mx}`);

    let text = `💰 *Price Range: ₹${mn} – ₹${mx}*\n\n`;
    r.rows.forEach((m, i) => {
      text += `${i + 1}. ${stockEmoji(m.stock)} *${m.name}* | ${m.stock} units | ₹${m.price}\n`;
    });
    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// /search
// ════════════════════════════════════════════════════════════════
async function handleSearch(bot, chatId, keyword) {
  try {
    const r = await searchMedicine(keyword);
    if (!r.rows.length)
      return bot.sendMessage(chatId,
        `❌ *"${keyword}"* not found.\n\n💡 Try /stock to see all medicines.`,
        { parse_mode: "Markdown" });

    let text = `🔍 *Results for "${keyword}"*\n\n`;
    r.rows.forEach((m, i) => {
      text += `${i + 1}. ${stockEmoji(m.stock)} *${m.name}*\n   📦 ${m.stock} units | 💰 ₹${m.price} | 🏢 ${m.company || "—"} | 📅 ${m.expiry || "—"}\n\n`;
    });
    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// /export
// ════════════════════════════════════════════════════════════════
async function handleExport(bot, chatId) {
  let status = null;
  const ts   = Date.now();
  const tmpDir = path.join(__dirname, "../temp");
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const xlsxPath = path.join(tmpDir, `stock_${ts}.xlsx`);
  const pdfPath  = path.join(tmpDir, `stock_${ts}.pdf`);

  try {
    status = await bot.sendMessage(chatId, "⏳ *Generating stock report...*", { parse_mode: "Markdown" });

    const r = await getAllMedicines();
    if (!r.rows.length) {
      return bot.editMessageText("❌ No medicines to export. Add some with /add first.", {
        chat_id: chatId, message_id: status.message_id,
      });
    }

    const data = r.rows.map(m => ({
      Name:      m.name,
      Stock:     m.stock,
      Price:     parseFloat(m.price || 0),
      Company:   m.company  || "",
      Expiry:    m.expiry   || "",
      CostPrice: parseFloat(m.cost_price || 0),
    }));

    await exportExcel(data, xlsxPath);
    await exportPDF(r.rows, pdfPath, "📦 Medicine Stock Report");

    await bot.editMessageText(`✅ *Done! Sending ${r.rows.length} medicines...*`, {
      chat_id: chatId, message_id: status.message_id, parse_mode: "Markdown",
    });
    await bot.sendDocument(chatId, xlsxPath, { caption: `📊 Stock Excel — ${r.rows.length} items` });
    await bot.sendDocument(chatId, pdfPath,  { caption: `📄 Stock PDF  — ${r.rows.length} items` });

  } catch (err) {
    const errMsg = `❌ Export failed: ${err.message}`;
    if (status) bot.editMessageText(errMsg, { chat_id: chatId, message_id: status.message_id }).catch(() => bot.sendMessage(chatId, errMsg));
    else bot.sendMessage(chatId, errMsg);
  } finally {
    deleteFile(xlsxPath);
    deleteFile(pdfPath);
  }
}

module.exports = {
  handleStock, handleStockCallback,
  handleCount, handleLowStock, handleRange,
  handleSearch, handleExport,
};
