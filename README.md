# AquaPilot — Decision Intelligence for Urban Water Networks

**Tagline:** *Simulate. Compare. Decide.*

AquaPilot is a hydraulic digital twin and operator decision-support system for municipal water distribution networks. It helps water-network operators understand network conditions, detect suspected pipeline failures, simulate valve-isolation strategies, protect critical facilities (hospitals, fire stations, and emergency services), compare response options, coordinate field repairs, and verify recovery.

> **Safety & Design Principle:** AquaPilot is strictly an **advisory decision-support tool**. It never autonomously operates physical valves or claims live physical sensor connectivity without verified telemetry feeds. All interventions require authorized human operators.

---

## Current Status: Milestone 1 (Application Foundation)

Milestone 1 establishes a clean, modular full-stack foundation:

- **Frontend:** React + TypeScript + Vite + Tailwind CSS + React Router + Lucide icons
- **Backend:** Python + FastAPI + Pydantic Settings + Pytest
- **Implemented Now:**
  - Collapsible desktop sidebar, sticky top bar, and responsive mobile navigation
  - Dark navy, blue, and cyan engineering theme
  - 14-module navigation and honest placeholder pages
  - Live `GET /api/health` endpoint and real frontend connection-status indicator
- **Not Implemented Yet (Upcoming Milestones):**
  - Network creation/import, schematic & geographic map rendering
  - WNTR / EPANET hydraulic simulation
  - Burst detection, valve-isolation optimization, Decision Arena, and SQLite persistence

---

## Project Structure

```text
aquapilot/
├── README.md
├── .gitignore
├── backend/
│   ├── pyproject.toml               # Python project metadata and pytest config
│   ├── requirements.txt             # Backend runtime and test dependencies
│   ├── app/
│   │   ├── main.py                  # FastAPI application factory and CORS setup
│   │   ├── core/
│   │   │   └── config.py            # Environment-driven configuration
│   │   ├── api/
│   │   │   └── routes/
│   │   │       └── health.py        # GET /api/health endpoint
│   │   ├── schemas/
│   │   │   └── health.py            # Typed response model for health checks
│   │   ├── hydraulics/              # Reserved for WNTR / EPANET engine
│   │   ├── detection/               # Reserved for burst detection algorithms
│   │   ├── optimization/            # Reserved for valve isolation & constraints
│   │   └── storage/                 # Reserved for SQLite persistence
│   └── tests/
│       └── test_health.py           # Automated FastAPI health-check tests
└── frontend/
    ├── index.html                   # App HTML + Inter & JetBrains Mono fonts
    ├── package.json                 # Frontend dependencies and npm scripts
    ├── tailwind.config.js           # AquaPilot dark navy/cyan color palette
    ├── tsconfig.json                # Strict TypeScript config with @/ alias
    ├── vite.config.ts               # Vite dev proxy (/api -> 127.0.0.1:8000) + Vitest config
    └── src/
        ├── App.tsx                  # React Router routes for all 14 modules
        ├── index.css                # CSS variables, typography, and grid utilities
        ├── config/
        │   ├── env.ts               # Optional VITE_API_BASE_URL override
        │   └── navigation.ts        # 4 nav groups & 14 module definitions
        ├── hooks/
        │   └── useBackendHealth.ts  # Live /api/health polling & retry hook
        ├── services/
        │   └── apiClient.ts         # Typed fetch wrapper for backend API calls
        ├── types/
        │   └── health.ts            # TypeScript types matching backend schemas
        ├── components/
        │   ├── aqua/                # Reusable engineering UI primitives (Panel, PageHeader, StatusPill)
        │   └── layout/              # AppShell, Sidebar, TopBar, MobileNav
        └── pages/
            ├── OverviewPage.tsx     # Milestone 1 Overview + live health diagnostics
            └── ModulePlaceholderPage.tsx
```

---

## Prerequisites

1. **Node.js 20+** and **npm** (verified working on Node `v24.15.0` / npm `11.12.1`).
2. **Python 3.11+**:
   - **Recommended for future milestones (WNTR / EPANET):** **64-bit Python 3.12** from [python.org](https://www.python.org/downloads/). Many scientific Python packages (`wntr`, `numpy`, `scipy`) provide prebuilt Windows wheels for 64-bit Python 3.11–3.12, whereas 32-bit Python or very new Python 3.14 may lack prebuilt wheels.
   - You can keep your existing Python installed side-by-side and target Python 3.12 later using `py -3.12 -m venv .venv`.

---

## Quick Start (Local Development)

You will run **two terminals** side by side: one for the Python backend and one for the React frontend.

### 1. Backend Setup & Run (Terminal 1)

From the `aquapilot/backend` folder:

```powershell
cd backend

# Create a virtual environment (if .venv does not exist yet; use `py -3.12 -m venv .venv` if Python 3.12 64-bit is installed)
py -m venv .venv

# Install Python dependencies inside the virtual environment
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Start the FastAPI server on port 8000
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

Once running, you can inspect:
- Health endpoint: `http://127.0.0.1:8000/api/health`
- Interactive API docs (Swagger UI): `http://127.0.0.1:8000/docs`

### 2. Frontend Setup & Run (Terminal 2)

From the `aquapilot/frontend` folder:

```powershell
cd frontend

# Install Node.js packages
npm install

# Start the Vite development server on port 5173
npm run dev
```

Open **`http://127.0.0.1:5173`** in your browser.
- The top bar and Overview page should show **API Connected · v0.1.0**.
- If you stop the backend server, the indicator will accurately switch to **API Disconnected** (never faked).

---

## Running Automated Tests

### Backend Tests (`pytest`)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest
```

### Frontend Type-Check, Tests, and Production Build
```powershell
cd frontend
npm run typecheck
npm test
npm run build
```

---

## How Frontend & Backend Connect

1. During local development, `frontend/vite.config.ts` proxies any request starting with `/api` to `http://127.0.0.1:8000`.
2. FastAPI also enables CORS for `http://localhost:5173` and `http://127.0.0.1:5173` (configurable via `AQUAPILOT_CORS_ORIGINS`), so direct cross-origin requests work too.
3. To point the frontend at a custom backend URL, set `VITE_API_BASE_URL` in `frontend/.env.local` (for example, `VITE_API_BASE_URL=http://127.0.0.1:8000`).

---

## Troubleshooting

- **`python` opens Microsoft Store or fails:** On Windows, use the `py` launcher (`py --version`) or invoke the virtual environment interpreter directly (`.\.venv\Scripts\python.exe`).
- **Frontend shows "API Disconnected":**
  - Confirm Terminal 1 is running `uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`.
  - Visit `http://127.0.0.1:8000/api/health` in your browser to verify the backend responds with JSON.
- **Port `8000` or `5173` already in use:** Stop the conflicting process or start uvicorn/vite on another port (updating `vite.config.ts` proxy target if you change the backend port).
- **Future `wntr` / `numpy` install errors on 32-bit Python or Python 3.14:** Install **64-bit Python 3.12**, delete `backend/.venv`, and recreate it with `py -3.12 -m venv .venv`.
