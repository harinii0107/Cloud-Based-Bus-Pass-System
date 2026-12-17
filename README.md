# Cloud-Based Bus Pass System

Book a digital bus pass and get a signed QR code that can be verified with any phone camera.

**Live site:** https://code-alpha-cloud-based-bus-pass-sys.vercel.app/

## Features
- Sign up and log in with JWT sessions in HttpOnly cookies; passwords hashed with scrypt
- Role-based access: passengers see only their own passes, staff can verify any pass
- One-way, weekly, monthly and student passes
- Fare and validity calculated on the server, so the browser cannot change the price
- HMAC-SHA256 signed QR codes: edited or forged passes are rejected
- Verification page showing VALID, EXPIRED, NOT YET ACTIVE or FORGED
- Passes are saved to your account and can be printed or saved as PDF
- Login locks for 15 minutes after 5 wrong passwords

## Tech stack
React, Vite, Node.js, Express, MongoDB Atlas, Vercel, GitHub Actions

## Architecture
```mermaid
flowchart LR
  U[Passenger browser<br/>React + Vite] -->|/api| A[Express API<br/>Vercel Function]
  S[Phone scanning QR] -->|/?verify=token| U
  A -->|save booking| D[(MongoDB Atlas)]
  G[GitHub Actions<br/>daily check] -->|/api/health| A
```

## How booking and verification work
```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as MongoDB
  B->>A: POST /api/login
  A-->>B: JWT in HttpOnly cookie
  B->>A: POST /api/bookings
  A->>A: Validate, price, sign
  A->>D: Save booking
  A-->>B: Pass + signed token (shown as QR)
  B->>A: GET /api/verify?token=...
  A->>A: Check signature, then owner or staff
  A-->>B: Status + pass details
```

## API
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/register`, `/api/login`, `/api/logout` | Accounts and sessions |
| GET | `/api/me` | Current user |
| GET, POST | `/api/bookings` | List or create your passes |
| GET | `/api/verify?token=` | Check a pass |
| GET | `/api/health` | Database and signing status |

## Project structure
```
api/      Vercel entry point
server/   Express app
shared/   Routes and fare rules used by both sides
src/      React frontend
```

## Run locally
Needs Node 22+ and a MongoDB connection string.
```bash
git clone https://github.com/harinii0107/Cloud-Based-Bus-Pass-System.git
cd Cloud-Based-Bus-Pass-System
npm install
cp .env.example .env   # fill in both values
npm run api            # terminal 1
npm run dev            # terminal 2
```

## Limitations
- No online payment, email verification or password reset
- To make someone staff, set `role` to `staff` in the `users` collection
- Staff should check the passenger's name against an ID
