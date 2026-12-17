import express from "express";
import crypto from "node:crypto";
import { MongoClient } from "mongodb";
import { ROUTES, PASS_TYPES, fareFor, todayIST } from "../shared/fares.js";

const app = express();
app.use(express.json({ limit: "5kb" }));

let dbPromise;
function getDb() {
  if (!process.env.MONGODB_URI) return Promise.reject(new Error("MONGODB_URI not set"));
  dbPromise ||= new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 4000 })
    .connect()
    .then((client) => client.db("busgo"))
    .catch((err) => { dbPromise = undefined; throw err; });
  return dbPromise;
}

const sign = (data) =>
  crypto.createHmac("sha256", process.env.PASS_SECRET).update(data).digest("base64url");

app.get("/api/health", async (_req, res) => {
  let db = false;
  try { await (await getDb()).command({ ping: 1 }); db = true; } catch {}
  const signing = Boolean(process.env.PASS_SECRET);
  res.status(db && signing ? 200 : 503).json({ db, signing });
});

app.post("/api/bookings", async (req, res) => {
  const { passenger, email, routeId, passType, travelDate } = req.body || {};
  const route = ROUTES.find((r) => r.id === routeId);
  const name = String(passenger || "").trim();
  const mail = String(email || "").trim();
  const date = new Date(`${travelDate}T00:00:00Z`);

  if (!name || name.length > 80) return res.status(400).json({ error: "Enter a name (up to 80 characters)." });
  if (mail.length > 120 || !/^\S+@\S+\.\S+$/.test(mail)) return res.status(400).json({ error: "Enter a valid email." });
  if (!route || !Object.hasOwn(PASS_TYPES, passType)) return res.status(400).json({ error: "Choose a route and pass type." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate) || Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== travelDate || travelDate < todayIST())
    return res.status(400).json({ error: "Choose today or a future date." });
  if (!process.env.PASS_SECRET) return res.status(503).json({ error: "Booking is temporarily unavailable." });

  date.setUTCDate(date.getUTCDate() + PASS_TYPES[passType].days - 1);
  const pass = {
    id: `CBP-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    passenger: name, routeId, passType, travelDate,
    validUntil: date.toISOString().slice(0, 10),
    fare: fareFor(route, passType),
  };
  const body = Buffer.from(JSON.stringify(pass)).toString("base64url");
  const token = `${body}.${sign(body)}`;

  let saved = false;
  try {
    await (await getDb()).collection("bookings").insertOne({ ...pass, email: mail, createdAt: new Date() });
    saved = true;
  } catch (err) { console.error("DB save failed:", err.message); }

  res.status(201).json({ ...pass, token, saved });
});

app.get("/api/verify", (req, res) => {
  if (!process.env.PASS_SECRET) return res.status(503).json({ error: "Verification unavailable." });
  const [body, mac = ""] = String(req.query.token || "").split(".");
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given))
    return res.json({ status: "FORGED" });
  const pass = JSON.parse(Buffer.from(body, "base64url").toString());
  const today = todayIST();
  const status = today < pass.travelDate ? "NOT YET ACTIVE" : today > pass.validUntil ? "EXPIRED" : "VALID";
  res.json({ status, pass });
});

export default app;
