# Screenshot Auditor

Upload a landing page screenshot and get a concise AI conversion audit.

## Local

```bash
npm install
OPENAI_API_KEY=your_key npm run dev
```

Then open `http://localhost:3000`.

## Deploy

Set `OPENAI_API_KEY` in Vercel project environment variables, then deploy.

Optional: set `OPENAI_MODEL`; defaults to `gpt-4.1-mini`.
Optional: set `AUDIT_SYSTEM_PROMPT` privately in Vercel/local env to customize audit behavior.
