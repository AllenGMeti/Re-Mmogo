# Re-Mmogo Frontend

React + Vite single-page app for Re-Mmogo. See the [root README](../README.md) for the project overview, rules and API.

```bash
npm install
npm run dev      # http://localhost:5173 (proxies /api and /uploads to http://localhost:5000)
npm run build    # production build in dist/
```

Set `VITE_API_BASE_URL` (see `.env.example`) when the API is on another origin, e.g. in Vercel project settings.

Structure: `pages/` (routes), `components/` (layout, routing, shared UI), `context/` (auth + current group), `hooks/` (`useForm`), `services/` (API calls), `utils/` (validators, formatting).
