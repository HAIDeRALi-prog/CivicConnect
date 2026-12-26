const crypto = require("node:crypto");
const path = require("node:path");
require("dotenv").config();
const express = require("express");
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");

if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
  throw new Error("Set both ADMIN_USERNAME and ADMIN_PASSWORD before starting CivicConnect.");
}

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

const app = express();
const port = Number(process.env.PORT) || 3000;
const categories = ["Water", "Electricity", "Sanitation", "Roads", "Security", "Other"];
const statuses = ["Pending", "In Progress", "Resolved"];
const approvals = ["approved", "rejected"];
const adminUsername = Buffer.from(process.env.ADMIN_USERNAME);
const adminPassword = Buffer.from(process.env.ADMIN_PASSWORD);

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function cleanText(value, field, maxLength) {
  if (typeof value !== "string") {
    throw new Error(`${field} is required.`);
  }

  const text = value.trim();
  if (!text || text.length > maxLength) {
    throw new Error(`${field} must be between 1 and ${maxLength} characters.`);
  }
  return text;
}

function matchesCredential(supplied, expected) {
  if (typeof supplied !== "string" || !supplied) return false;
  const suppliedBuffer = Buffer.from(supplied);
  return suppliedBuffer.length === expected.length
    && crypto.timingSafeEqual(suppliedBuffer, expected);
}

function checkAdmin(req, res, next) {
  const suppliedUsername = req.get("x-admin-username");
  if (!suppliedUsername) return sendError(res, 401, "Admin username is required.");
  if (!matchesCredential(suppliedUsername, adminUsername)) {
    return sendError(res, 401, "Incorrect admin username or password.");
  }
  const supplied = req.get("x-admin-password");
  if (!supplied) return sendError(res, 401, "Admin password is required.");
  if (!matchesCredential(supplied, adminPassword)) {
    return sendError(res, 401, "Incorrect admin username or password.");
  }
  return next();
}

async function verifyToken(req, res, next) {
  const token = (req.get("authorization") || "").replace("Bearer ", "");
  try {
    req.auth = await getAuth().verifyIdToken(token);
  } catch {
    return sendError(res, 401, "Please log in.");
  }
  next();
}

const checkUser = [verifyToken, asyncRoute(async (req, res, next) => {
  const snap = await db.collection("users").doc(req.auth.uid).get();
  if (snap.data()?.approval !== "approved") {
    return sendError(res, 403, "Account not approved.");
  }
  req.user = { id: snap.id, ...snap.data() };
  next();
})];

function publicComplaint(complaint) {
  const {
    votedBy,
    userId,
    latitude,
    longitude,
    ...visibleComplaint
  } = complaint;
  return visibleComplaint;
}

function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = (degrees) => (degrees * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2))
      * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function validCoordinates(latitude, longitude) {
  return Number.isFinite(latitude)
    && Number.isFinite(longitude)
    && Math.abs(latitude) <= 90
    && Math.abs(longitude) <= 180;
}

function firebaseConfigFromEnvironment() {
  const config = {
    apiKey: process.env.FIREBASE_API_KEY,
    authDomain: process.env.FIREBASE_AUTH_DOMAIN,
    projectId: process.env.FIREBASE_PROJECT_ID,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.FIREBASE_APP_ID
  };
  if (Object.values(config).some((value) => !value)) {
    throw new Error("Firebase web configuration is incomplete.");
  }
  return config;
}

app.get("/api/firebase-config", (req, res) => {
  try {
    res.json(firebaseConfigFromEnvironment());
  } catch (error) {
    sendError(res, 500, error.message);
  }
});

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

app.post("/api/admin/login", (req, res) => {
  const body = req.body || {};
  if (!matchesCredential(body.username, adminUsername)
    || !matchesCredential(body.password, adminPassword)) {
    return sendError(res, 401, "Incorrect admin username or password.");
  }
  return res.json({ ok: true });
});

app.post("/api/auth/profile", verifyToken, asyncRoute(async (req, res) => {
  const ref = db.collection("users").doc(req.auth.uid);
  const snap = await ref.get();
  if (snap.exists) {
    return res.json({ approval: snap.data().approval });
  }

  let name;
  try {
    name = cleanText(req.body?.name, "Name", 80);
  } catch (error) {
    return sendError(res, 400, error.message);
  }

  await ref.set({
    name,
    email: req.auth.email,
    approval: "pending",
    createdAt: new Date().toISOString()
  });
  res.status(201).json({ approval: "pending" });
}));

app.get("/api/me/complaints", checkUser, asyncRoute(async (req, res) => {
  const snap = await db.collection("complaints").get();
  const complaints = snap.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }))
    .filter((complaint) => complaint.userId === req.user.id)
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json(complaints.map(publicComplaint));
}));

app.get("/api/complaints", asyncRoute(async (req, res) => {
  const snap = await db.collection("complaints").orderBy("createdAt", "desc").get();
  const complaints = snap.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }))
    .filter((complaint) => (complaint.approval || "approved") === "approved");
  res.json(complaints.map(publicComplaint));
}));

app.post("/api/complaints", checkUser, asyncRoute(async (req, res) => {
  let complaint;
  const body = req.body || {};
  try {
    const hasLatitude = body.latitude !== undefined && body.latitude !== "";
    const hasLongitude = body.longitude !== undefined && body.longitude !== "";
    const latitude = hasLatitude ? Number(body.latitude) : undefined;
    const longitude = hasLongitude ? Number(body.longitude) : undefined;
    if (hasLatitude !== hasLongitude
      || (hasLatitude && !validCoordinates(latitude, longitude))) {
      throw new Error("Valid latitude and longitude are required.");
    }

    complaint = {
      userId: req.user.id,
      title: cleanText(body.title, "Title", 100),
      category: body.category,
      location: cleanText(body.location, "Location", 100),
      description: cleanText(body.description, "Description", 1000),
      residentName: req.user.name,
      status: "Pending",
      approval: "pending",
      upvotes: 0,
      votedBy: [],
      createdAt: new Date().toISOString()
    };
    if (hasLatitude) {
      complaint.latitude = latitude;
      complaint.longitude = longitude;
    }
    if (!categories.includes(complaint.category)) {
      return sendError(res, 400, "Choose a valid complaint category.");
    }
  } catch (error) {
    return sendError(res, 400, error.message);
  }

  const ref = await db.collection("complaints").add(complaint);
  res.status(201).json(publicComplaint({ id: ref.id, ...complaint }));
}));

app.post("/api/complaints/:id/upvote", checkUser, asyncRoute(async (req, res) => {
  const result = await db.runTransaction(async (transaction) => {
    const ref = db.collection("complaints").doc(req.params.id);
    const snap = await transaction.get(ref);
    if (!snap.exists || (snap.data().approval || "approved") !== "approved") return 404;
    const data = snap.data();
    const votedBy = data.votedBy || [];
    if (votedBy.includes(req.user.id)) return 409;
    transaction.update(ref, {
      votedBy: [...votedBy, req.user.id],
      upvotes: (data.upvotes || 0) + 1
    });
    return 200;
  });

  if (result === 404) return sendError(res, 404, "Complaint not found.");
  if (result === 409) {
    return sendError(res, 409, "You have already upvoted this complaint.");
  }
  const snap = await db.collection("complaints").doc(req.params.id).get();
  res.json(publicComplaint({ id: snap.id, ...snap.data() }));
}));

app.get("/api/nearby", checkUser, asyncRoute(async (req, res) => {
  const lat = Number.parseFloat(req.query.lat);
  const lng = Number.parseFloat(req.query.lng);
  if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    return sendError(res, 400, "Valid location is required.");
  }
  const snap = await db.collection("complaints").get();
  const nearby = snap.docs
    .map((doc) => ({ id: doc.id, ...doc.data() }))
    .filter((complaint) =>
      (complaint.approval || "approved") === "approved"
      && complaint.status !== "Resolved"
      && Number.isFinite(complaint.latitude)
      && Number.isFinite(complaint.longitude)
      && distanceKm(lat, lng, complaint.latitude, complaint.longitude) <= 1);
  res.json(nearby.map(publicComplaint));
}));

app.patch("/api/complaints/:id/status", checkAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  if (!statuses.includes(body.status)) {
    return sendError(res, 400, "Choose a valid complaint status.");
  }
  const ref = db.collection("complaints").doc(req.params.id);
  const snap = await ref.get();
  if (!snap.exists) return sendError(res, 404, "Complaint not found.");
  await ref.update({ status: body.status });
  res.json(publicComplaint({ id: snap.id, ...snap.data(), status: body.status }));
}));

app.get("/api/admin/users", checkAdmin, asyncRoute(async (req, res) => {
  const snap = await db.collection("users").get();
  res.json(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
}));

app.patch("/api/admin/users/:id/approval", checkAdmin, asyncRoute(async (req, res) => {
  const approval = (req.body || {}).approval;
  if (!approvals.includes(approval)) {
    return sendError(res, 400, "Choose approved or rejected.");
  }
  const ref = db.collection("users").doc(req.params.id);
  const snap = await ref.get();
  if (!snap.exists) return sendError(res, 404, "User not found.");
  await ref.update({ approval });
  res.json({ id: snap.id, ...snap.data(), approval });
}));

app.get("/api/admin/complaints", checkAdmin, asyncRoute(async (req, res) => {
  const snap = await db.collection("complaints").orderBy("createdAt", "desc").get();
  res.json(snap.docs.map((doc) => publicComplaint({ id: doc.id, ...doc.data() })));
}));

app.patch("/api/admin/complaints/:id/approval", checkAdmin, asyncRoute(async (req, res) => {
  const approval = (req.body || {}).approval;
  if (!approvals.includes(approval)) {
    return sendError(res, 400, "Choose approved or rejected.");
  }
  const ref = db.collection("complaints").doc(req.params.id);
  const snap = await ref.get();
  if (!snap.exists) return sendError(res, 404, "Complaint not found.");
  await ref.update({ approval });
  res.json(publicComplaint({ id: snap.id, ...snap.data(), approval }));
}));

app.get("/api/notices", asyncRoute(async (req, res) => {
  const snap = await db.collection("notices").orderBy("createdAt", "desc").get();
  res.json(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })));
}));

app.post("/api/notices", checkAdmin, asyncRoute(async (req, res) => {
  let notice;
  const body = req.body || {};
  try {
    notice = {
      title: cleanText(body.title, "Title", 100),
      body: cleanText(body.body, "Notice text", 1000),
      date: cleanText(body.date, "Date", 10),
      urgent: body.urgent === true,
      createdAt: new Date().toISOString()
    };
    const parsedDate = new Date(`${notice.date}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(notice.date)
      || Number.isNaN(parsedDate.getTime())
      || parsedDate.toISOString().slice(0, 10) !== notice.date) {
      return sendError(res, 400, "Enter a valid notice date.");
    }
  } catch (error) {
    return sendError(res, 400, error.message);
  }

  const ref = await db.collection("notices").add(notice);
  res.status(201).json({ id: ref.id, ...notice });
}));

app.delete("/api/notices/:id", checkAdmin, asyncRoute(async (req, res) => {
  const ref = db.collection("notices").doc(req.params.id);
  const snap = await ref.get();
  if (!snap.exists) return sendError(res, 404, "Notice not found.");
  await ref.delete();
  res.status(204).end();
}));

app.use((error, req, res, next) => {
  console.error(error);
  if (res.headersSent) return next(error);
  if (error instanceof SyntaxError && Object.prototype.hasOwnProperty.call(error, "body")) {
    return sendError(res, 400, "Request body must be valid JSON.");
  }
  return sendError(res, 500, "Something went wrong. Please try again.");
});

app.listen(port, () => {
  console.log(`CivicConnect is running at http://localhost:${port}`);
});
