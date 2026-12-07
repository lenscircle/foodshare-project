(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const cfg = window.FOODSHARE_CONFIG || {};
  const configured = Boolean(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  const db = configured ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;

  let currentUser = null;
  let activeApplication = null;
  let cache = { applications: [], profiles: [], listings: [], claims: [], team: [] };
  let toastTimer;

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }
  function niceDate(value) {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  }
  function pill(status) {
    const safe = escapeHtml(status || "unknown");
    return `<span class="pill ${safe}">${safe}</span>`;
  }
  function toast(message) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
  }
  function showLogin(message = "") {
    $("#loginPanel").classList.remove("hidden");
    $("#deniedPanel").classList.add("hidden");
    $("#workspace").classList.add("hidden");
    $("#logoutButton").classList.add("hidden");
    $("#loginMessage").textContent = message;
  }
  function showDenied() {
    $("#loginPanel").classList.add("hidden");
    $("#workspace").classList.add("hidden");
    $("#deniedPanel").classList.remove("hidden");
    $("#logoutButton").classList.remove("hidden");
  }
  function showWorkspace() {
    $("#loginPanel").classList.add("hidden");
    $("#deniedPanel").classList.add("hidden");
    $("#workspace").classList.remove("hidden");
    $("#logoutButton").classList.remove("hidden");
    $("#welcomeTitle").textContent = `Welcome, ${currentUser?.email?.split("@")[0] || "Founder"}.`;
    $("#todayLabel").textContent = new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }
  async function verifyFounder(user) {
    const { data, error } = await db.from("team_members")
      .select("team_role,is_active")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw error;
    return Boolean(data && data.team_role === "founder" && data.is_active === true);
  }
  async function handleLogin(event) {
    event.preventDefault();
    if (!db) {
      $("#loginMessage").textContent = "Supabase configuration is missing. Check assets/js/config.js.";
      return;
    }
    const button = $("#loginSubmit");
    button.disabled = true;
    button.textContent = "Signing in…";
    $("#loginMessage").textContent = "";
    try {
      const { data, error } = await db.auth.signInWithPassword({
        email: $("#email").value.trim(),
        password: $("#password").value
      });
      if (error) throw error;
      currentUser = data.user;
      if (!await verifyFounder(currentUser)) {
        await db.auth.signOut();
        currentUser = null;
        showDenied();
        return;
      }
      showWorkspace();
      await loadAll();
    } catch (error) {
      $("#loginMessage").textContent = error.message || "Unable to sign in.";
    } finally {
      button.disabled = false;
      button.innerHTML = 'Sign in to console <span>↗</span>';
    }
  }
  async function handleSession() {
    if (!db) {
      showLogin("Supabase configuration is missing. Check assets/js/config.js.");
      return;
    }
    const { data: { session }, error } = await db.auth.getSession();
    if (error || !session?.user) return showLogin();
    currentUser = session.user;
    try {
      if (!await verifyFounder(currentUser)) {
        await db.auth.signOut();
        currentUser = null;
        return showDenied();
      }
      showWorkspace();
      await loadAll();
    } catch (error) {
      showLogin(`Could not verify founder access: ${error.message}`);
    }
  }
  async function signOut() {
    if (db) await db.auth.signOut();
    currentUser = null;
    showLogin();
  }
  async function countRows(table) {
    const { count, error } = await db.from(table).select("*", { count: "exact", head: true });
    if (error) throw error;
    return count || 0;
  }
  async function loadAll() {
    $("#refreshButton").disabled = true;
    try {
      const results = await Promise.all([
        db.from("ngo_verification_applications").select("id,user_id,organization_name,registration_number,contact_person,official_email,phone,address,website,document_path,verification_status,submitted_at,reviewed_at,review_notes").order("submitted_at", { ascending: false }).limit(300),
        db.from("profiles").select("id,full_name,role,organization_name,created_at").order("created_at", { ascending: false }).limit(500),
        db.from("food_listings").select("id,donor_id,title,quantity,pickup_area,status,created_at,expires_at").order("created_at", { ascending: false }).limit(500),
        db.from("food_claims").select("id,listing_id,claimant_id,message,status,created_at").order("created_at", { ascending: false }).limit(500),
        db.from("team_members").select("user_id,team_role,is_active,created_at").order("created_at", { ascending: true })
      ]);
      const names = ["applications", "profiles", "listings", "claims", "team"];
      results.forEach((result, index) => {
        if (result.error) throw new Error(`${names[index]}: ${result.error.message}`);
        cache[names[index]] = result.data || [];
      });
      renderAll();
    } catch (error) {
      toast(`Could not load dashboard: ${error.message}`);
      console.error("FoodShare admin load error:", error);
    } finally {
      $("#refreshButton").disabled = false;
    }
  }
  function renderAll() {
    const pending = cache.applications.filter(a => a.verification_status === "pending");
    $("#statUsers").textContent = cache.profiles.length;
    $("#statApplications").textContent = cache.applications.length;
    $("#statPending").textContent = pending.length;
    $("#statListings").textContent = cache.listings.length;
    $("#statClaims").textContent = cache.claims.length;
    $("#pendingBadge").textContent = pending.length;
    renderOverview();
    renderApplications();
    renderUsers();
    renderListings();
    renderClaims();
    renderTeam();
  }
  function renderOverview() {
    const pending = cache.applications.filter(a => a.verification_status === "pending").slice(0, 5);
    $("#overviewApplications").innerHTML = pending.length ? pending.map(a => `
      <div class="compact-item"><div><strong>${escapeHtml(a.organization_name)}</strong><small>${escapeHtml(a.contact_person)} · ${niceDate(a.submitted_at)}</small></div>${pill(a.verification_status)}<button class="text-button" data-review="${a.id}">Review</button></div>
    `).join("") : '<div class="empty-state">No pending NGO applications.</div>';
    const activity = [
      ...cache.applications.slice(0, 3).map(a => ({ label: `NGO application: ${a.organization_name}`, date: a.submitted_at, kind: "NGO application" })),
      ...cache.listings.slice(0, 3).map(l => ({ label: `Food offer: ${l.title}`, date: l.created_at, kind: "Food listing" }))
    ].sort((a,b) => new Date(b.date) - new Date(a.date)).slice(0, 5);
    $("#recentActivity").innerHTML = activity.length ? activity.map(a => `<div class="activity-row"><span class="activity-dot"></span><div><strong>${escapeHtml(a.label)}</strong><small>${escapeHtml(a.kind)} · ${niceDate(a.date)}</small></div></div>`).join("") : '<div class="empty-state">No activity recorded yet.</div>';
    $$("[data-review]").forEach(btn => btn.addEventListener("click", () => openReview(btn.dataset.review)));
  }
  function renderApplications() {
    const filter = $("#applicationFilter").value;
    const rows = cache.applications.filter(a => filter === "all" || a.verification_status === filter);
    $("#applicationsList").innerHTML = rows.length ? rows.map(a => `
      <article class="application-card">
        <div class="application-main"><h3>${escapeHtml(a.organization_name)}</h3><div class="application-meta">
          <span>Contact: ${escapeHtml(a.contact_person)}</span><span>${escapeHtml(a.official_email)}</span><span>${escapeHtml(a.phone)}</span><span>Reg. no: ${escapeHtml(a.registration_number)}</span><span>Submitted: ${niceDate(a.submitted_at)}</span>
        </div>${a.review_notes ? `<p class="application-meta">Review note: ${escapeHtml(a.review_notes)}</p>` : ""}</div>
        <div class="application-actions">${pill(a.verification_status)}<button class="btn btn-light" data-review="${a.id}">View / review</button></div>
      </article>`).join("") : '<div class="empty-state">No applications match this filter.</div>';
    $$("[data-review]").forEach(btn => btn.addEventListener("click", () => openReview(btn.dataset.review)));
  }
  function renderUsers() {
    const q = $("#userSearch").value.trim().toLowerCase();
    const rows = cache.profiles.filter(p => [p.full_name,p.organization_name,p.role].some(v => String(v || "").toLowerCase().includes(q)));
    $("#usersTable").innerHTML = rows.length ? rows.map(p => `<tr><td><strong>${escapeHtml(p.full_name || "Community member")}</strong><br><small>${escapeHtml(p.id)}</small></td><td>${escapeHtml(p.organization_name || "—")}</td><td>${pill(p.role)}</td><td>${niceDate(p.created_at)}</td></tr>`).join("") : '<tr><td colspan="4" class="empty-state">No matching users.</td></tr>';
  }
  function renderListings() {
    const filter = $("#listingFilter").value;
    const rows = cache.listings.filter(l => filter === "all" || l.status === filter);
    $("#listingsTable").innerHTML = rows.length ? rows.map(l => `<tr><td><strong>${escapeHtml(l.title)}</strong><br><small>${escapeHtml(l.id)}</small></td><td>${escapeHtml(l.quantity)}</td><td>${escapeHtml(l.pickup_area)}</td><td>${pill(l.status)}</td><td>${niceDate(l.created_at)}</td></tr>`).join("") : '<tr><td colspan="5" class="empty-state">No listings match this filter.</td></tr>';
  }
  function renderClaims() {
    const filter = $("#claimFilter").value;
    const rows = cache.claims.filter(c => filter === "all" || c.status === filter);
    const titleById = new Map(cache.listings.map(l => [l.id, l.title]));
    const nameById = new Map(cache.profiles.map(p => [p.id, p.full_name]));
    $("#claimsTable").innerHTML = rows.length ? rows.map(c => `<tr><td><strong>${escapeHtml(titleById.get(c.listing_id) || "Listing unavailable")}</strong></td><td>${escapeHtml(nameById.get(c.claimant_id) || c.claimant_id)}</td><td>${escapeHtml(c.message || "—")}</td><td>${pill(c.status)}</td><td>${niceDate(c.created_at)}</td></tr>`).join("") : '<tr><td colspan="5" class="empty-state">No requests match this filter.</td></tr>';
  }
  function renderTeam() {
    $("#teamTable").innerHTML = cache.team.length ? cache.team.map(t => `<tr><td><strong>${escapeHtml(t.user_id)}</strong></td><td>${pill(t.team_role)}</td><td>${t.is_active ? pill("active") : pill("inactive")}</td><td>${niceDate(t.created_at)}</td></tr>`).join("") : '<tr><td colspan="4" class="empty-state">No team memberships found. Provision the founder account in Supabase before using administrative tools.</td></tr>';
  }
  async function openReview(id) {
    const app = cache.applications.find(a => a.id === id);
    if (!app) return;
    activeApplication = app;
    $("#reviewTitle").textContent = app.organization_name;
    $("#reviewMessage").textContent = "";
    $("#reviewNotes").value = app.review_notes || "";
    const cells = [
      ["Registration number", app.registration_number], ["Contact person", app.contact_person],
      ["Official email", app.official_email], ["Phone", app.phone],
      ["Address", app.address], ["Website", app.website || "Not provided"],
      ["Submitted", niceDate(app.submitted_at)], ["Status", app.verification_status]
    ];
    $("#reviewDetails").innerHTML = `<div class="review-details">${cells.map(([k,v]) => `<div class="detail-cell"><small>${escapeHtml(k)}</small><strong>${escapeHtml(v || "—")}</strong></div>`).join("")}</div><div id="documentLink"></div>`;
    $("#approveApplication").disabled = app.verification_status !== "pending";
    $("#rejectApplication").disabled = app.verification_status !== "pending";
    $("#reviewModal").classList.remove("hidden");
    if (app.document_path) {
      $("#documentLink").innerHTML = '<span class="document-link">Preparing private document link…</span>';
      const { data, error } = await db.storage.from("ngo-verification-documents").createSignedUrl(app.document_path, 120);
      $("#documentLink").innerHTML = error ? '<span class="application-meta">Document link unavailable. Check storage permissions and file path.</span>' : `<a class="document-link" href="${escapeHtml(data.signedUrl)}" target="_blank" rel="noopener">Open supporting document ↗</a>`;
    } else {
      $("#documentLink").innerHTML = '<span class="application-meta">No supporting document was attached.</span>';
    }
  }
  async function reviewApplication(decision) {
    if (!activeApplication) return;
    const button = decision === "approved" ? $("#approveApplication") : $("#rejectApplication");
    button.disabled = true;
    $("#reviewMessage").textContent = "Saving review…";
    try {
      const { error } = await db.rpc("review_ngo_application", {
        p_application_id: activeApplication.id,
        p_decision: decision,
        p_review_notes: $("#reviewNotes").value.trim() || null
      });
      if (error) throw error;
      $("#reviewModal").classList.add("hidden");
      activeApplication = null;
      toast(`NGO application ${decision}.`);
      await loadAll();
    } catch (error) {
      $("#reviewMessage").textContent = error.message || "Review could not be saved.";
      button.disabled = false;
    }
  }
  function switchView(name) {
    const titles = { overview: "Overview", applications: "NGO applications", users: "Users", listings: "Food listings", claims: "Food requests", team: "Team access" };
    $$(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.view === name));
    $$(".view-panel").forEach(p => p.classList.toggle("active", p.id === `view-${name}`));
    $("#pageTitle").textContent = titles[name] || "Overview";
    $("#sidebar").classList.remove("open");
  }
  function bindEvents() {
    $("#loginForm").addEventListener("submit", handleLogin);
    $("#logoutButton").addEventListener("click", signOut);
    $("#deniedLogout").addEventListener("click", signOut);
    $("#refreshButton").addEventListener("click", loadAll);
    $$(".nav-item").forEach(b => b.addEventListener("click", () => switchView(b.dataset.view)));
    $$("[data-open-view]").forEach(b => b.addEventListener("click", () => switchView(b.dataset.openView)));
    $("#applicationFilter").addEventListener("change", renderApplications);
    $("#listingFilter").addEventListener("change", renderListings);
    $("#claimFilter").addEventListener("change", renderClaims);
    $("#userSearch").addEventListener("input", renderUsers);
    $("#closeReview").addEventListener("click", () => $("#reviewModal").classList.add("hidden"));
    $("#reviewModal").addEventListener("click", e => { if (e.target === $("#reviewModal")) $("#reviewModal").classList.add("hidden"); });
    $("#approveApplication").addEventListener("click", () => reviewApplication("approved"));
    $("#rejectApplication").addEventListener("click", () => reviewApplication("rejected"));
    $("#sidebarToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  }
  document.addEventListener("DOMContentLoaded", async () => {
    bindEvents();
    if (!configured) return showLogin("Supabase is not configured. Check assets/js/config.js.");
    await handleSession();
    db.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(async () => {
        if (!session?.user) {
          currentUser = null;
          showLogin();
        }
      }, 0);
    });
  });
})();
