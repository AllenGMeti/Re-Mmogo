# Re-Mmogo

A full-stack web app for managing **motshelo** (savings) groups - INFS 202 group project.

Groups register, enroll members, record monthly contributions and loans, track each member's balances, and produce year-end reports. Money only moves when the group's two signatories approve it.

**Live URLs**
- Frontend: https://re-mmogo-oj9q.vercel.app
- API: https://re-mmogo-api.onrender.com
- Backend API: _add your Render URL here_ (health check: `/health`)

## Group rules built into the app

| Rule | How it is enforced |
|---|---|
| Only members can borrow | Loan requests require an active membership of that group |
| Loans charged 20% per month on the balance | Each repayment covers that month's interest first (20% of the balance), the rest reduces the principal |
| Each member contributes P1000 a month | Group default; one contribution per member per month |
| Each member should raise P5000 interest a year | Year-end report flags who reached the group's interest target |
| Two signatories | A group can have at most two; loans cannot be requested until it has both |
| Loans need both signatories | Two *different* signatories must approve before a loan can be disbursed |
| Members declare payments, signatories confirm | Contributions and loan repayments start as `pending` and count only once a signatory (not the payer) approves |
| Proof of payment | Optional JPEG/PNG/PDF upload (max 5MB, stored in the database, visible only to group members) on contributions and repayments |
| Year-end report | Payout per member = contributions + equal share of all interest, minus any loan still owed; also most/least interest |

## Tech stack

- **Frontend:** React 18 (function components + hooks), React Router 6, Vite, plain CSS (Grid/Flexbox)
- **Backend:** Node.js, Express 4, JWT authentication, bcrypt password hashing, express-validator, helmet, CORS, rate limiting, multer
- **Database:** Microsoft SQL Server (`mssql`/tedious) with foreign keys, filtered unique indexes, and transactions for approvals - schema in `Backend/database/init.sql` (created automatically on startup)
- **Deployment:** Vercel (frontend), Render (backend), a hosted SQL Server such as Azure SQL Database

## Run locally

Requires Node 22+ (the SQL Server driver needs it) and a SQL Server. The quickest way is Docker:

```bash
docker run -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='YourStrong!Passw0rd' -p 1433:1433 -d mcr.microsoft.com/mssql/server:2022-latest
# create the empty database (any SQL Server client works, e.g. Azure Data Studio, SSMS, or sqlcmd):
#   CREATE DATABASE re_mmogo;
```

```bash
# 1. Backend
cd Backend
cp .env.example .env        # set JWT_SECRET and the DB_* settings
npm install
npm run dev                 # http://localhost:5000  (health: /health)

# 2. Frontend (new terminal)
cd Frontend
npm install
npm run dev                 # http://localhost:5173 (proxies /api to :5000)
```

The tables are created automatically on first start. In development a system admin (`admin@remmogo.com` / `Admin@123`) is created automatically; it is not needed to use the app.

### Using the app
1. **Register** an account, then **Groups -> Register Group**. You become the first signatory; add the second signatory's name and email there (or later on the Members page).
2. **Members -> Enroll Member**. New people get a temporary password shown once - share it with them; they change it under **Profile**.
3. Members record contributions; signatories approve them.
4. Members request loans; both signatories approve; a signatory disburses (needs enough group funds).
5. Members pay loans back (with proof); a signatory approves each payment.
6. **Reports** shows the year-end view.

## Environment variables

Backend (`Backend/.env`): `PORT`, `JWT_SECRET` (required in production), `JWT_EXPIRE`, `CORS_ORIGIN` (comma-separated frontend URLs), `DB_SERVER` / `DB_PORT` / `DB_NAME` / `DB_USER` / `DB_PASSWORD` / `DB_ENCRYPT` / `DB_TRUST_SERVER_CERTIFICATE` (or a single `DB_CONNECTION_STRING`), optional `ADMIN_EMAIL` / `ADMIN_PASSWORD`.
Frontend (`Frontend/.env`): `VITE_API_BASE_URL` (e.g. `https://your-api.onrender.com/api`).

## Deployment

Three pieces: **Azure SQL Database** (data), **Render** (API), **Vercel** (website).

1. **Database - Azure SQL Database (free offer).** Create a database named `re_mmogo` with SQL authentication, then add a server firewall rule so Render can connect (Networking -> Firewall rules). Note the server name (`xxxx.database.windows.net`), admin login and password. The free tier pauses after 15 minutes idle; the API retries while it wakes, so the first request after a pause can take about a minute.
2. **API - Render.** New -> Blueprint -> pick this repo (it reads `render.yaml`). Fill in `DB_SERVER`, `DB_USER`, `DB_PASSWORD`. Set `CORS_ORIGIN` to your Vercel URL. Check `https://<your-service>.onrender.com/health` shows `"database":"ready"`. Free Render services sleep after 15 minutes idle (about a minute to wake).
3. **Website - Vercel.** Import the repo, set **Root Directory** to `Frontend`, and add the environment variable `VITE_API_BASE_URL` = `https://<your-service>.onrender.com/api`, then deploy. `vercel.json` makes page refreshes work with React Router.

Proof-of-payment files are stored inside the database, so they survive redeploys and sleeping (Render's free plan has no persistent disk).

## API overview

All routes except register/login need `Authorization: Bearer <token>`. Errors are `{ "error": "message" }`.

| Method & path | Purpose |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login` | Create account / sign in |
| `GET /api/auth/me`, `PUT /api/auth/password` | Current user / change password |
| `POST /api/groups`, `GET /api/groups` | Register group / my groups |
| `GET/PUT/DELETE /api/groups/:id`, `GET /api/groups/:id/summary` | Group details, update, delete, dashboard figures |
| `GET/POST /api/groups/:id/members`, `PUT/DELETE .../members/:userId` | List, enroll, update, remove members |
| `GET/POST /api/groups/:id/contributions` | List / submit (multipart, `proof` file); `GET .../contributions/:cid/proof` downloads the proof |
| `GET .../contributions/pending`, `/summary`, `/balances` | Approval queue, totals, per-member balances |
| `PUT .../contributions/:cid/approve` and `/reject` | Signatory decision |
| `GET/POST /api/groups/:id/loans` | List / request loan |
| `PUT .../loans/:lid/approve`, `/reject`, `/disburse` | Signatory actions |
| `GET/POST .../loans/:lid/payments` | Repayment history / submit repayment (multipart) |
| `GET .../loans/payments/pending`, `PUT .../loans/payments/:pid/approve` or `/reject` | Repayment approval |
| `GET /api/groups/:id/reports/year-end`, `member-ranking`, `interest-report`, `contribution-report`, `loan-report` | Reports (`?year=`) |

## Tests

With the backend running: `cd Backend && npm run test:e2e` (set `BASE_URL` for a deployed API). It registers users, creates a group and walks the contribution, loan and report flows, checking the signatory rules.

## Project structure

```
Backend/   controllers/ routes/ middleware/ models/ database/ config/ utils/ server.js
Frontend/  src/{pages,components,context,hooks,services,utils}
render.yaml  (Render deploy config)
```

## Credits

Built with React, Vite, Express, mssql, bcryptjs, jsonwebtoken, multer, helmet and express-validator (all open-source, MIT licensed).
