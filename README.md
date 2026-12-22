# CampusConnect: Campus Events and Opportunities Platform

> **Live demo:** https://campusconnect-capstone.onrender.com (free tier: the first load can take about 50 seconds to wake up)
> **Repository:** https://github.com/tshivangi12005-arch/campusconnect-capstone

A full-stack web application where students discover campus events, hackathons, workshops and internship drives, sign in, register in one tap and track **their own** registrations. Organisers (admins) publish events and see who registered.

## Purpose and problem statement
In most colleges, event information is scattered across posters, notice boards and WhatsApp forwards. Students miss opportunities, and organisers have no reliable way to see who is coming.

**CampusConnect** puts everything in one place:
- Students get a single feed of upcoming events and a personal list of what they signed up for.
- Organisers get a simple dashboard to publish events and view attendee lists.

## Features
**Everyone:** browse and filter upcoming events (responsive, mobile-first UI).

**Students (signed in):** sign up and log in, register for or cancel an event, and view *My Registrations*. They only ever see their own registrations.

**Admins:** create, edit and delete events, and view attendees for each event.

## Tech stack
| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3 (Grid, Flexbox, media queries), vanilla JavaScript |
| Backend | Node.js, Express 4 |
| Database | MongoDB Atlas with Mongoose (JSON-file store for zero-setup local runs) |
| Auth | bcryptjs (password hashing), JSON Web Tokens in httpOnly cookies |
| Security | helmet, express-rate-limit, input validation |
| Testing | Node's built-in test runner (19 automated checks) |
| Hosting | Render (web service, free tier) and MongoDB Atlas (free M0 cluster) |

## Architecture
```mermaid
flowchart LR
  B[Browser<br/>HTML, CSS, JS] -- "HTTPS + httpOnly cookie" --> E[Express server on Render]
  E -- serves --> F[Static frontend]
  E -- "REST API /api" --> M[Middleware:<br/>helmet, rate limit, auth, validation]
  M --> R[Routes: auth, events, me]
  R -- Mongoose --> D[(MongoDB Atlas)]
```
One Render service serves both the API and the frontend, so everything is **same-origin**. That keeps cookies simple and avoids CORS problems.

## Database design
```mermaid
erDiagram
  USER ||--o{ REGISTRATION : makes
  EVENT ||--o{ REGISTRATION : receives
  USER { string id PK
         string name
         string email UK
         string passwordHash
         string role "student or admin" }
  EVENT { string id PK
          string title
          string description
          string venue
          string date "YYYY-MM-DD"
          string category "tech, learning, fun"
          string createdBy }
  REGISTRATION { string id PK
                 string userId FK
                 string eventId FK }
```
`REGISTRATION` has a unique index on (`userId`, `eventId`), so nobody can register twice for the same event.

## Security design (what protects the app)
| Risk | Defence |
|---|---|
| Stolen passwords | Passwords are hashed with **bcrypt** (salted, cost 10). Plain text is never stored or returned. |
| Token theft via XSS | Login token is a JWT in an **httpOnly** cookie that JavaScript cannot read; UI uses `textContent`, never `innerHTML`. |
| CSRF | Cookie is `SameSite=Lax`, the API only accepts JSON, and everything is same-origin. |
| Data leaking between users | The server takes the user from the **verified token**, never from the request. Registration queries are always filtered by that user id. |
| Privilege escalation | Role is never read from signup input; the first admin comes from environment variables. Admin-only routes check the role on every request. |
| Brute-force login | Rate limit on login/signup; identical error for wrong email and wrong password; dummy hash comparison hides which emails exist. |
| Injection | Every field is validated and type-checked before use; queries are built only from validated values. |
| Header-based attacks | `helmet` sets CSP, X-Frame-Options, no-sniff and more; `x-powered-by` is removed. |
| Secrets in Git | `.env` is git-ignored; secrets live in Render's environment settings. |

## API reference
Base path: `/api`

| Method | Route | Access | Description |
|---|---|---|---|
| POST | `/auth/register` | public | Create a student account (201, 400, 409) |
| POST | `/auth/login` | public | Log in, sets cookie (200, 401) |
| POST | `/auth/logout` | public | Clear cookie |
| GET | `/auth/me` | signed in | Current user (200, 401) |
| GET | `/events` | public | List events, optional `?category=`. Adds `registrationCount` and your own `registered` flag |
| GET | `/events/:id` | public | One event (404 if missing) |
| POST | `/events` | **admin** | Create event (201, 400, 401, 403) |
| PUT | `/events/:id` | **admin** | Update event (200, 400, 404) |
| DELETE | `/events/:id` | **admin** | Delete event and its registrations (200, 404) |
| POST | `/events/:id/register` | signed in | Register yourself (201, 404, 409) |
| DELETE | `/events/:id/register` | signed in | Cancel your own registration (200, 404) |
| GET | `/events/:id/attendees` | **admin** | Who registered (200, 403) |
| GET | `/me/registrations` | signed in | **Only your own** registrations |
| GET | `/health` | public | Health check |

## Project structure
```
campusconnect-capstone/
├── backend/
│   ├── server.js              # startup, config checks, admin seeding
│   ├── src/app.js             # middleware stack
│   ├── src/auth.js            # JWT cookie, requireAuth, requireAdmin
│   ├── src/validate.js        # input validation
│   ├── src/routes/            # auth.js, events.js, me.js
│   ├── src/store/             # mongoStore.js (production), jsonStore.js (local)
│   ├── tests/api.test.js      # 19 automated checks
│   └── .env.example
├── frontend/                  # index.html, style.css, script.js
├── render.yaml                # one-click deployment blueprint
└── docs/screenshots/
```

## Run locally
Requires Node.js 18 or newer.
```bash
cd backend
npm install
cp .env.example .env        # Windows PowerShell: copy .env.example .env
```
Edit `backend/.env`:
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: your admin login.
- `JWT_SECRET`: optional locally. Generate one with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- `MONGODB_URI`: leave empty for local JSON storage, or paste your Atlas connection string.

Then:
```bash
npm start
```
Open **http://localhost:5000**. Log in with your admin account to manage events, or sign up as a student.

## Run the tests
```bash
cd backend
npm test
```
The 19 checks cover: password hashing, duplicate and weak signups, identical login errors, tampered tokens, admin-only routes, **data isolation between users**, cancelling someone else's registration, cascade delete, security headers and rate limiting.

## Deploy (free tier)
1. **Database:** create a free MongoDB Atlas M0 cluster, add a database user, and under *Network Access* allow `0.0.0.0/0` (Render's free tier has no fixed IP). Copy the connection string and add `/campusconnect` before the `?`.
2. **Server:** on Render choose *New → Blueprint* (or *Web Service*), connect this GitHub repo and set root directory `backend`, build command `npm install`, start command `npm start`.
3. **Environment variables on Render:** `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET` (long random string), `ADMIN_EMAIL`, `ADMIN_PASSWORD`.
4. Deploy, then open the `onrender.com` URL.

## Decisions I made
- **Single service for frontend and API** to keep deployment free, simple and same-origin.
- **httpOnly cookie instead of localStorage** for the token, to reduce XSS risk.
- **Role-based access** (student vs admin) with the admin account seeded from environment variables rather than open signup.
- **Dual storage layer** (MongoDB and JSON file) behind one interface, so the app runs and is tested with zero setup, and uses a real database in production.
- Passwords are limited to 72 characters because that is bcrypt's input limit.

## Limitations and future scope
- Tokens are stateless; logging out clears the cookie but does not revoke a token that was already copied.
- No email verification or password reset yet.
- Possible extensions: event capacity limits, QR-code check-in, email reminders, image uploads, and an organiser analytics dashboard.
