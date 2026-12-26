const API = "/api";
const ADMIN_USERNAME_KEY = "civicconnect-admin-username";
const ADMIN_PASSWORD_KEY = "civicconnect-admin-password";
const USER_TOKEN_KEY = "civicconnect-token";

function updateNav() {
  const isAdmin = Boolean(sessionStorage.getItem(ADMIN_USERNAME_KEY));
  const isUser = Boolean(sessionStorage.getItem(USER_TOKEN_KEY));
  const login = document.getElementById("nav-login");
  const panel = document.getElementById("nav-panel");
  if (!login || !panel) return;
  login.hidden = isAdmin || isUser;
  panel.hidden = !(isAdmin || isUser);
  panel.href = isAdmin ? "/admin.html" : "/dashboard.html";
}

function getUserToken() {
  return sessionStorage.getItem(USER_TOKEN_KEY) || "";
}

async function waitForAuth() {
  if (window.authReady) {
    await window.authReady;
    return;
  }
  await new Promise((resolve) => {
    const check = () => {
      if (window.authReady) resolve();
      else setTimeout(check, 10);
    };
    check();
  });
  await window.authReady;
}

async function apiRequest(path, options = {}) {
  await waitForAuth();
  const headers = { ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
  const token = getUserToken();
  if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${API}${path}`, { ...options, headers });
  if (response.status === 204) return null;

  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function statusClass(status) {
  if (status === "Resolved") return "badge badge-resolved";
  if (status === "In Progress") return "badge badge-progress";
  return "badge badge-pending";
}

function showMessage(node, text, kind = "") {
  node.textContent = text;
  node.className = `form-message${kind ? ` is-${kind}` : ""}`;
}

function emptyMessage(text) {
  return element("p", "empty-state", text);
}

function makeComplaintCard(complaint, options = {}) {
  const card = element("article", "card");
  const topline = element("div", "card-topline");
  topline.append(
    element("span", "badge badge-category", complaint.category),
    element("span", statusClass(complaint.status), complaint.status)
  );
  card.append(topline, element("h2", "", complaint.title));
  card.append(element("p", "card-meta", `${complaint.location} · ${dateLabel(complaint.createdAt)}`));
  card.append(element("p", "", complaint.description));
  card.append(element("p", "card-meta", `Submitted by ${complaint.residentName}`));

  const footer = element("div", "card-footer");
  footer.append(element("span", "vote-count", `${complaint.upvotes} ${complaint.upvotes === 1 ? "upvote" : "upvotes"}`));
  if (options.allowVote) {
    const button = element("button", "button button-secondary button-small",
      getUserToken() ? "Upvote" : "Log in to upvote");
    button.type = "button";
    button.disabled = !getUserToken();
    button.setAttribute("aria-label", `Upvote: ${complaint.title}`);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const updated = await apiRequest(`/complaints/${encodeURIComponent(complaint.id)}/upvote`, {
          method: "POST"
        });
        complaint.upvotes = updated.upvotes;
        footer.querySelector(".vote-count").textContent =
          `${updated.upvotes} ${updated.upvotes === 1 ? "upvote" : "upvotes"}`;
        button.textContent = "Upvoted";
        button.setAttribute("aria-label", `Already upvoted: ${complaint.title}`);
      } catch (error) {
        button.disabled = false;
        showMessage(document.getElementById("complaints-error"), error.message, "error");
      }
    });
    footer.append(button);
  } else {
    footer.append(element("span", "card-meta", "Community priority"));
  }
  card.append(footer);
  return card;
}

function makeNoticeCard(notice, options = {}) {
  const card = element("article", "card");
  const topline = element("div", "card-topline");
  topline.append(
    element("span", notice.urgent ? "badge badge-urgent" : "badge badge-category",
      notice.urgent ? "Urgent" : "Notice"),
    element("span", "card-meta", dateLabel(notice.date))
  );
  card.append(topline, element("h2", "", notice.title), element("p", "", notice.body));
  if (options.onDelete) {
    const button = element("button", "button button-secondary button-small", "Delete notice");
    button.type = "button";
    button.addEventListener("click", () => options.onDelete(notice, button));
    card.append(button);
  }
  return card;
}

async function loadHome() {
  const noticesTarget = document.getElementById("home-urgent-notices");
  const complaintsTarget = document.getElementById("home-top-complaints");
  try {
    const [notices, complaints] = await Promise.all([
      apiRequest("/notices"),
      apiRequest("/complaints")
    ]);
    const urgentNotices = notices
      .filter((notice) => notice.urgent)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 3);
    const topComplaints = complaints.sort((a, b) => b.upvotes - a.upvotes).slice(0, 3);
    if (urgentNotices.length) {
      urgentNotices.forEach((notice) => noticesTarget.append(makeNoticeCard(notice)));
    } else {
      noticesTarget.append(emptyMessage("There are no urgent notices right now."));
    }
    if (topComplaints.length) {
      topComplaints.forEach((complaint) => complaintsTarget.append(makeComplaintCard(complaint)));
    } else {
      complaintsTarget.append(emptyMessage("No complaints have been submitted yet."));
    }
  } catch (error) {
    noticesTarget.append(emptyMessage(error.message));
    complaintsTarget.append(emptyMessage("Could not load complaints."));
  }
}

async function loadComplaints() {
  const list = document.getElementById("complaint-list");
  const count = document.getElementById("complaint-count");
  const errorMessage = document.getElementById("complaints-error");
  const search = document.getElementById("complaint-search");
  const category = document.getElementById("filter-category");
  const status = document.getElementById("filter-status");
  const sort = document.getElementById("sort-complaints");
  let complaints;
  try {
    complaints = await apiRequest("/complaints");
  } catch (error) {
    showMessage(errorMessage, error.message, "error");
    return;
  }

  function render() {
    list.replaceChildren();
    const query = search.value.trim().toLowerCase();
    const filtered = complaints.filter((complaint) => {
      const searchable =
        `${complaint.title} ${complaint.location} ${complaint.description} ${complaint.residentName}`.toLowerCase();
      return (!query || searchable.includes(query))
        && (!category.value || complaint.category === category.value)
        && (!status.value || complaint.status === status.value);
    });
    filtered.sort(sort.value === "newest"
      ? (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      : (a, b) => b.upvotes - a.upvotes);
    count.textContent = `${filtered.length} ${filtered.length === 1 ? "complaint" : "complaints"} found`;
    if (!filtered.length) list.append(emptyMessage("No complaints match these filters."));
    filtered.forEach((complaint) => list.append(makeComplaintCard(complaint, { allowVote: true })));
  }

  [search, category, status, sort].forEach((control) => control.addEventListener("input", render));
  [category, status, sort].forEach((control) => control.addEventListener("change", render));
  render();
}

function getPosition() {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      reject,
      { enableHighAccuracy: true, timeout: 10000 }
    );
  });
}

function initializeLocationButton() {
  const button = document.getElementById("use-location");
  const message = document.getElementById("location-message");
  const latitude = document.getElementById("complaint-latitude");
  const longitude = document.getElementById("complaint-longitude");
  button.addEventListener("click", async () => {
    button.disabled = true;
    showMessage(message, "Reading your location…");
    try {
      const position = await getPosition();
      latitude.value = position.lat;
      longitude.value = position.lng;
      showMessage(message, "Location captured at this problem site.", "success");
    } catch {
      showMessage(message, "Location permission was denied or unavailable. You can still submit.");
    } finally {
      button.disabled = false;
    }
  });
}

async function submitComplaint() {
  await waitForAuth();
  if (!getUserToken()) {
    window.location.replace("/login.html");
    return;
  }
  const form = document.getElementById("complaint-form");
  const message = document.getElementById("submit-message");
  initializeLocationButton();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = Object.fromEntries(new FormData(form).entries());
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    showMessage(message, "Submitting your complaint…");
    try {
      await apiRequest("/complaints", { method: "POST", body: JSON.stringify(values) });
      form.reset();
      showMessage(message, "Complaint submitted and waiting for admin approval.", "success");
    } catch (error) {
      showMessage(message, error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
}

async function loadNotices() {
  const list = document.getElementById("notice-list");
  const nearbyList = document.getElementById("nearby-list");
  const message = document.getElementById("notices-error");
  const nearbyMessage = document.getElementById("nearby-message");
  try {
    const notices = await apiRequest("/notices");
    notices.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    if (!notices.length) list.append(emptyMessage("There are no notices yet."));
    notices.forEach((notice) => list.append(makeNoticeCard(notice)));
  } catch (error) {
    showMessage(message, error.message, "error");
  }

  if (!getUserToken()) {
    nearbyList.append(emptyMessage("Log in to see complaints near you."));
    return;
  }
  try {
    const position = await getPosition();
    const nearby = await apiRequest(`/nearby?lat=${encodeURIComponent(position.lat)}&lng=${encodeURIComponent(position.lng)}`);
    if (!nearby.length) nearbyList.append(emptyMessage("No unresolved complaints are within 1 km."));
    nearby.forEach((complaint) => nearbyList.append(makeComplaintCard(complaint)));
  } catch {
    showMessage(nearbyMessage, "Location unavailable. Society notices are still shown.");
  }
}

function adminHeaders() {
  return {
    "x-admin-username": sessionStorage.getItem(ADMIN_USERNAME_KEY) || "",
    "x-admin-password": sessionStorage.getItem(ADMIN_PASSWORD_KEY) || ""
  };
}

async function adminLogin(username, password) {
  await apiRequest("/admin/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  });
}

async function loadAdminData() {
  const [users, complaints, notices] = await Promise.all([
    apiRequest("/admin/users", { headers: adminHeaders() }),
    apiRequest("/admin/complaints", { headers: adminHeaders() }),
    apiRequest("/notices")
  ]);
  renderPendingUsers(users);
  renderPendingComplaints(complaints);
  renderAdminComplaints(complaints);
  renderAdminNotices(notices);
}

async function changeApproval(path, approval, button) {
  button.disabled = true;
  try {
    await apiRequest(path, {
      method: "PATCH",
      headers: adminHeaders(),
      body: JSON.stringify({ approval })
    });
    await loadAdminData();
    showMessage(document.getElementById("admin-panel-message"), "Approval updated.", "success");
  } catch (error) {
    button.disabled = false;
    showMessage(document.getElementById("admin-panel-message"), error.message, "error");
  }
}

function renderPendingUsers(users) {
  const target = document.getElementById("admin-pending-users");
  target.replaceChildren();
  const pending = users.filter((user) => user.approval === "pending");
  if (!pending.length) target.append(emptyMessage("There are no pending user accounts."));
  pending.forEach((user) => {
    const card = element("article", "card");
    card.append(element("h3", "", user.name), element("p", "card-meta", user.email));
    const controls = element("div", "admin-complaint-controls");
    ["approved", "rejected"].forEach((approval) => {
      const button = element("button", "button button-small",
        approval === "approved" ? "Approve" : "Reject");
      button.classList.add(approval === "approved" ? "button-primary" : "button-secondary");
      button.type = "button";
      button.addEventListener("click", () =>
        changeApproval(`/admin/users/${encodeURIComponent(user.id)}/approval`, approval, button));
      controls.append(button);
    });
    card.append(controls);
    target.append(card);
  });
}

function renderPendingComplaints(complaints) {
  const target = document.getElementById("admin-pending-complaints");
  target.replaceChildren();
  const pending = complaints.filter((complaint) => complaint.approval === "pending");
  if (!pending.length) target.append(emptyMessage("There are no pending complaints."));
  pending.forEach((complaint) => {
    const card = element("article", "card");
    card.append(
      element("h3", "", complaint.title),
      element("p", "card-meta", `${complaint.category} · ${complaint.location}`),
      element("p", "", complaint.description)
    );
    const controls = element("div", "admin-complaint-controls");
    ["approved", "rejected"].forEach((approval) => {
      const button = element("button", "button button-small",
        approval === "approved" ? "Approve" : "Reject");
      button.classList.add(approval === "approved" ? "button-primary" : "button-secondary");
      button.type = "button";
      button.addEventListener("click", () =>
        changeApproval(`/admin/complaints/${encodeURIComponent(complaint.id)}/approval`, approval, button));
      controls.append(button);
    });
    card.append(controls);
    target.append(card);
  });
}

function renderAdminComplaints(complaints) {
  const target = document.getElementById("admin-complaints");
  target.replaceChildren();
  if (!complaints.length) target.append(emptyMessage("There are no complaints yet."));
  complaints.forEach((complaint) => {
    const card = element("article", "card");
    card.append(
      element("h3", "", complaint.title),
      element("p", "card-meta",
        `${complaint.category} · ${complaint.location} · ${complaint.upvotes} upvotes · ${complaint.approval || "approved"}`)
    );
    const controls = element("div", "admin-complaint-controls");
    const field = element("div", "field");
    const label = element("label", "", `Status for ${complaint.title}`);
    const select = document.createElement("select");
    select.setAttribute("aria-label", `Status for ${complaint.title}`);
    ["Pending", "In Progress", "Resolved"].forEach((status) => {
      const option = element("option", "", status);
      option.value = status;
      option.selected = status === complaint.status;
      select.append(option);
    });
    field.append(label, select);
    const button = element("button", "button button-primary button-small", "Save status");
    button.type = "button";
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await apiRequest(`/complaints/${encodeURIComponent(complaint.id)}/status`, {
          method: "PATCH",
          headers: adminHeaders(),
          body: JSON.stringify({ status: select.value })
        });
        complaint.status = select.value;
        showMessage(document.getElementById("admin-panel-message"), "Complaint status updated.", "success");
      } catch (error) {
        showMessage(document.getElementById("admin-panel-message"), error.message, "error");
      } finally {
        button.disabled = false;
      }
    });
    controls.append(field, button);
    card.append(controls);
    target.append(card);
  });
}

function renderAdminNotices(notices) {
  const target = document.getElementById("admin-notices");
  target.replaceChildren();
  if (!notices.length) target.append(emptyMessage("There are no notices to manage."));
  notices.forEach((notice) => target.append(makeNoticeCard(notice, {
    onDelete: async (item, button) => {
      if (!window.confirm(`Delete "${item.title}"?`)) return;
      button.disabled = true;
      try {
        await apiRequest(`/notices/${encodeURIComponent(item.id)}`, {
          method: "DELETE",
          headers: adminHeaders()
        });
        notices = notices.filter((entry) => entry.id !== item.id);
        renderAdminNotices(notices);
        showMessage(document.getElementById("admin-panel-message"), "Notice deleted.", "success");
      } catch (error) {
        button.disabled = false;
        showMessage(document.getElementById("admin-panel-message"), error.message, "error");
      }
    }
  })));
}

async function initializeAdmin() {
  const loginSection = document.getElementById("admin-login-section");
  const panel = document.getElementById("admin-panel");
  const loginForm = document.getElementById("admin-login-form");
  const loginMessage = document.getElementById("admin-login-message");
  const savedUsername = sessionStorage.getItem(ADMIN_USERNAME_KEY);
  const savedPassword = sessionStorage.getItem(ADMIN_PASSWORD_KEY);

  async function showPanel(username, password) {
    sessionStorage.setItem(ADMIN_USERNAME_KEY, username);
    sessionStorage.setItem(ADMIN_PASSWORD_KEY, password);
    updateNav();
    await loadAdminData();
    loginSection.hidden = true;
    panel.hidden = false;
  }

  if (savedUsername && savedPassword) {
    try {
      await adminLogin(savedUsername, savedPassword);
      await showPanel(savedUsername, savedPassword);
    } catch {
      sessionStorage.removeItem(ADMIN_USERNAME_KEY);
      sessionStorage.removeItem(ADMIN_PASSWORD_KEY);
    }
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = document.getElementById("admin-username").value;
    const password = document.getElementById("admin-password").value;
    try {
      await adminLogin(username, password);
      await showPanel(username, password);
      loginForm.reset();
      showMessage(loginMessage, "");
    } catch (error) {
      showMessage(loginMessage, error.message, "error");
    }
  });

  document.getElementById("admin-logout").addEventListener("click", () => {
    sessionStorage.removeItem(ADMIN_USERNAME_KEY);
    sessionStorage.removeItem(ADMIN_PASSWORD_KEY);
    panel.hidden = true;
    loginSection.hidden = false;
    updateNav();
  });

  const noticeForm = document.getElementById("notice-form");
  const noticeMessage = document.getElementById("notice-form-message");
  noticeForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!noticeForm.reportValidity()) return;
    const values = Object.fromEntries(new FormData(noticeForm).entries());
    values.urgent = noticeForm.elements.urgent.checked;
    const button = noticeForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await apiRequest("/notices", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify(values)
      });
      noticeForm.reset();
      await loadAdminData();
      showMessage(noticeMessage, "Notice published.", "success");
    } catch (error) {
      showMessage(noticeMessage, error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
}

async function initializeRegister() {
  const form = document.getElementById("register-form");
  const message = document.getElementById("register-message");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await waitForAuth();
      await window.civicAuth.register(values.name, values.email, values.password);
      form.reset();
      showMessage(message, "Registration received. Wait for admin approval before logging in.", "success");
    } catch (error) {
      showMessage(message, error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
}

async function initializeLogin() {
  const form = document.getElementById("login-form");
  const message = document.getElementById("login-message");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form).entries());
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await waitForAuth();
      await window.civicAuth.login(values.email, values.password);
      window.location.replace("/dashboard.html");
    } catch (error) {
      showMessage(message, error.message, "error");
      button.disabled = false;
    }
  });
}

async function initializeDashboard() {
  await waitForAuth();
  if (!getUserToken()) {
    window.location.replace("/login.html");
    return;
  }
  const list = document.getElementById("dashboard-complaints");
  const message = document.getElementById("dashboard-message");
  const approval = document.getElementById("dashboard-approval");
  try {
    const complaints = await apiRequest("/me/complaints");
    approval.textContent = "Approved account";
    if (!complaints.length) list.append(emptyMessage("You have not submitted any complaints yet."));
    complaints.forEach((complaint) => {
      const card = makeComplaintCard(complaint);
      card.prepend(element("span", "badge badge-category", complaint.approval || "approved"));
      list.append(card);
    });
  } catch (error) {
    showMessage(message, error.message, "error");
  }
  document.getElementById("dashboard-logout").addEventListener("click", async () => {
    try {
      await waitForAuth();
      await window.civicAuth.logout();
    } finally {
      sessionStorage.removeItem(USER_TOKEN_KEY);
      updateNav();
      window.location.replace("/login.html");
    }
  });
}

const page = document.body.dataset.page;
updateNav();
if (page === "home") loadHome();
if (page === "submit") submitComplaint();
if (page === "complaints") loadComplaints();
if (page === "notices") loadNotices();
if (page === "admin") initializeAdmin();
if (page === "register") initializeRegister();
if (page === "login") initializeLogin();
if (page === "dashboard") initializeDashboard();
