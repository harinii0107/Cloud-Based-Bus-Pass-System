import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { createRoot } from "react-dom/client";
import { Bus, CalendarDays, CheckCircle2, CreditCard, Download, MapPin, QrCode, Route, TicketCheck } from "lucide-react";
import { ROUTES, PASS_TYPES, fareFor, todayIST } from "../shared/fares.js";
import "./styles.css";

const post = (url, data) =>
  api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data || {}) });

async function api(url, options) {
  const res = await fetch(url, options).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data) throw new Error(data?.error || "Server unreachable. Please try again.");
  return data;
}

function PassQr({ booking }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    QRCode.toDataURL(`${location.origin}/?verify=${booking.token}`, { margin: 1, width: 360 })
      .then(setSrc).catch(() => setSrc(""));
  }, [booking]);
  return src ? <img src={src} width={160} height={160} alt={`QR code for pass ${booking.id}`} /> : null;
}

function Verify({ token }) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    api(`/api/verify?token=${encodeURIComponent(token)}`).then(setResult).catch((e) => setResult({ status: e.message }));
  }, [token]);
  const pass = result?.pass;
  return (
    <main className="app-shell">
      <section className="ticket-history">
        <h1>{result ? result.status : "Checking pass..."}</h1>
        {pass && <p>{pass.id} · {pass.passenger} · {PASS_TYPES[pass.passType].label} · {pass.travelDate} to {pass.validUntil}</p>}
        <a href="/">Back to booking</a>
      </section>
    </main>
  );
}

function Login({ onLogin }) {
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = (key, label, type, extra) => (
    <label>{label}
      <input required type={type} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...extra} />
    </label>
  );
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try { onLogin(await post(isNew ? "/api/register" : "/api/login", form)); }
    catch (e) { setError(e.message); setBusy(false); }
  }
  return (
    <main className="app-shell auth">
      <form className="booking-panel" onSubmit={submit}>
        <h1>{isNew ? "Create your account" : "Log in to your bus pass"}</h1>
        {isNew && field("name", "Name", "text", { maxLength: 80 })}
        {field("email", "Email", "email", { autoComplete: "email" })}
        {field("password", "Password", "password", { minLength: 8, maxLength: 100, autoComplete: isNew ? "new-password" : "current-password" })}
        {error && <p role="alert">{error}</p>}
        <button className="submit-button" type="submit" disabled={busy}>{busy ? "Please wait..." : isNew ? "Sign up" : "Log in"}</button>
        <button type="button" className="link" onClick={() => { setIsNew(!isNew); setError(""); }}>
          {isNew ? "I already have an account" : "New here? Create an account"}
        </button>
      </form>
    </main>
  );
}

function Root() {
  const [user, setUser] = useState(undefined);
  useEffect(() => { api("/api/me").then(setUser).catch(() => setUser(null)); }, []);
  if (user === undefined) return <main className="app-shell auth"><p>Loading...</p></main>;
  if (!user) return <Login onLogin={setUser} />;
  const logout = () => post("/api/logout").then(() => setUser(null)).catch((e) => alert(e.message));
  return (
    <>
      <header className="account">
        <span>{user.name}{user.role === "staff" && " (staff)"}</span>
        <button type="button" onClick={logout}>Log out</button>
      </header>
      {token ? <Verify token={token} /> : <App user={user} />}
    </>
  );
}

function App({ user }) {
  const today = todayIST();
  const [selectedRouteId, setSelectedRouteId] = useState(ROUTES[0].id);
  const [passType, setPassType] = useState("oneWay");
  const [travelDate, setTravelDate] = useState(today);
  const [passenger, setPassenger] = useState(user.name);
  const [bookings, setBookings] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    api("/api/bookings").then(setBookings).catch((e) => setMessage(e.message));
  }, []);

  const selectedRoute = ROUTES.find((route) => route.id === selectedRouteId);
  const fare = fareFor(selectedRoute, passType);

  async function handleBooking(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const pass = await post("/api/bookings", { passenger, routeId: selectedRouteId, passType, travelDate });
      setBookings((current) => [pass, ...current]);
      setMessage(`Pass ${pass.id} created. Find it below.`);
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="hero-band">
        <div className="hero-copy">
          <div className="eyebrow">
            <Bus size={18} />
            Digital bus passes
          </div>
          <h1>Cloud-Based Bus Pass System</h1>
          <p>
            Book a pass in seconds and get a signed QR code that anyone can verify with a phone camera.
          </p>
          <div className="hero-actions">
            <a href="#booking" className="primary-action"><TicketCheck size={18} />Book Pass</a>
          </div>
        </div>
      </section>

      <section className="workspace-grid">
        <form className="booking-panel" id="booking" onSubmit={handleBooking}>
          <div className="section-heading">
            <span>Passenger Booking</span>
            <CheckCircle2 size={20} />
          </div>

          <label>
            Passenger Name
            <input
              required
              value={passenger}
              onChange={(event) => setPassenger(event.target.value)}
              placeholder="Enter passenger name"
            />
          </label>

          <label>
            Route
            <select value={selectedRouteId} onChange={(event) => setSelectedRouteId(event.target.value)}>
              {ROUTES.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.from} to {route.to}
                </option>
              ))}
            </select>
          </label>

          <div className="pass-options">
            {Object.entries(PASS_TYPES).map(([key, pass]) => (
              <button
                type="button"
                className={passType === key ? "active" : ""}
                key={key}
                onClick={() => setPassType(key)}
              >
                {pass.label}
              </button>
            ))}
          </div>

          <label>
            Travel Date
            <input
              required
              type="date"
              min={today}
              value={travelDate}
              onChange={(event) => setTravelDate(event.target.value)}
            />
          </label>

          <div className="fare-box">
            <div>
              <span>Fare</span>
              <strong>₹{fare}</strong>
            </div>
            <p>Valid for {PASS_TYPES[passType].days} day(s). The server confirms the final fare.</p>
          </div>

          {message && <p role="status">{message}</p>}

          <button className="submit-button" type="submit" disabled={busy}>
            <CreditCard size={18} />
            {busy ? "Generating..." : "Generate Pass"}
          </button>
        </form>

        <section className="route-panel">
          <div className="section-heading">
            <span>Your Route</span>
            <Route size={20} />
          </div>
          <div className="route-card">
            <MapPin size={22} />
            <div>
              <h2>{selectedRoute.from}</h2>
              <p>Starting point</p>
            </div>
          </div>
          <div className="route-line" />
          <div className="route-card">
            <MapPin size={22} />
            <div>
              <h2>{selectedRoute.to}</h2>
              <p>{selectedRoute.distance} km, {selectedRoute.duration}</p>
            </div>
          </div>
          <div className="route-data">
            <span>Base fare</span>
            <strong>₹{selectedRoute.baseFare}</strong>
          </div>
        </section>
      </section>

      <section className="ticket-history">
        <div className="section-heading">
          <span>Issued Digital Passes</span>
          <CalendarDays size={20} />
        </div>
        {bookings.length === 0 ? (
          <div className="empty-state">
            <QrCode size={46} />
            <p>No passes generated yet. Create a booking to issue a QR ticket.</p>
          </div>
        ) : (
          <div className="ticket-grid">
            {bookings.map((booking) => (
              <article className="ticket-card" key={booking.id}>
                <div className="ticket-top">
                  <div>
                    <strong>{booking.id}</strong>
                    <span>{PASS_TYPES[booking.passType].label}</span>
                  </div>
                  <PassQr booking={booking} />
                </div>
                <p>{ROUTES.find((r) => r.id === booking.routeId).from} to {ROUTES.find((r) => r.id === booking.routeId).to}</p>
                <div className="ticket-meta">
                  <span>{booking.passenger}</span>
                  <span>{booking.travelDate}</span>
                  <span>₹{booking.fare}</span>
                </div>
                <button type="button" onClick={() => window.print()}>
                  <Download size={16} />
                  Print / Save PDF
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

const token = new URLSearchParams(location.search).get("verify");
createRoot(document.getElementById("root")).render(<Root />);
