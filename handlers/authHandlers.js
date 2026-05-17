// handlers/authHandlers.js
const bcrypt = require("bcryptjs");
const db     = require("../config/db");

// ════════════════════════════════════════════════════════════════
// REGISTRATION STATE MACHINE
// Checks BOTH employee code AND phone for duplicates
// ════════════════════════════════════════════════════════════════
async function handleRegFlow(bot, msg, state, userStates, t, tryDelete) {
  const chatId = msg.chat.id;
  const text   = msg.text.trim();
  const lang   = state.lang || "en";

  // Step 1 — Full name
  if (state.step === "reg_full_name") {
    if (text.length < 2)
      return bot.sendMessage(chatId, "❌ Name too short. Enter full name:", { parse_mode: "Markdown" });
    state.full_name = text;
    state.step = "reg_phone";
    return bot.sendMessage(chatId, t(lang, "step2"), { parse_mode: "Markdown" });
  }

  // Step 2 — Phone
  if (state.step === "reg_phone") {
    if (!/^\d{10,15}$/.test(text))
      return bot.sendMessage(chatId, t(lang, "badPhone"), { parse_mode: "Markdown" });

    // Check duplicate phone
    const phoneCheck = await db.query(
      `SELECT id FROM registered_users WHERE phone=$1`, [text]
    );
    if (phoneCheck.rows.length) {
      return bot.sendMessage(chatId,
        "⚠️ *This phone number is already registered!*\nUse /start to login.",
        { parse_mode: "Markdown" });
    }

    state.phone = text;
    state.step  = "reg_email";
    return bot.sendMessage(chatId, t(lang, "step3"), { parse_mode: "Markdown" });
  }

  // Step 3 — Email (optional)
  if (state.step === "reg_email") {
    state.email = text.toLowerCase() === "skip" ? null : text;
    state.step  = "reg_emp_code";
    return bot.sendMessage(chatId, t(lang, "step4"), { parse_mode: "Markdown" });
  }

  // Step 4 — Employee Code (unique check)
  if (state.step === "reg_emp_code") {
    const ex = await db.query(
      `SELECT id FROM registered_users WHERE LOWER(emp_code)=LOWER($1)`, [text]
    );
    if (ex.rows.length)
      return bot.sendMessage(chatId, t(lang, "dupEmp"), { parse_mode: "Markdown" });

    state.emp_code = text;
    state.step     = "reg_password";
    return bot.sendMessage(chatId, t(lang, "step5"), { parse_mode: "Markdown" });
  }

  // Step 5 — Password
  if (state.step === "reg_password") {
    await tryDelete(chatId, msg.message_id);
    if (text.length < 6)
      return bot.sendMessage(chatId, t(lang, "pwShort"), { parse_mode: "Markdown" });
    state.password = text;
    state.step     = "reg_confirm_password";
    return bot.sendMessage(chatId, t(lang, "confirmPw"), { parse_mode: "Markdown" });
  }

  // Step 6 — Confirm Password
  if (state.step === "reg_confirm_password") {
    await tryDelete(chatId, msg.message_id);
    if (text !== state.password)
      return bot.sendMessage(chatId, t(lang, "pwMismatch"), { parse_mode: "Markdown" });

    const hash = await bcrypt.hash(state.password, 10);
    await db.query(
      `INSERT INTO registered_users (telegram_id, full_name, phone, email, emp_code, password_hash)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (telegram_id) DO UPDATE SET emp_code=$5, password_hash=$6`,
      [msg.from.id, state.full_name, state.phone, state.email, state.emp_code, hash]
    );
    await db.query(`UPDATE users SET full_name=$1 WHERE telegram_id=$2`, [state.full_name, msg.from.id]);

    const { full_name, phone, emp_code } = state;
    delete userStates[chatId];

    await bot.sendMessage(chatId, t(lang, "regOk", full_name, phone, emp_code), { parse_mode: "Markdown" });

    // Auto-proceed to login
    userStates[chatId] = { step: "login_emp_id", lang };
    return bot.sendMessage(chatId, t(lang, "loginEmp"), { parse_mode: "Markdown" });
  }
}

// ════════════════════════════════════════════════════════════════
// LOGIN STATE MACHINE
// ════════════════════════════════════════════════════════════════
async function handleLoginFlow(bot, msg, state, userStates, t, tryDelete, setUserLang) {
  const chatId = msg.chat.id;
  const text   = msg.text.trim();
  const lang   = state.lang || "en";

  // Step 1 — Employee code
  if (state.step === "login_emp_id") {
    state.login_emp = text;
    state.step      = "login_password";
    return bot.sendMessage(chatId, t(lang, "loginPw"), { parse_mode: "Markdown" });
  }

  // Step 2 — Password
  if (state.step === "login_password") {
    await tryDelete(chatId, msg.message_id);

    const r = await db.query(
      `SELECT * FROM registered_users WHERE LOWER(emp_code)=LOWER($1)`,
      [state.login_emp]
    );
    if (!r.rows.length) {
      delete userStates[chatId];
      return bot.sendMessage(chatId, t(lang, "notFound"), { parse_mode: "Markdown" });
    }

    const user = r.rows[0];
    const ok   = await bcrypt.compare(text, user.password_hash);
    delete userStates[chatId];

    if (!ok) return bot.sendMessage(chatId, t(lang, "loginFail"), { parse_mode: "Markdown" });

    await setUserLang(msg.from.id, lang);
    return bot.sendMessage(chatId, t(lang, "loginOk", user.full_name), { parse_mode: "Markdown" });
  }
}

module.exports = { handleRegFlow, handleLoginFlow };
