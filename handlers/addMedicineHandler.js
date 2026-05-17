// handlers/addMedicineHandler.js
const { normalizeExpiry } = require("../services/medicineService");

// ════════════════════════════════════════════════════════════════
// /add  — interactive step-by-step
// ════════════════════════════════════════════════════════════════
async function startAddFlow(bot, chatId, userStates) {
  userStates[chatId] = { step: "add_name", medicine: {} };
  await bot.sendMessage(chatId,
    "💊 *Add New Medicine* _(Step 1/5)_\n\n📝 Enter *Medicine Name*:",
    { parse_mode: "Markdown" }
  );
}

// ════════════════════════════════════════════════════════════════
// Message handler for add flow
// ════════════════════════════════════════════════════════════════
async function handleAddFlow(bot, msg, state, userStates, pendingActions) {
  const chatId = msg.chat.id;
  const text   = msg.text.trim();

  // ── Step 1: Name ──────────────────────────────────────────────
  if (state.step === "add_name") {
    if (!text || text.length < 2)
      return bot.sendMessage(chatId, "❌ Name too short. Enter medicine name:");

    state.medicine.name = text;
    state.step = "add_stock";
    return bot.sendMessage(chatId,
      "📦 *Step 2/5* — Enter *Stock Quantity* (numbers only):",
      { parse_mode: "Markdown" }
    );
  }

  // ── Step 2: Stock ─────────────────────────────────────────────
  if (state.step === "add_stock") {
    const val = parseInt(text);
    if (isNaN(val) || val < 0)
      return bot.sendMessage(chatId, "❌ Invalid stock. Enter a number (e.g. 100):");

    state.medicine.stock = val;
    state.step = "add_price";
    return bot.sendMessage(chatId,
      "💰 *Step 3/5* — Enter *Price* per unit (₹):",
      { parse_mode: "Markdown" }
    );
  }

  // ── Step 3: Price ─────────────────────────────────────────────
  if (state.step === "add_price") {
    const val = parseFloat(text);
    if (isNaN(val) || val < 0)
      return bot.sendMessage(chatId, "❌ Invalid price. Enter a number (e.g. 5.50):");

    state.medicine.price = val;
    state.step = "add_company";
    return bot.sendMessage(chatId,
      "🏢 *Step 4/5* — Enter *Company Name*:",
      { parse_mode: "Markdown" }
    );
  }

  // ── Step 4: Company ───────────────────────────────────────────
  if (state.step === "add_company") {
    state.medicine.company = text;
    state.step = "add_expiry";
    return bot.sendMessage(chatId,
      "📅 *Step 5/5* — Enter *Expiry Date*:\n\nAccepted formats:\n`12/2025`  `2025-12`  `Dec 2025`\n\nType `skip` to leave blank.",
      { parse_mode: "Markdown" }
    );
  }

  // ── Step 5: Expiry → Confirm ──────────────────────────────────
  if (state.step === "add_expiry") {
    state.medicine.expiry = text.toLowerCase() === "skip" ? null : normalizeExpiry(text);

    const med = state.medicine;
    const cId = `confirm_add_${Date.now()}`;
    pendingActions[cId] = { ...med };
    delete userStates[chatId];

    return bot.sendMessage(chatId,
      `➕ *Confirm Add Medicine?*\n\n` +
      `💊 *Name:* ${med.name}\n` +
      `📦 *Stock:* ${med.stock} units\n` +
      `💰 *Price:* ₹${med.price}\n` +
      `🏢 *Company:* ${med.company}\n` +
      `📅 *Expiry:* ${med.expiry || "—"}`,
      {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [[
            { text: "✅ Add",    callback_data: cId },
            { text: "❌ Cancel", callback_data: cId.replace("confirm_add", "cancel_add") },
          ]],
        },
      }
    );
  }
}

module.exports = { startAddFlow, handleAddFlow };
