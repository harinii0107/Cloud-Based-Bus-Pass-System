import express from "express";
import crypto from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";
import jwt from "jsonwebtoken";
import { ROUTES, PASS_TYPES, fareFor, todayIST } from "../shared/fares.js";

const app = express();
app.use(express.json({ limit: "5kb" }));

let dbPromise;
function getDb() {
  if (!process.env.MONGODB_URI) return Promise.reject(new Error("MONGODB_URI not set"));
  dbPromise ||= new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 4000 })
    .connect()
    .then(async (client) => {
      const db = client.db("busgo");
      await db.collection("users").createIndex({ email: 1 }, { unique: true });
      return db;
    })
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

const jwtKey = () => sign("session-key");
const scrypt = (password, salt) => crypto.scryptSync(password, salt, 64);
const COOKIE = "HttpOnly; Secure; SameSite=Strict; Path=/";
const publicUser = (u) => ({ name: u.name, email: u.email, role: u.role });

function startSession(res, user) {
  const session = jwt.sign({ sub: String(user._id) }, jwtKey(), { expiresIn: "2h" });
  res.setHeader("Set-Cookie", `session=${session}; Max-Age=7200; ${COOKIE}`);
  res.json(publicUser(user));
}

async function requireUser(req, res, next) {
  let id;
  try {
    const raw = (req.headers.cookie || "").match(/(?:^|; )session=([^;]+)/)[1];
    id = jwt.verify(raw, jwtKey(), { algorithms: ["HS256"] }).sub;
  } catch { return res.status(401).json({ error: "Please log in." }); }
  req.user = await (await getDb()).collection("users").findOne({ _id: new ObjectId(id) });
  if (!req.user) return res.status(401).json({ error: "Please log in." });
  next();
}

app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!process.env.PASS_SECRET && req.path !== "/health")
    return res.status(503).json({ error: "Service temporarily unavailable." });
  next();
});

app.post("/api/register", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!name || name.length > 80) return res.status(400).json({ error: "Enter your name (up to 80 characters)." });
  if (email.length > 120 || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email." });
  if (password.length < 8 || password.length > 100) return res.status(400).json({ error: "Password must be 8 to 100 characters." });
  const salt = crypto.randomBytes(16);
  const user = { name, email, salt: salt.toString("hex"), hash: scrypt(password, salt).toString("hex"), role: "passenger" };
  try { user._id = (await (await getDb()).collection("users").insertOne(user)).insertedId; }
  catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: "That email is already registered. Log in instead." });
    throw err;
  }
  startSession(res, user);
});

app.post("/api/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "").slice(0, 100);
  const users = (await getDb()).collection("users");
  const user = await users.findOne({ email });
  if (user?.lockedUntil > Date.now()) return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
  const ok = user && crypto.timingSafeEqual(scrypt(password, Buffer.from(user.salt, "hex")), Buffer.from(user.hash, "hex"));
  if (!ok) {
    if (user) {
      const fails = (user.fails || 0) + 1;
      await users.updateOne({ _id: user._id }, { $set: fails >= 5 ? { fails: 0, lockedUntil: Date.now() + 900000 } : { fails } });
    }
    return res.status(401).json({ error: "Wrong email or password." });
  }
  await users.updateOne({ _id: user._id }, { $set: { fails: 0 } });
  startSession(res, user);
});

app.post("/api/logout", (_req, res) => {
  res.setHeader("Set-Cookie", `session=; Max-Age=0; ${COOKIE}`);
  res.json({ ok: true });
});

app.get("/api/me", requireUser, (req, res) => res.json(publicUser(req.user)));

const withToken = (pass) => {
  const body = Buffer.from(JSON.stringify(pass)).toString("base64url");
  return { ...pass, token: `${body}.${sign(body)}` };
};

app.get("/api/bookings", requireUser, async (req, res) => {
  const list = await (await getDb()).collection("bookings")
    .find({ uid: String(req.user._id) }, { projection: { _id: 0, email: 0, createdAt: 0 } })
    .sort({ createdAt: -1 }).limit(10).toArray();
  res.json(list.map(withToken));
});

app.post("/api/bookings", requireUser, async (req, res) => {
  const { passenger, routeId, passType, travelDate } = req.body || {};
  const route = ROUTES.find((r) => r.id === routeId);
  const name = String(passenger || "").trim();
  const date = new Date(`${travelDate}T00:00:00Z`);

  if (!name || name.length > 80) return res.status(400).json({ error: "Enter a name (up to 80 characters)." });
  if (!route || !Object.hasOwn(PASS_TYPES, passType)) return res.status(400).json({ error: "Choose a route and pass type." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(travelDate) || Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== travelDate || travelDate < todayIST())
    return res.status(400).json({ error: "Choose today or a future date." });

  date.setUTCDate(date.getUTCDate() + PASS_TYPES[passType].days - 1);
  const pass = {
    id: `CBP-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    uid: String(req.user._id), passenger: name, routeId, passType, travelDate,
    validUntil: date.toISOString().slice(0, 10),
    fare: fareFor(route, passType),
  };
  await (await getDb()).collection("bookings").insertOne({ ...pass, email: req.user.email, createdAt: new Date() });
  res.status(201).json(withToken(pass));
});

app.get("/api/verify", requireUser, (req, res) => {
  const [body, mac = ""] = String(req.query.token || "").split(".");
  const expected = Buffer.from(sign(body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given))
    return res.json({ status: "FORGED" });
  const pass = JSON.parse(Buffer.from(body, "base64url").toString());
  if (req.user.role !== "staff" && pass.uid !== String(req.user._id))
    return res.status(403).json({ error: "This pass belongs to someone else." });
  const today = todayIST();
  const status = today < pass.travelDate ? "NOT YET ACTIVE" : today > pass.validUntil ? "EXPIRED" : "VALID";
  res.json({ status, pass });
});

app.use((err, _req, res, _next) => {
  console.error(err.message);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

export default app;
