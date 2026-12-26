# CivicConnect

CivicConnect is a full-stack community complaint tracker and digital notice board.

## Firebase setup

1. Create a Firebase project and enable Email/Password authentication.
2. Create a Firestore database in production mode.
3. Download the service account key and save it in the project root as `serviceAccountKey.json`.
4. Add a Web App in Firebase and copy its configuration.
5. Copy `.env.example` to `.env`, then fill in the Firebase web configuration and admin credentials.
6. Install dependencies and start the server:

   ```sh
   npm install
   npm start
   ```

Node.js 22 or newer is required. Never commit `.env` or `serviceAccountKey.json`.

The browser uses Firebase Authentication. Express verifies Firebase ID tokens and reads/writes Firestore through the Admin SDK. Direct browser access to Firestore is blocked by `firestore.rules`.

## Data structure

- `users/{uid}`: `name`, `email`, `approval`, `createdAt`
- `complaints/{id}`: `userId`, `residentName`, `title`, `category`, `location`, `description`, `latitude`, `longitude`, `status`, `approval`, `upvotes`, `votedBy`, `createdAt`
- `notices/{id}`: `title`, `body`, `date`, `urgent`, `createdAt`

Existing `store.json` data is not migrated automatically.

## Sample test data

To add the 10 fictional complaints and 2 notices from the test plan:

```sh
npm run seed-test-data
```

The documents use deterministic test IDs and are approved so they appear immediately. Remove them before using the site with real residents:

```sh
npm run remove-test-data
```

## Run

Open `http://localhost:3000`. Register a user, approve the account in the admin panel, then log in and submit complaints.

The admin credentials are configured in `.env` with `ADMIN_USERNAME` and `ADMIN_PASSWORD`.

## Testing

See [TESTING.md](TESTING.md) for Firebase account, complaint, browser, mobile, and debugging checks.

## Render deployment

The repository includes `render.yaml`. In Render:

1. Create a Blueprint from this GitHub repository.
2. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD`.
3. Set the Firebase web configuration values.
4. Add `serviceAccountKey.json` as a Render Secret File at `/etc/secrets/serviceAccountKey.json`.
5. Deploy and verify `/api/health`.
