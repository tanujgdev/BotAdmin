const db = require("../config/db");

// ==========================
// RECORD SALE
// NOTE: stock is deducted in index.js callback (confirm_sell_),
//       so we do NOT deduct it again here.
// ==========================
//async function recordSale({ medicine_name, quantity, sell_price, cost_price, sold_by_telegram_id }) {
  //const profit = (parseFloat(sell_price) - parseFloat(cost_price || 0)) * parseInt(quantity);

  //return await db.query(
   // `INSERT INTO sales
     //  (medicine_name, quantity, sell_price, cost_price, profit, sold_by_telegram_id)
    // VALUES ($1,$2,$3,$4,$5,$6)`,
   // [medicine_name, quantity, sell_price, cost_price || 0, profit, sold_by_telegram_id]
 // );
  // ⚠️  DO NOT call UPDATE medicines SET stock = stock - $1 here.
  //     index.js already does it before calling recordSale().
//}


// RECORD SALE
// ==========================
async function recordSale({
  medicine_name,
  quantity,
  sell_price,
  cost_price,
  sold_by_telegram_id
}) {

  const total_price =
    parseFloat(sell_price) * parseInt(quantity);

  const profit =
    (parseFloat(sell_price) -
      parseFloat(cost_price || 0))
      * parseInt(quantity);

  return await db.query(
    `INSERT INTO sales
      (
        medicine_name,
        quantity,
        sell_price,
        cost_price,
        total_price,
        profit,
        sold_by_telegram_id
      )
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      medicine_name,
      quantity,
      sell_price,
      cost_price || 0,
      total_price,
      profit,
      sold_by_telegram_id
    ]
  );
}


// ==========================
// TODAY'S SALES
// ==========================
async function getTodaySales() {
  return await db.query(
    `SELECT * FROM sales
     WHERE sold_at >= CURRENT_DATE
     ORDER BY sold_at DESC`
  );
}

// ==========================
// PROFIT & LOSS
// ==========================
async function getProfitLoss() {
  return await db.query(
    `SELECT
       COALESCE(SUM(sell_price * quantity), 0) AS total_revenue,
       COALESCE(SUM(cost_price * quantity), 0) AS total_cost,
       COALESCE(SUM(profit),               0) AS total_profit,
       COALESCE(SUM(quantity),             0) AS total_items,
       COUNT(*)                               AS total_transactions
     FROM sales`
  );
}

module.exports = { recordSale, getTodaySales, getProfitLoss };
