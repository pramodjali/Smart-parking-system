# EcoPark — Real-Time Role-Based Smart Parking Platform

EcoPark is a full-stack, role-based smart parking application built with **React**, **Node.js / Express**, **MongoDB (Mongoose)**, **Socket.IO**, and **Recharts**. It enforces strict **Manager** and **Driver** separation on the backend, uses real persistent database records (zero seeded or mock records), and pushes live layout and session updates over WebSockets.

## Roles & Access Rules

- **Driver (`user`):**
  - Public registration (`POST /api/auth/register`) and **Google Sign-In** (`POST /api/auth/google`, verified server-side via `google-auth-library`) create **Driver** accounts only.
  - Dedicated **Driver Dashboard** (`Find Parking`, `My Active Parking`, `My History`, `My Impact`).
  - Sees live open spaces anonymously (other drivers' registration plates are never exposed) and can check out only their own active sessions.
- **Manager (`manager`):**
  - Cannot be created via public sign-up or Google Sign-In. Must be provisioned via the administrator CLI or an approved email invite token:
    - Direct CLI: `npm --prefix backend run create-manager -- --email manager@example.com --name "Lot Manager" --password "StrongPassword123"`
    - Approved invite token: `npm --prefix backend run create-invite -- --email manager@example.com` (then activate on the **Manager invite** tab).
  - Dedicated **Manager Dashboard** (`Overview`, `Lot Designer`, `Live Parking`, `Vehicle Records`, `Analytics`, `Experiments`, `Settings`).
  - Manages only lots they own, with variable space counts, compatibility (`2W`, `4W`, or `any`), and active-session deletion protection.

## Setup & Run

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```

2. **Start persistent MongoDB:**
   ```bash
   docker compose up -d
   ```

3. **Configure `backend/.env` (copy from `backend/.env.example`):**
   - `MONGODB_URI=mongodb://127.0.0.1:27017/ecopark` (required in non-test environments)
   - `JWT_SECRET=<your-long-random-secret>` (required in production)
   - `GOOGLE_CLIENT_ID=<your-google-oauth-client-id>` (optional; if omitted, Google Sign-In shows a setup notice)

4. **Create your first Manager account (trusted server CLI):**
   ```bash
   npm --prefix backend run create-manager -- --email admin@ecopark.local --name "Site Manager" --password "ManagerPass123!"
   ```

5. **Exit camera & plate recognition (`backend/.env`, optional):**
   - `PLATE_RECOGNIZER_API_KEY` (and optional `PLATE_RECOGNIZER_API_URL`) — enables backend frame recognition via Plate Recognizer (`POST /api/camera/capture`).
   - `CAMERA_WEBHOOK_SECRET` — enables signed edge ANPR camera webhooks (`POST /api/camera/webhook` with `x-camera-secret` header).
   - If these credentials are omitted, EcoPark reports a setup error in **Camera Exit Monitor** and never simulates camera plate detections.
   - Configure per-lot camera ID, confidence threshold, and plate data retention days in **Settings**; purge expired resolved detections in **Camera Exit Monitor**.
   - Session exit sources are recorded as `driver`, `camera_auto`, or `manager_confirmed`.

6. **Run the app:**
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API + Socket.IO: `http://localhost:4000`

6. **Run tests & production build:**
   ```bash
   npm test
   npm run build
   ```

## Calculation Assumptions

- **Smart search distance:** Computed from the lot's configured entrance coordinates to each assigned space.
- **Traditional search distance:** Modeled baseline scaling with lot crowding.
- **Estimated fuel:** `Search distance (km) ÷ vehicle mileage (km/L)`.
- **Estimated CO₂:** `Estimated fuel (L) × emission factor` (`petrol: 2.31 kg/L`, `diesel: 2.68 kg/L`).

> Fuel and CO₂ figures are modeled estimates, not direct exhaust measurements. Experiment simulations are kept strictly separate from real parking session records.
