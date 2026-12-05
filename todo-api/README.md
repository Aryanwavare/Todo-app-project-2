## Environment variables

For local development, the Tasks API reads the authentication backend's `backend/.env` automatically. If you want to configure PostgreSQL separately, create a `.env` file in this folder (never commit it):

| Variable | Example | Purpose |
|---|---|---|
| DATABASE_URL | postgres://postgres:YOUR_PASSWORD@localhost:5432/todo_app | PostgreSQL connection string |
| PORT | 3000 | API port |
| JWT_SECRET | (ask the team) | Secret used to verify login tokens. Must match the auth service |
| CORS_ORIGIN | http://localhost:4200 | Allowed browser origin (defaults to this) |

URL-encode special characters in the password (`@` becomes `%40`, a space becomes `%20`).

Point this URL at the same database used by the authentication backend, and apply `database/schema.sql` there. The Tasks API uses the authenticated user's ID as `tasks.user_id`; a separate database will not contain the corresponding user and task creation will fail.

## Run

```
npm install
npm run dev
```

You can also start the Tasks API from the repository root with `npm run tasks`.