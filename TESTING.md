# CivicConnect Testing and Debugging

## Local setup

```sh
npm install
cp .env.example .env
npm start
```

Set the Firebase web configuration, `GOOGLE_APPLICATION_CREDENTIALS`, and admin credentials in `.env`. Open `http://localhost:3000`.

Run static syntax checks:

```sh
npm test
```

## Firebase account tests

1. Register with Email/Password. A `users/{uid}` document is created with `approval: pending`.
2. Try to submit a complaint before approval. The API returns `403`.
3. In the admin panel, approve the user.
4. Log in again and submit a complaint. It appears in My Panel with `approval: pending`.
5. In the admin panel, approve the complaint. It appears in the public complaints list.
6. Test Google login with a new Google account. It creates a pending user.
7. Approve that user and log in again. My Panel opens.

## Complaint and notice tests

- Search `water` and confirm matching complaints.
- Check every category filter.
- Upvote complaint 4 and complaint 7.
- Set one complaint to `In Progress` and another to `Resolved`, then filter by status.
- Confirm the urgent notice appears on the home page.
- Confirm the monthly meeting notice is not on the home page.
- Confirm a title containing `<img src=x onerror=alert(1)>` appears as plain text.
- Confirm a user cannot upvote the same complaint twice.
- Confirm invalid coordinates return `400`.

## Browser and mobile checks

- Home, Submit, Complaints, Notices, Login, Register, Admin, and My Panel.
- Empty form fields are blocked.
- Search, category, status, and sort controls work together.
- Login/Register switches and dynamic Login/My Panel links work.
- Tab reaches every control and focus remains visible.
- Check the layout at 375px width.
- Hard reload with Ctrl+Shift+R after CSS or JS changes.

## Debugging

### Server

- Read terminal output.
- Run `node --inspect server.js` and open `chrome://inspect`.
- Check `/api/health` for a basic server response.
- Verify Firebase credentials and environment variables in `.env`.

### Browser

- Use F12 Console for JavaScript errors.
- Use Network to inspect request bodies and response status codes.
- Use Application to inspect `sessionStorage`.
- If Firebase auth is stale, sign out and reload.

| Problem | Likely cause and fix |
|---|---|
| `Set both ADMIN_USERNAME...` | `.env` is missing or incomplete |
| `Cannot find module` | Run `npm install` |
| `EADDRINUSE` | Stop the other server or set `PORT=3001` |
| Firebase config unavailable | Check all `FIREBASE_*` values |
| `Please log in.` | Firebase ID token is missing or expired |
| `Account not approved.` | Approve the user in the admin panel |
| 500 error | Check terminal and Firebase credential/configuration |
| CSS or JS change not visible | Hard reload with Ctrl+Shift+R |

## Before deployment

- [ ] `npm test` passes.
- [ ] Firebase Authentication and Firestore are configured.
- [ ] `serviceAccountKey.json` and `.env` are not committed.
- [ ] Test data is removed before real residents use the site.
- [ ] Render environment variables and secret file are configured.
