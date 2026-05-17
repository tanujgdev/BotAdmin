const { Pool } = require("pg");

const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 8,                        // Supabase free tier: stay under 10
  min: 1,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 90000,      // 90s for large Excel uploads
});

db.connect()
  .then(() => console.log("✅ PostgreSQL Connected"))
  .catch((err) => console.log("❌ DB Error:", err.message));

db.on("error", (err) => console.log("❌ Pool Error:", err.message));

module.exports = db;
