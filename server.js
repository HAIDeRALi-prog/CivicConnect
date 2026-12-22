const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
require("dotenv").config();
const express = require("express");

if (!process.env.ADMIN_USERNAME || !process.env.ADMIN_PASSWORD) {
  throw new Error("Set both ADMIN_USERNAME and ADMIN_PASSWORD before starting CivicConnect.");
}

const app = express();
const port = Number(process.env.PORT) || 3000;
const dataFile = path.resolve(
  process.env.DATA_FILE || path.join(__dirname, "data", "store.json")
);
const categories = ["Water", "Electricity", "Sanitation", "Roads", "Security", "Other"];
const statuses = ["Pending", "In Progress", "Resolved"];
const adminUsername = Buffer.from(process.env.ADMIN_USERNAME);
const adminPassword = Buffer.from(process.env.ADMIN_PASSWORD);
let writeQueue = Promise.resolve();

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

async function readStore() {
  const contents = await fs.readFile(dataFile, "utf8");
  const store = JSON.parse(contents);
  if (!Array.isArray(store.complaints) || !Array.isArray(store.notices)) {
    throw new Error("The data file must contain complaints and notices arrays.");
  }
  return store;
}

function updateStore(change) {
  const operation = writeQueue.then(async () => {
    const store = await readStore();
    const result = change(store);
    await fs.writeFile(dataFile, `${JSON.stringify(store, null, 2)}\n`, "utf8");
    return result;
  });
  writeQueue = operation.catch(() => {});
  return operation;
}

function publicComplaint(complaint) {
  const { votedBy, ...visibleComplaint } = complaint;
  return visibleComplaint;
}

app.post("/api/admin/login", (req, res) => {
  const body = req.body || {};
  if (!matchesCredential(body.username, adminUsername)
    || !matchesCredential(body.password, adminPassword)) {
    return sendError(res, 401, "Incorrect admin username or password.");
  }
  return res.json({ ok: true });
});

app.get("/api/complaints", asyncRoute(async (req, res) => {
  const store = await readStore();
  res.json(store.complaints.map(publicComplaint));
}));

app.post("/api/complaints", asyncRoute(async (req, res) => {
  let complaint;
  const body = req.body || {};
  try {
    complaint = {
      id: crypto.randomUUID(),
      title: cleanText(body.title, "Title", 100),
      category: body.category,
      location: cleanText(body.location, "Location", 100),
      description: cleanText(body.description, "Description", 1000),
      residentName: cleanText(body.residentName, "Resident name", 80),
      status: "Pending",
      upvotes: 0,
      votedBy: [],
      createdAt: new Date().toISOString()
    };
    if (!categories.includes(complaint.category)) {
      return sendError(res, 400, "Choose a valid complaint category.");
    }
  } catch (error) {
    return sendError(res, 400, error.message);
  }

  await updateStore((store) => store.complaints.unshift(complaint));
  res.status(201).json(publicComplaint(complaint));
}));

app.post("/api/complaints/:id/upvote", asyncRoute(async (req, res) => {
  const voterId = req.get("x-voter-id");
  if (!voterId || !/^[0-9a-f-]{36}$/i.test(voterId)) {
    return sendError(res, 400, "A valid browser voter ID is required.");
  }

  const result = await updateStore((store) => {
    const complaint = store.complaints.find((item) => item.id === req.params.id);
    if (!complaint) return { error: "Complaint not found.", status: 404 };
    if (!Array.isArray(complaint.votedBy)) complaint.votedBy = [];
    if (complaint.votedBy.includes(voterId)) {
      return { error: "You have already upvoted this complaint.", status: 409 };
    }
    complaint.votedBy.push(voterId);
    complaint.upvotes += 1;
    return { complaint };
  });

  if (result.error) return sendError(res, result.status, result.error);
  res.json(publicComplaint(result.complaint));
}));

app.patch("/api/complaints/:id/status", checkAdmin, asyncRoute(async (req, res) => {
  const body = req.body || {};
  if (!statuses.includes(body.status)) {
    return sendError(res, 400, "Choose a valid complaint status.");
  }
  const complaint = await updateStore((store) => {
    const item = store.complaints.find((entry) => entry.id === req.params.id);
    if (item) item.status = body.status;
    return item;
  });
  if (!complaint) return sendError(res, 404, "Complaint not found.");
  res.json(publicComplaint(complaint));
}));

app.get("/api/notices", asyncRoute(async (req, res) => {
  const store = await readStore();
  res.json(store.notices);
}));

app.post("/api/notices", checkAdmin, asyncRoute(async (req, res) => {
  let notice;
  const body = req.body || {};
  try {
    notice = {
      id: crypto.randomUUID(),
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

  await updateStore((store) => store.notices.unshift(notice));
  res.status(201).json(notice);
}));

app.delete("/api/notices/:id", checkAdmin, asyncRoute(async (req, res) => {
  const deleted = await updateStore((store) => {
    const index = store.notices.findIndex((notice) => notice.id === req.params.id);
    if (index === -1) return false;
    store.notices.splice(index, 1);
    return true;
  });
  if (!deleted) return sendError(res, 404, "Notice not found.");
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

async function start() {
  await fs.mkdir(path.dirname(dataFile), { recursive: true });
  try {
    await fs.access(dataFile);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const seedFile = path.join(__dirname, "data", "store.json");
    const seed = await fs.readFile(seedFile, "utf8");
    await fs.writeFile(dataFile, seed, "utf8");
  }

  app.listen(port, () => {
    console.log(`CivicConnect is running at http://localhost:${port}`);
    console.log(`JSON data file: ${dataFile}`);
  });
}

start().catch((error) => {
  console.error("Could not start CivicConnect:", error);
  process.exitCode = 1;
});
