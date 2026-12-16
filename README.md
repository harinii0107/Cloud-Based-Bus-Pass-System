# Cloud-Based Bus Pass System

Book a digital bus pass and get a QR code. Built for the CodeAlpha internship.

## Features

- Route and pass-type based fares
- QR code with a SHA-256 checksum
- Bookings saved to Firestore, with browser storage as fallback
- Simulated server scaling panel

## Tech stack

React, Vite, Firebase Firestore

## Run locally

```bash
git clone https://github.com/harinii0107/CodeAlpha_CloudBasedBusPassSystem.git
cd CodeAlpha_CloudBasedBusPassSystem
npm install
cp .env.example .env   # optional Firebase values
npm run dev
```

## Limitations

- No user accounts. Fares are calculated in the browser.
- The checksum is not a signature, so it does not prevent forged passes.
- Server scaling is a simulation.
