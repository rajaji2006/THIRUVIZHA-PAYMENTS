const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 958566Vr@;
const SESSION_SECRET = process.env.SESSION_SECRET || Velraju;
const RECEIVER_UPI_ID = process.env.RECEIVER_UPI_ID || "srajaji02@oksbi";
const DB_PATH = process.env.DB_PATH || path.join(__dirname, "data", "payments.db");

if (!ADMIN_PASSWORD || !SESSION_SECRET) {
  console.error("Set ADMIN_PASSWORD and SESSION_SECRET environment variables.");
  process.exit(1);
}
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  payer_upi_id TEXT NOT NULL,
  utr TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL CHECK(amount = 200),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','VERIFIED','REJECTED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  verified_at TEXT
);
`);

app.use(session({
  name: "thiru_admin",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "strict", secure: "auto", maxAge: 8 * 60 * 60 * 1000 }
}));

const clean = (v, max) => String(v || "").trim().slice(0, max);
const adminOnly = (req, res, next) => req.session && req.session.admin
  ? next() : res.status(401).json({ error: "Admin login required" });

app.get("/config", (req, res) => res.json({ receiverUpiId: RECEIVER_UPI_ID, amount: 200 }));
app.post("/api/submit", (req, res) => {
  const name = clean(req.body.name, 80);
  const payerUpi = clean(req.body.payerUpi, 120).toLowerCase();
  const utr = clean(req.body.utr, 80);
  if (name.length < 2) return res.status(400).json({ error: "Enter your name." });
  if (!/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(payerUpi)) return res.status(400).json({ error: "Enter a valid UPI ID." });
  if (!/^[a-zA-Z0-9-]{6,80}$/.test(utr)) return res.status(400).json({ error: "Enter a valid UTR / transaction reference." });
  try {
    const info = db.prepare("INSERT INTO payments (customer_name,payer_upi_id,utr,amount) VALUES (?,?,?,200)")
      .run(name, payerUpi, utr);
    res.json({ ok: true, id: info.lastInsertRowid, status: "PENDING", message: "Payment details submitted. Admin verification is pending." });
  } catch (e) {
    if (String(e.message).includes("UNIQUE")) return res.status(409).json({ error: "This transaction ID has already been submitted." });
    console.error(e);
    res.status(500).json({ error: "Could not save payment details." });
  }
});

app.post("/admin/login", (req, res) => {
  const password = String(req.body.password || "");
  if (password !== ADMIN_PASSWORD) return res.status(401).json({ error: "Incorrect admin password." });
  req.session.admin = true;
  res.json({ ok: true });
});
app.post("/admin/logout", (req, res) => req.session.destroy(() => res.json({ ok: true })));
app.get("/admin/payments", adminOnly, (req, res) => {
  const rows = db.prepare("SELECT id, customer_name, payer_upi_id, utr, amount, status, created_at, verified_at FROM payments ORDER BY id DESC").all();
  res.json(rows);
});
app.post("/admin/payments/:id/verify", adminOnly, (req, res) => {
  const result = db.prepare("UPDATE payments SET status='VERIFIED', verified_at=datetime('now') WHERE id=? AND status='PENDING'")
    .run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Pending payment not found." });
  res.json({ ok: true });
});
app.post("/admin/payments/:id/reject", adminOnly, (req, res) => {
  const result = db.prepare("UPDATE payments SET status='REJECTED' WHERE id=? AND status='PENDING'")
    .run(Number(req.params.id));
  if (!result.changes) return res.status(404).json({ error: "Pending payment not found." });
  res.json({ ok: true });
});

app.use(express.static(path.join(__dirname, "public")));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`THIRUVIZHA PAYMENTS listening on ${PORT}`));
