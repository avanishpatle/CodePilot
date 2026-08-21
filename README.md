# CodePilot

CodePilot is an AI-powered codebase intelligence tool. A developer can import a public GitHub repository, select or auto-suggest relevant source files, build a context package, ask questions, debug issues, review proposed fixes, and validate accepted in-memory changes.

## Features

- Import a public GitHub repository and view its file tree
- Filter and fetch selected source file contents
- Keyword-based relevance ranking for suggested files
- Gemini-backed Ask and Debug modes grounded only in supplied context
- Proposed fix generation with a side-by-side diff viewer
- Accept/reject fixes in the in-memory workspace only
- Validation that reports safe `package.json` scripts without executing untrusted commands

## Architecture

```
GitHub repository
  → file tree
  → relevance ranking (optional)
  → selected files
  → context builder
  → Gemini (ask / debug / fix)
  → diff viewer
  → in-memory accept
  → validate (detect scripts, do not execute)
```

The frontend never receives the Gemini API key. Repository file content is treated as untrusted input.

## Tech stack

- Frontend: React, Vite, Tailwind CSS
- Backend: Node.js, Express
- AI: Gemini REST API
- Repository access: GitHub REST API

## Setup

```powershell
cd server
npm install
copy .env.example .env
```

Edit `server/.env` and set `GEMINI_API_KEY`. Do not commit `.env`.

```powershell
cd ../client
npm install
```

## Environment variables

Defined in `server/.env.example`:

- `PORT` — backend port, default `5000`
- `GITHUB_TOKEN` — optional, raises GitHub rate limits
- `GEMINI_API_KEY` — required for Ask, Debug, and Generate Fix
- `GEMINI_MODEL` — optional model name, default `gemini-3.5-flash`

## Run

Backend:

```powershell
cd server
npm run start
```

Frontend:

```powershell
cd client
npm run dev
```

Open `http://localhost:5173`. The frontend calls `http://localhost:5000/api`.

## API endpoints

- `GET /api/health`
- `GET /api/github/repository?url=`
- `POST /api/github/context`
- `POST /api/github/relevant`
- `POST /api/chat`
- `POST /api/debug`
- `POST /api/fix`
- `POST /api/validate`

## Demo workflow

1. Import `https://github.com/avanishpatle/Shop-Co`
2. Ask “Why might authentication fail?” in **Find relevant files**
3. Review the suggested files, adjust the selection, then **Build Context**
4. Ask CodePilot about the authentication flow
5. Switch to **Debug** and enter a 401 issue
6. Click **Generate Fix**, review the diff, **Accept Fix** or **Reject Fix**
7. Click **Validate** to see static checks and scripts that would be run

## Known limitations

- Relevance ranking is keyword-based, not embeddings
- Gemini can only use files included in the built context
- Accept Fix updates in-memory context only and does not write to GitHub
- Validation detects safe `test` / `lint` / `build` scripts but does not execute them
- Unauthenticated GitHub API access is rate-limited unless `GITHUB_TOKEN` is set
- There is no MongoDB, user authentication, or persistent history
