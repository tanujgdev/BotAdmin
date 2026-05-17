// handlers/salesHandlers.js
const { getTodaySales, getProfitLoss, recordSale } = require("../services/salesService");
const { exportExcel, exportPDF, deleteFile }        = require("../services/exportService");
const db   = require("../config/db");
const path = require("path");
const fs   = require("fs");

// ════════════════════════════════════════════════════════════════
// /sales
// ════════════════════════════════════════════════════════════════
async function handleSales(bot, chatId) {
  try {
    const r = await getTodaySales();
    if (!r.rows.length)
      return bot.sendMessage(chatId,
        "📊 No sales today.\n\n📌 *Example:* `/sell Paracetamol 5 7`",
        { parse_mode: "Markdown" });

    let text = "📊 *Today's Sales*\n\n";
    let totalRev = 0, totalProfit = 0;
    r.rows.forEach((s, i) => {
      const rev    = parseFloat(s.sell_price) * s.quantity;
      totalRev    += rev;
      totalProfit += parseFloat(s.profit || 0);
      text += `${i + 1}. 💊 *${s.medicine_name}* × ${s.quantity} @ ₹${s.sell_price} = ₹${rev.toFixed(2)}\n`;
    });
    text += `\n━━━━━━\n💵 Total Revenue: *₹${totalRev.toFixed(2)}*\n${totalProfit >= 0 ? "✅" : "❌"} Net P/L: *₹${totalProfit.toFixed(2)}*`;
    await bot.sendMessage(chatId, text, { parse_mode: "Markdown" });
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// /profit
// ════════════════════════════════════════════════════════════════
async function handleProfit(bot, chatId) {
  try {
    const row  = (await getProfitLoss()).rows[0];
    const rev  = parseFloat(row.total_revenue || 0);
    const cost = parseFloat(row.total_cost    || 0);
    const net  = parseFloat(row.total_profit  || (rev - cost));
    await bot.sendMessage(chatId,
      `📊 *All-Time P&L Report*\n\n💵 Revenue: *₹${rev.toFixed(2)}*\n🏷️ Cost:    *₹${cost.toFixed(2)}*\n━━━━━━\n${net >= 0 ? "✅ Profit" : "❌ Loss"}: *₹${Math.abs(net).toFixed(2)}*\n\n📦 Items Sold: *${row.total_items || 0}*\n🔢 Transactions: *${row.total_transactions || 0}*`,
      { parse_mode: "Markdown" }
    );
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// /sell — build confirm message, store in pendingActions
// ════════════════════════════════════════════════════════════════
async function handleSell(bot, chatId, args, fromId, pendingActions) {
  try {
    if (args.length < 3)
      return bot.sendMessage(chatId,
        "❌ *Format:* `/sell name qty price`\n\n📌 *Example:* `/sell Paracetamol 5 7`\n_Sells 5 units at ₹7 each_",
        { parse_mode: "Markdown" });

    const sellPrice = parseFloat(args[args.length - 1]);
    const qty       = parseInt(args[args.length - 2]);
    const name      = args.slice(0, args.length - 2).join(" ");

    if (isNaN(sellPrice) || isNaN(qty) || qty <= 0)
      return bot.sendMessage(chatId,
        "❌ Invalid qty or price.\n\n📌 *Example:* `/sell Paracetamol 5 7`",
        { parse_mode: "Markdown" });

    const med = await db.query(`SELECT * FROM medicines WHERE LOWER(name)=LOWER($1)`, [name]);
    if (!med.rows.length)
      return bot.sendMessage(chatId,
        `❌ *${name}* not found.\n\n💡 Try /search ${name.split(" ")[0]}`,
        { parse_mode: "Markdown" });

    const m      = med.rows[0];
    if (m.stock < qty)
      return bot.sendMessage(chatId,
        `❌ Only *${m.stock}* units available for *${m.name}*!`,
        { parse_mode: "Markdown" });

    const rev    = sellPrice * qty;
    const cost   = parseFloat(m.cost_price || m.price) * qty;
    const profit = rev - cost;
    const cId    = `confirm_sell_${Date.now()}`;

    pendingActions[cId] = { name: m.name, qty, sellPrice, rev, cost, profit, medId: m.id, tid: fromId };

    await bot.sendMessage(chatId,
      `🛒 *Confirm Sale?*\n\n💊 *${m.name}* × ${qty}\n💰 ₹${sellPrice}/unit → Total: ₹${rev.toFixed(2)}\n🏷️ Cost: ₹${cost.toFixed(2)}\n${profit >= 0 ? "✅ Profit" : "⚠️ Loss"}: ₹${Math.abs(profit).toFixed(2)}`,
      {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [[
            { text: "✅ Confirm", callback_data: cId },
            { text: "❌ Cancel",  callback_data: cId.replace("confirm_sell", "cancel_sell") },
          ]],
        },
      }
    );
  } catch (err) { bot.sendMessage(chatId, "❌ " + err.message); }
}

// ════════════════════════════════════════════════════════════════
// Confirm sell callback
// ════════════════════════════════════════════════════════════════
async function confirmSell(bot, chatId, sd) {
  await db.query(`UPDATE medicines SET stock=stock-$1 WHERE id=$2`, [sd.qty, sd.medId]);
  await recordSale({
    medicine_name: sd.name,
    quantity:      sd.qty,
    sell_price:    sd.sellPrice,
    cost_price:    sd.cost / sd.qty,
    sold_by_telegram_id: sd.tid,
  });
  return bot.sendMessage(chatId,
    `✅ *Sold!*\n\n💊 *${sd.name}* × ${sd.qty}\n💵 Revenue: ₹${sd.rev.toFixed(2)}\n${sd.profit >= 0 ? "✅ Profit" : "⚠️ Loss"}: ₹${Math.abs(sd.profit).toFixed(2)}`,
    { parse_mode: "Markdown" }
  );
}

// ════════════════════════════════════════════════════════════════
// /exportsales
// ════════════════════════════════════════════════════════════════
async function handleExportSales(bot, chatId) {
  let status = null;
  const ts   = Date.now();
  const tmpDir = path.join(__dirname, "../temp");
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

  const xlsxPath = path.join(tmpDir, `sales_${ts}.xlsx`);
  const pdfPath  = path.join(tmpDir, `sales_${ts}.pdf`);

  try {
    status = await bot.sendMessage(chatId, "⏳ *Generating sales report...*", { parse_mode: "Markdown" });

    const r = await getTodaySales();
    if (!r.rows.length) {
      return bot.editMessageText("❌ No sales today. Record a sale with /sell first.", {
        chat_id: chatId, message_id: status.message_id,
      });
    }

    const data = r.rows.map(s => ({
      Medicine:     s.medicine_name,
      Qty:          s.quantity,
      SellPrice:    parseFloat(s.sell_price  || 0),
      CostPrice:    parseFloat(s.cost_price  || 0),
      TotalRevenue: parseFloat(s.total_price || 0) || parseFloat(s.sell_price || 0) * s.quantity,
      Profit:       parseFloat(s.profit      || 0),
      SoldAt:       new Date(s.sold_at).toLocaleString("en-IN"),
    }));

    await exportExcel(data, xlsxPath);
    await exportPDF(r.rows, pdfPath, "🛒 Today's Sales Report");

    await bot.editMessageText(`✅ *Done! Sending ${r.rows.length} transactions...*`, {
      chat_id: chatId, message_id: status.message_id, parse_mode: "Markdown",
    });
    await bot.sendDocument(chatId, xlsxPath, { caption: `📊 Sales Excel — ${r.rows.length} transactions` });
    await bot.sendDocument(chatId, pdfPath,  { caption: `📄 Sales PDF  — ${r.rows.length} transactions` });

  } catch (err) {
    const errMsg = `❌ Export failed: ${err.message}`;
    if (status) bot.editMessageText(errMsg, { chat_id: chatId, message_id: status.message_id }).catch(() => bot.sendMessage(chatId, errMsg));
    else bot.sendMessage(chatId, errMsg);
  } finally {
    deleteFile(xlsxPath);
    deleteFile(pdfPath);
  }
}

module.exports = { handleSales, handleProfit, handleSell, confirmSell, handleExportSales };
