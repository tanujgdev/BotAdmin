const db = require("../config/db");

// ==========================
// NORMALIZE EXPIRY
// ==========================
function normalizeExpiry(expiry) {
  if (!expiry) return null;
  const s = String(expiry).trim();

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const [, mm, yyyy] = s.split("/");
    return `${mm}/${yyyy}`;
  }
  if (/^\d{4}-\d{2}/.test(s)) {
    const [yyyy, mm] = s.split("-");
    return `${mm}/${yyyy}`;
  }
  if (/^\d{2}\/\d{4}$/.test(s)) return s;

  const months = ["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const m = s.toLowerCase().match(/([a-z]+)\s+(\d{4})/);
  if (m) {
    const idx = months.findIndex(x => m[1].startsWith(x));
    if (idx >= 0) return `${String(idx + 1).padStart(2, "0")}/${m[2]}`;
  }

  return s;
}

// ==========================
// ADD MEDICINE
// ==========================
async function addMedicine({ name, stock, price, company, expiry, cost_price }) {
  return await db.query(
    `INSERT INTO medicines (name, stock, price, company, expiry, cost_price)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (name)
     DO UPDATE SET
       stock      = medicines.stock + EXCLUDED.stock,
       price      = EXCLUDED.price,
       company    = EXCLUDED.company,
       expiry     = EXCLUDED.expiry,
       cost_price = EXCLUDED.cost_price`,
    [name, stock, price, company, expiry, cost_price || price]
  );
}

// ==========================
// UPDATE STOCK
// ==========================
async function updateStock(name, stock) {
  return await db.query(
    `UPDATE medicines SET stock=$1 WHERE LOWER(name)=LOWER($2)`,
    [stock, name]
  );
}

// ==========================
// DELETE MEDICINE
// ==========================
async function deleteMedicine(name) {
  return await db.query(
    `DELETE FROM medicines WHERE LOWER(name)=LOWER($1)`,
    [name]
  );
}

// ==========================
// DELETE ALL
// ==========================
async function deleteAll() {
  return await db.query(`TRUNCATE TABLE medicines RESTART IDENTITY`);
}

// ==========================
// GET STOCK — paginated + sortable
// sortBy: 'id'|'stock_asc'|'stock_desc'|'price_asc'|'price_desc'|'expiry'|'name'
// ==========================
async function getStock(page = 1, sortBy = "id") {
  const limit  = 20;
  const offset = (page - 1) * limit;

  const orderMap = {
    id:          "id DESC",
    stock_asc:   "stock ASC",
    stock_desc:  "stock DESC",
    price_asc:   "price ASC",
    price_desc:  "price DESC",
    expiry:      "expiry ASC NULLS LAST",
    name:        "name ASC",
  };
  const order = orderMap[sortBy] || "id DESC";

  const [rows, total] = await Promise.all([
    db.query(`SELECT * FROM medicines ORDER BY ${order} LIMIT $1 OFFSET $2`, [limit, offset]),
    db.query(`SELECT COUNT(*) AS cnt FROM medicines`),
  ]);

  return {
    rows:       rows.rows,
    total:      parseInt(total.rows[0].cnt),
    page,
    totalPages: Math.ceil(parseInt(total.rows[0].cnt) / limit),
    sortBy,
  };
}

// ==========================
// GET ALL MEDICINES (export)
// ==========================
async function getAllMedicines() {
  return await db.query(`SELECT * FROM medicines ORDER BY name ASC`);
}

// ==========================
// SEARCH — case-insensitive, partial match
// ==========================
async function searchMedicine(keyword) {
  return await db.query(
    `SELECT * FROM medicines
     WHERE LOWER(name) LIKE LOWER($1)
     ORDER BY
       CASE WHEN LOWER(name) = LOWER($2) THEN 0
            WHEN LOWER(name) LIKE LOWER($3) THEN 1
            ELSE 2 END,
       name ASC`,
    [`%${keyword}%`, keyword, `${keyword}%`]
  );
}

// ==========================
// LOW STOCK
// ==========================
async function getLowStock(threshold = 10) {
  return await db.query(
    `SELECT * FROM medicines WHERE stock < $1 ORDER BY stock ASC`,
    [threshold]
  );
}

// ==========================
// STOCK BY PRICE RANGE
// ==========================
async function getStockByRange(minPrice, maxPrice) {
  return await db.query(
    `SELECT * FROM medicines
     WHERE price >= $1 AND price <= $2
     ORDER BY price ASC`,
    [minPrice, maxPrice]
  );
}

// ==========================
// COUNT / SUMMARY
// ==========================
async function getCount() {
  return await db.query(
    `SELECT
       COUNT(*)                                 AS total,
       COALESCE(SUM(stock), 0)                  AS total_stock,
       COALESCE(SUM(stock::numeric * price), 0) AS total_value
     FROM medicines`
  );
}

module.exports = {
  addMedicine,
  updateStock,
  deleteMedicine,
  deleteAll,
  getStock,
  getAllMedicines,
  searchMedicine,
  getLowStock,
  getStockByRange,
  getCount,
  normalizeExpiry,
};
