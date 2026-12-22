# CivicConnect

CivicConnect is a small, full-stack community complaint tracker and digital notice board. It was created as a Web Engineering project for the Software Engineering Department by **Haider Ali (004384)**.

## Features

- Submit and browse complaints with category/status filters, search, and sorting.
- Upvote a complaint once per browser profile. The API also prevents duplicate votes for the same browser ID.
- View society notices, including urgent announcements.
- Use the server-protected admin page to change complaint statuses and add or delete notices.
- Store all complaint and notice data in a JSON file.

## Project structure

```text
civicconnect/
├── data/
│   └── store.json
├── public/
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   └── app.js
│   ├── admin.html
│   ├── complaints.html
│   ├── index.html
│   ├── notices.html
│   └── submit.html
├── .env.example
├── .gitignore
├── package-lock.json
├── package.json
├── README.md
└── server.js
```

## Run locally

1. Install [Node.js](https://nodejs.org/) (version 18 or newer).
2. Open a terminal in the project folder and install dependencies:

   ```sh
   npm install
   ```

3. Copy `.env.example` to `.env`, then set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env`. Keep this file private; it is excluded from Git.

   PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   macOS/Linux:

   ```sh
   cp .env.example .env
   ```

   Edit `.env` and replace the example values. Use a strong password for any publicly accessible deployment.

4. Start the server:

   ```sh
   npm start
   ```

5. Open [http://localhost:3000](http://localhost:3000).

The server refuses to start unless both `ADMIN_USERNAME` and `ADMIN_PASSWORD` are set. The optional `DATA_FILE` environment variable can point to a different JSON file; if that file does not exist, the server initializes it with the included sample data. The default data location is `data/store.json`.

## Deploy to Render

1. Push the project to a Git repository and create a **Web Service** in Render connected to it.
2. Set the build command to `npm install` and the start command to `npm start`.
3. Add environment variables named `ADMIN_USERNAME` and `ADMIN_PASSWORD`. Use a strong, unique password; do not use demo credentials on a public deployment or put credentials in source control.
4. For persistent JSON storage, attach a Render persistent disk (for example, mounted at `/var/data`) and set `DATA_FILE` to `/var/data/store.json`.
5. Deploy, then open the Render service URL.

**Important:** a JSON file written to a normal Render service filesystem is not guaranteed to survive restarts, redeploys, or instance replacement. Data may be lost when the service restarts. A persistent disk preserves the file across deploys/restarts, but is generally limited to a single service instance and can require a paid plan. This JSON-file approach is intended for a small project/demo, not concurrent multi-instance production use.

## API overview

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/api/complaints` | Public | List complaints |
| `POST` | `/api/complaints` | Public | Submit a complaint |
| `POST` | `/api/complaints/:id/upvote` | Public | Upvote once per browser ID |
| `PATCH` | `/api/complaints/:id/status` | Admin | Update complaint status |
| `GET` | `/api/notices` | Public | List notices |
| `POST` | `/api/notices` | Admin | Add a notice |
| `DELETE` | `/api/notices/:id` | Admin | Delete a notice |

Admin API calls require the `x-admin-username` and `x-admin-password` request headers. The sign-in endpoint, `POST /api/admin/login`, checks both credentials without putting them in a URL. User-provided content is inserted into the page using text nodes rather than interpreted as HTML.
