# StagePass UC-12 — Live Events Ticketing & Venue Seat Reservation Platform

A full-stack modular ticketing and seat reservation platform built with **React (Vite + Tailwind CSS)**, **Node.js + Express**, and **SQLite (`sql.js`)**.

## Core Modules Implemented

1. **Role-Based Access & Quick Switcher**: Switch between **Buyer**, **Event Organizer**, **Venue Manager**, and **Gate Staff** directly in the navbar (plus switch between demo Buyer profiles to test multi-user holds and transfers).
2. **Event Discovery**: Filter concerts, comedy shows, and sports events by **City**, **Date**, **Genre**, and keyword search.
3. **Venue & Seat Map Configurator**: Create venues, generate sections/rows/seats, toggle **Accessible** and **Blocked** seats interactively, and assign per-show price categories.
4. **Interactive Seat Selection & Concurrency**:
   - Real-time statuses: Available, Held by You, Held by Other, Sold, Blocked.
   - **8-minute countdown hold** with automatic expiry release.
   - **Orphan Seat Rule**: Prevents leaving a single isolated empty seat between selected and sold seats.
   - **Configurable Max-Ticket Limit** per buyer per event.
   - **Transactional Locking**: Atomic SQLite `BEGIN IMMEDIATE` transactions + lock queue prevent double-booking under concurrent checkout requests (includes an in-UI Concurrency Race demo button).
5. **Virtual Waiting Room**: Toggleable high-demand queue mode displaying live queue position and estimated wait time before admitting buyers to the seat map.
6. **Checkout & Promo Codes**: Percentage (`MUSIC15`) and flat (`WELCOME20`, `VIP50`) promo codes, mandatory **Accessibility Declaration** when accessible seats are selected, and simulated card payment.
7. **E-Tickets & Transfer**: Unique HMAC-signed scannable QR code per ticket (`qrcode` PNG download & token copy), plus email-based ticket transfer (invalidates old QR, issues new QR, and blocks transfers within **2 hours** of showtime).
8. **Gate Validation Scanner**: Web-based QR validator (manual token, quick demo picker, PNG upload via `jsQR`, and webcam scanner) that marks tickets as `USED`, flags duplicates as `Already Scanned` with timestamp & gate, and supports **Offline Manifest Caching (`localStorage`) + Sync**.
9. **Organizer Dashboard & Refunds**: Real-time revenue, category-wise sales, remaining inventory, waiting room controls, and one-click **Cancel Event & Bulk Refund**.

## Quick Start

> Requires **Node.js 18+** and **npm**.

1. Install dependencies for root, backend, and frontend:
   ```bash
   npm install
   npm run install:all
   ```

2. (Optional) Copy environment variables:
   ```bash
   cp backend/.env.example backend/.env
   ```
   *(The backend runs with sensible defaults out of the box and auto-seeds 2 venues, 3 upcoming events, and 3 promo codes on first start.)*

3. Start both API (`http://localhost:4000`) and Frontend (`http://localhost:5173`):
   ```bash
   npm run dev
   ```

4. Run backend automated tests (covers Orphan Seat Rule, Hold Expiry, Concurrent Checkout Locking, Promo & Accessibility Declaration, QR Transfer & 2h Cutoff, Gate Duplicate Detection, Waiting Room, and Bulk Refund):
   ```bash
   npm run test:backend
   ```

5. Reset/re-seed the database anytime:
   ```bash
   npm run seed
   ```

## Seeded Demo Data

- **Venues**: `Grand Horizon Arena` (Chicago), `Velvet Echo Theater` (Austin)
- **Events**:
  - `Neon Horizon World Tour` (Concert, Chicago) — pre-seeded tickets for Alex & Priya
  - `Midnight Mic Comedy Gala` (Comedy, Austin) — pre-sold `ORC-A2` & `ORC-A5` to demonstrate the Orphan Seat Rule on `ORC-A3`/`ORC-A4`
  - `Apex Pro Hoops Finals` (Sports, Chicago) — Virtual Waiting Room **enabled** with 3 fans in queue
- **Promo Codes**: `MUSIC15` (15% off, min $50), `WELCOME20` ($20 off, min $40), `VIP50` ($50 off, min $150)
