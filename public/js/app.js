const API = "/api";
const ADMIN_USERNAME_KEY = "civicconnect-admin-username";
const ADMIN_PASSWORD_KEY = "civicconnect-admin-password";
const VOTER_ID_KEY = "civicconnect-voter-id";

async function apiRequest(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body) headers["Content-Type"] = "application/json";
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
    const voted = getVotedIds().includes(complaint.id);
    const button = element("button", "button button-secondary button-small", voted ? "Upvoted" : "Upvote");
    button.type = "button";
    button.disabled = voted;
    button.setAttribute("aria-label", `${voted ? "Already upvoted" : "Upvote"}: ${complaint.title}`);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const updated = await apiRequest(`/complaints/${encodeURIComponent(complaint.id)}/upvote`, {
          method: "POST",
          headers: { "x-voter-id": getVoterId() }
        });
        const votedIds = getVotedIds();
        if (!votedIds.includes(complaint.id)) votedIds.push(complaint.id);
        localStorage.setItem("civicconnect-upvoted", JSON.stringify(votedIds));
        complaint.upvotes = updated.upvotes;
        footer.querySelector(".vote-count").textContent = `${updated.upvotes} ${updated.upvotes === 1 ? "upvote" : "upvotes"}`;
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

function getVotedIds() {
  try {
    const ids = JSON.parse(localStorage.getItem("civicconnect-upvoted") || "[]");
    return Array.isArray(ids) ? ids : [];
  } catch {
    return [];
  }
}

function getVoterId() {
  let voterId = localStorage.getItem(VOTER_ID_KEY);
  if (!voterId) {
    voterId = crypto.randomUUID();
    localStorage.setItem(VOTER_ID_KEY, voterId);
  }
  return voterId;
}

function makeNoticeCard(notice, options = {}) {
  const card = element("article", "card");
  const topline = element("div", "card-topline");
  topline.append(
    element("span", notice.urgent ? "badge badge-urgent" : "badge badge-category", notice.urgent ? "Urgent" : "Notice"),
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
    (urgentNotices.length ? urgentNotices : []).forEach((notice) => noticesTarget.append(makeNoticeCard(notice)));
    if (!urgentNotices.length) noticesTarget.append(emptyMessage("There are no urgent notices right now."));
    topComplaints.forEach((complaint) => complaintsTarget.append(makeComplaintCard(complaint)));
    if (!topComplaints.length) complaintsTarget.append(emptyMessage("No complaints have been submitted yet."));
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
      const searchable = `${complaint.title} ${complaint.location} ${complaint.description} ${complaint.residentName}`.toLowerCase();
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

async function submitComplaint() {
  const form = document.getElementById("complaint-form");
  const message = document.getElementById("submit-message");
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
      showMessage(message, "Complaint submitted. Thank you for helping your community.", "success");
    } catch (error) {
      showMessage(message, error.message, "error");
    } finally {
      button.disabled = false;
    }
  });
}

async function loadNotices() {
  const list = document.getElementById("notice-list");
  const message = document.getElementById("notices-error");
  try {
    const notices = await apiRequest("/notices");
    notices.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    if (!notices.length) list.append(emptyMessage("There are no notices yet."));
    notices.forEach((notice) => list.append(makeNoticeCard(notice)));
  } catch (error) {
    showMessage(message, error.message, "error");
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
  const [complaints, notices] = await Promise.all([
    apiRequest("/complaints"),
    apiRequest("/notices")
  ]);
  renderAdminComplaints(complaints);
  renderAdminNotices(notices);
}

function renderAdminComplaints(complaints) {
  const target = document.getElementById("admin-complaints");
  target.replaceChildren();
  if (!complaints.length) target.append(emptyMessage("There are no complaints yet."));
  complaints.forEach((complaint) => {
    const card = element("article", "card");
    card.append(element("h3", "", complaint.title));
    card.append(element("p", "card-meta", `${complaint.category} · ${complaint.location} · ${complaint.upvotes} upvotes`));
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

const page = document.body.dataset.page;
if (page === "home") loadHome();
if (page === "submit") submitComplaint();
if (page === "complaints") loadComplaints();
if (page === "notices") loadNotices();
if (page === "admin") initializeAdmin();
