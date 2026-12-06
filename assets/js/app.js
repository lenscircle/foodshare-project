(() => {
  "use strict";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const CONFIG = window.FOODSHARE_CONFIG || {};

  const isConfigured = Boolean(
    CONFIG.supabaseUrl &&
    CONFIG.supabaseKey &&
    !CONFIG.supabaseUrl.includes("YOUR_") &&
    !CONFIG.supabaseKey.includes("YOUR_")
  );

  const db = isConfigured && window.supabase
    ? window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey)
    : null;

  const STORAGE = {
    listings: "foodshare_demo_listings_v1",
    claims: "foodshare_demo_claims_v1"
  };

  let currentUser = null;
  let currentProfile = null;
  let authMode = "signup";
  let activeDashboardTab = "donations";
  let toastTimer = null;
  let liveListings = [];

  const categoryMeta = {
    prepared: { label: "Prepared meals", emoji: "🍲", bg: "#e8edda" },
    produce: { label: "Fresh produce", emoji: "🥬", bg: "#e2efdf" },
    bakery: { label: "Bakery", emoji: "🥖", bg: "#f4e8d5" },
    packaged: { label: "Packaged food", emoji: "🥫", bg: "#e7e8ef" },
    other: { label: "Other", emoji: "🍱", bg: "#f1e5df" }
  };

  const nowPlusHours = (hours) =>
    new Date(Date.now() + hours * 3600000).toISOString();

  const demoSeed = () => [
    {
      id: "demo-1",
      donor_id: "community-1",
      title: "Fresh vegetable khichdi",
      description: "Mildly spiced, freshly prepared. Contains rice, lentils and seasonal vegetables. Please confirm collection time.",
      food_type: "prepared",
      quantity: "8 meal boxes",
      servings: 8,
      pickup_area: "Lanka, Varanasi",
      pickup_window: "Today, 6–8 PM",
      expires_at: nowPlusHours(7),
      status: "available",
      created_at: nowPlusHours(-1)
    },
    {
      id: "demo-2",
      donor_id: "community-2",
      title: "Seasonal fruit basket",
      description: "A mix of bananas, guava and oranges. Please collect soon and check the produce before use.",
      food_type: "produce",
      quantity: "1 large basket",
      servings: 5,
      pickup_area: "Bhelupur, Varanasi",
      pickup_window: "Today, 4–7 PM",
      expires_at: nowPlusHours(12),
      status: "available",
      created_at: nowPlusHours(-2)
    },
    {
      id: "demo-3",
      donor_id: "community-3",
      title: "Freshly baked bread loaves",
      description: "Plain wheat bread baked this morning. Contains wheat / gluten. Stored in sealed food-safe bags.",
      food_type: "bakery",
      quantity: "6 loaves",
      servings: 12,
      pickup_area: "Sigra, Varanasi",
      pickup_window: "Today, 5–7 PM",
      expires_at: nowPlusHours(20),
      status: "available",
      created_at: nowPlusHours(-4)
    },
    {
      id: "demo-4",
      donor_id: "community-4",
      title: "Sealed pantry staples",
      description: "Unopened packets of rice and lentils. Check package seals and best-before dates at collection.",
      food_type: "packaged",
      quantity: "5 packets",
      servings: 10,
      pickup_area: "Assi, Varanasi",
      pickup_window: "Tomorrow, 10 AM–1 PM",
      expires_at: nowPlusHours(35),
      status: "available",
      created_at: nowPlusHours(-6)
    },
    {
      id: "demo-5",
      donor_id: "community-5",
      title: "Seasonal vegetable boxes",
      description: "Fresh spinach, tomatoes and potatoes from a local community kitchen garden.",
      food_type: "produce",
      quantity: "4 small boxes",
      servings: 8,
      pickup_area: "Durga Kund, Varanasi",
      pickup_window: "Tomorrow, 9–11 AM",
      expires_at: nowPlusHours(28),
      status: "available",
      created_at: nowPlusHours(-8)
    },
    {
      id: "demo-6",
      donor_id: "community-6",
      title: "Lemon rice portions",
      description: "Prepared today. Contains rice, peanuts and mustard seeds. Please check allergy suitability before collection.",
      food_type: "prepared",
      quantity: "5 portions",
      servings: 5,
      pickup_area: "BHU Gate, Varanasi",
      pickup_window: "Today, 7–8 PM",
      expires_at: nowPlusHours(5),
      status: "available",
      created_at: nowPlusHours(-10)
    }
  ];

  function readStore(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      console.warn("FoodShare local storage could not be read:", error);
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.warn("FoodShare local storage could not be saved:", error);
    }
  }

  function seedDemoData() {
    if (!localStorage.getItem(STORAGE.listings)) {
      writeStore(STORAGE.listings, demoSeed());
    }

    if (!localStorage.getItem(STORAGE.claims)) {
      writeStore(STORAGE.claims, []);
    }
  }

  function demoListings() {
    return readStore(STORAGE.listings, demoSeed());
  }

  function demoClaims() {
    return readStore(STORAGE.claims, []);
  }

  function escapeHtml(value = "") {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[char]));
  }

  function formatDate(dateValue) {
    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) return "Not specified";

    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      hour: "numeric",
      minute: "2-digit"
    }).format(date);
  }

  function expiryLabel(dateValue) {
    const ms = new Date(dateValue).getTime() - Date.now();

    if (!Number.isFinite(ms)) return "Check use-by details";
    if (ms <= 0) return "Time has passed";

    const hrs = Math.floor(ms / 3600000);

    if (hrs < 1) return "Within an hour";

    if (hrs < 24) {
      return `In about ${hrs} hour${hrs === 1 ? "" : "s"}`;
    }

    const days = Math.floor(hrs / 24);

    return `In about ${days} day${days === 1 ? "" : "s"}`;
  }

  function showToast(message) {
    const toast = $("#toast");

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 3200);
  }

  function setFormMessage(selector, message, isError = false) {
    const node = $(selector);

    if (!node) return;

    node.textContent = message;
    node.classList.toggle("error", isError);
  }

  function openModal(id) {
    const modal = document.getElementById(id);

    if (modal) modal.classList.remove("hidden");

    document.body.style.overflow = "hidden";
  }

  function closeModal(modal) {
    if (!modal) return;

    modal.classList.add("hidden");

    if ($$(".modal-backdrop:not(.hidden)").length === 0) {
      document.body.style.overflow = "";
    }
  }

  function setAuthMode(mode) {
    authMode = mode;

    $$("[data-auth-mode]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.authMode === mode
      );
    });

    const isSignup = mode === "signup";

    $("#authTitle").textContent = isSignup
      ? "Be part of the good."
      : "Welcome back.";

    $("#authSubtitle").textContent = isSignup
      ? "Create an account to share food or request a community offer."
      : "Log in to manage your food offers and requests.";

    $("#nameField").classList.toggle("hidden", !isSignup);
    $("#roleField").classList.toggle("hidden", !isSignup);

    $("#orgField").classList.toggle(
      "hidden",
      !isSignup || $("#authRole").value !== "ngo"
    );

    $("#authName").required = isSignup;

    $("#authPassword").autocomplete = isSignup
      ? "new-password"
      : "current-password";

    $("#authSubmit").innerHTML = isSignup
      ? 'Create my account <span>↗</span>'
      : 'Log in <span>↗</span>';

    setFormMessage("#authMessage", "");
  }

  function openAuth(mode = "signup") {
    setAuthMode(mode);
    openModal("authModal");
  }

  function userRole() {
    return currentProfile?.role ||
      currentUser?.user_metadata?.role ||
      "recipient";
  }

  function displayName() {
    return currentProfile?.full_name ||
      currentUser?.user_metadata?.full_name ||
      (currentUser?.email
        ? currentUser.email.split("@")[0]
        : "Community member");
  }

  function canDonate() {
    return ["donor", "ngo"].includes(userRole());
  }

  function canClaim() {
    return ["recipient", "ngo"].includes(userRole());
  }

  async function refreshSession() {
    if (!db) return;

    const { data, error } = await db.auth.getSession();

    if (error) {
      console.error("Session lookup failed:", error.message);
    }

    currentUser = data?.session?.user || null;

    await loadProfile();
    updateHeaderAccount();
  }

  async function loadProfile() {
    currentProfile = null;

    if (!db || !currentUser) return;

    const { data, error } = await db
      .from("profiles")
      .select("id, full_name, role, organization_name")
      .eq("id", currentUser.id)
      .maybeSingle();

    if (error) {
      console.warn("Profile lookup:", error.message);
    }

    currentProfile = data || null;
  }

  function updateHeaderAccount() {
    const accountButton = $("#accountButton");

    $("#loginButton").classList.toggle("hidden", Boolean(currentUser));
    $("#signupButton").classList.toggle("hidden", Boolean(currentUser));

    accountButton.classList.toggle("hidden", !currentUser);

    accountButton.textContent =
      displayName().trim().charAt(0).toUpperCase() || "U";

    accountButton.title = currentUser
      ? `${displayName()} — open account`
      : "Account";
  }

  async function fetchListings() {
    if (!db) {
      return demoListings().filter(
        (item) => item.status === "available"
      );
    }

    const { data, error } = await db
      .from("food_listings")
      .select(
        "id, donor_id, title, description, food_type, quantity, servings, pickup_area, pickup_window, expires_at, status, created_at"
      )
      .eq("status", "available")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });

    if (error) throw error;

    return data || [];
  }

  function renderListingCard(item) {
    const meta = categoryMeta[item.food_type] || categoryMeta.other;

    const mine = currentUser &&
      item.donor_id === currentUser.id;

    const actionLabel = mine ? "Your offer" : "Request food";

    const disabled = mine || (currentUser && !canClaim());

    return `<article class="food-card">
      <div class="food-card-top" style="--card-bg:${meta.bg}">
        <span class="food-type-tag">${escapeHtml(meta.label)}</span>
        <span class="food-emoji" aria-hidden="true">${meta.emoji}</span>
      </div>

      <div class="food-body">
        <div class="food-title-row">
          <h3>${escapeHtml(item.title)}</h3>
          <span class="food-quantity">${escapeHtml(item.quantity || "Available")}</span>
        </div>

        <p class="food-description">
          ${escapeHtml(item.description || "Details will be coordinated with the donor.")}
        </p>

        <div class="food-meta">
          <span><b>⌖</b>${escapeHtml(item.pickup_area)}</span>
          <span><b>◷</b>${escapeHtml(item.pickup_window)}</span>
          ${item.servings
            ? `<span><b>♧</b>About ${Number(item.servings)} servings</span>`
            : ""}
        </div>

        <div class="food-card-bottom">
          <div class="food-expires">
            Use by / best before
            <strong>${escapeHtml(formatDate(item.expires_at))}</strong>
            <span>${escapeHtml(expiryLabel(item.expires_at))}</span>
          </div>

          <button
            class="card-action"
            data-claim-id="${escapeHtml(item.id)}"
            ${disabled ? "disabled" : ""}
          >
            ${actionLabel} ${mine ? "✓" : "↗"}
          </button>
        </div>
      </div>
    </article>`;
  }

  function applyListingFilters(items) {
    const query = $("#searchInput").value.trim().toLowerCase();
    const type = $("#typeFilter").value;
    const sort = $("#sortFilter").value;

    let filtered = items.filter((item) => {
      const text = [
        item.title,
        item.description,
        item.pickup_area,
        item.food_type
      ].join(" ").toLowerCase();

      return (!query || text.includes(query)) &&
        (type === "all" || item.food_type === type);
    });

    if (sort === "expiry") {
      filtered.sort(
        (a, b) => new Date(a.expires_at) - new Date(b.expires_at)
      );
    } else {
      filtered.sort(
        (a, b) => new Date(b.created_at) - new Date(a.created_at)
      );
    }

    return filtered;
  }

  function renderListings() {
    const grid = $("#listingGrid");
    const filtered = applyListingFilters(liveListings);

    $("#listingCount").textContent =
      `${filtered.length} ${filtered.length === 1 ? "food offer" : "food offers"} available`;

    $("#emptyState").classList.toggle("hidden", filtered.length > 0);
    grid.classList.toggle("hidden", filtered.length === 0);

    grid.innerHTML = filtered.length
      ? filtered.map(renderListingCard).join("")
      : "";

    grid.querySelectorAll("[data-claim-id]").forEach((button) => {
      button.addEventListener("click", () => {
        beginClaim(button.dataset.claimId);
      });
    });
  }

  async function loadListings() {
    const grid = $("#listingGrid");

    grid.classList.remove("hidden");

    grid.innerHTML =
      '<div class="loading-card"><span class="loader"></span> Loading food offers…</div>';

    try {
      liveListings = await fetchListings();

      $("#demoBanner").classList.toggle("hidden", Boolean(db));

      renderListings();

      const uniqueDonors = new Set(
        liveListings.map((item) => item.donor_id)
      ).size;

      $("#impactListings").textContent =
        String(liveListings.length).padStart(2, "0");

      $("#impactDonors").textContent =
        String(uniqueDonors).padStart(2, "0");

    } catch (error) {
      console.error("Could not load listings:", error);

      grid.innerHTML =
        '<div class="loading-card">We could not load community offers. Check your connection or Supabase setup and refresh.</div>';

      $("#listingCount").textContent = "Offers temporarily unavailable";

      $("#demoBanner").classList.toggle("hidden", Boolean(db));
    }
  }

  function beginDonation() {
    if (!currentUser) {
      openAuth("signup");

      setFormMessage(
        "#authMessage",
        "Create an account first, then you can publish a food offer."
      );

      return;
    }

    if (!canDonate()) {
      showToast(
        "Your account is set up to request food. Join as a donor or NGO to publish offers."
      );

      return;
    }

    setFormMessage("#donationMessage", "");

    const min = new Date(
      Date.now() - new Date().getTimezoneOffset() * 60000
    ).toISOString().slice(0, 16);

    $("#foodExpiry").min = min;

    openModal("donationModal");
  }

  function localDateTimeToIso(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return null;

    return date.toISOString();
  }

  async function handleDonationSubmit(event) {
    event.preventDefault();

    const submit = $("#donationSubmit");

    const expiresAt = localDateTimeToIso(
      $("#foodExpiry").value
    );

    if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) {
      setFormMessage(
        "#donationMessage",
        "Choose a future use-by / best-before date and time.",
        true
      );

      return;
    }

    const payload = {
      title: $("#foodTitle").value.trim(),
      food_type: $("#foodType").value,
      quantity: $("#foodQuantity").value.trim(),
      servings: $("#foodServings").value
        ? Number($("#foodServings").value)
        : null,
      pickup_area: $("#foodArea").value.trim(),
      pickup_window: $("#foodPickup").value.trim(),
      expires_at: expiresAt,
      description: $("#foodDescription").value.trim(),
      status: "available",
      private_contact: $("#foodContact").value.trim(),
      private_instructions: $("#foodInstructions").value.trim()
    };

    if (
      !payload.title ||
      !payload.quantity ||
      !payload.pickup_area ||
      !payload.pickup_window ||
      !payload.description
    ) {
      setFormMessage(
        "#donationMessage",
        "Please complete all required fields.",
        true
      );

      return;
    }

    submit.disabled = true;
    submit.textContent = "Publishing…";

    try {
      if (db) {
        const publicPayload = { ...payload };

        delete publicPayload.private_contact;
        delete publicPayload.private_instructions;

        const { data: created, error } = await db
          .from("food_listings")
          .insert({
            ...publicPayload,
            donor_id: currentUser.id
          })
          .select("id")
          .single();

        if (error) throw error;

        const { error: privateError } = await db
          .from("food_listing_private")
          .insert({
            listing_id: created.id,
            donor_id: currentUser.id,
            contact_method: payload.private_contact,
            pickup_instructions: payload.private_instructions || null
          });

        if (privateError) {
          await db
            .from("food_listings")
            .delete()
            .eq("id", created.id)
            .eq("donor_id", currentUser.id);

          throw privateError;
        }

      } else {
        const next = [
          {
            ...payload,
            id: `demo-${crypto.randomUUID()}`,
            donor_id: currentUser.id,
            created_at: new Date().toISOString()
          },
          ...demoListings()
        ];

        writeStore(STORAGE.listings, next);
      }

      $("#donationForm").reset();

      closeModal($("#donationModal"));

      showToast(
        "Your food offer has been published. Thank you for sharing!"
      );

      await loadListings();
      await openDashboard("donations");

    } catch (error) {
      console.error("Food offer publish failed:", error);

      setFormMessage(
        "#donationMessage",
        error.message || "The offer could not be published. Please try again.",
        true
      );

    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Publish food offer <span>↗</span>';
    }
  }

  async function beginClaim(listingId) {
    if (!currentUser) {
      openAuth("signup");

      setFormMessage(
        "#authMessage",
        "Create an account to request this food offer."
      );

      return;
    }

    if (!canClaim()) {
      showToast(
        "Your account is set up to donate food. Join as a recipient or NGO to request offers."
      );

      return;
    }

    const listing = liveListings.find(
      (item) => String(item.id) === String(listingId)
    );

    if (!listing) return;

    if (listing.donor_id === currentUser.id) {
      showToast("You cannot request your own food offer.");
      return;
    }

    $("#claimListingId").value = listingId;
    $("#claimTitle").textContent = `Request: ${listing.title}`;

    $("#claimSubtitle").textContent =
      `${listing.quantity} · ${listing.pickup_area} · ${listing.pickup_window}`;

    $("#claimMessage").value = "";

    setFormMessage("#claimMessageStatus", "");

    openModal("claimModal");
  }

  async function handleClaimSubmit(event) {
    event.preventDefault();

    const listingId = $("#claimListingId").value;
    const message = $("#claimMessage").value.trim();

    const submit = $("#claimSubmit");

    submit.disabled = true;
    submit.textContent = "Sending…";

    try {
      if (db) {
        const { data: existing, error: checkError } = await db
          .from("food_claims")
          .select("id,status")
          .eq("listing_id", listingId)
          .eq("claimant_id", currentUser.id)
          .in("status", ["pending", "approved"])
          .maybeSingle();

        if (checkError) throw checkError;

        if (existing) {
          throw new Error(
            "You already have an active request for this offer."
          );
        }

        const { error } = await db
          .from("food_claims")
          .insert({
            listing_id: listingId,
            claimant_id: currentUser.id,
            message,
            status: "pending"
          });

        if (error) throw error;

      } else {
        const claims = demoClaims();

        if (
          claims.some(
            (claim) =>
              claim.listing_id === listingId &&
              claim.claimant_id === currentUser.id &&
              ["pending", "approved"].includes(claim.status)
          )
        ) {
          throw new Error(
            "You already have an active request for this offer."
          );
        }

        claims.unshift({
          id: `claim-${crypto.randomUUID()}`,
          listing_id: listingId,
          claimant_id: currentUser.id,
          message,
          status: "pending",
          created_at: new Date().toISOString()
        });

        writeStore(STORAGE.claims, claims);
      }

      closeModal($("#claimModal"));

      showToast("Request sent. The donor will review it.");

      await openDashboard("requests");

    } catch (error) {
      setFormMessage(
        "#claimMessageStatus",
        error.message || "Could not send request. Please try again.",
        true
      );

    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Send request <span>↗</span>';
    }
  }

  async function getDashboardData(tab) {
    if (!db) {
      const listings = demoListings();
      const claims = demoClaims();

      if (tab === "donations") {
        return listings.filter(
          (item) => item.donor_id === currentUser.id
        );
      }

      if (tab === "requests") {
        return claims
          .filter((claim) => claim.claimant_id === currentUser.id)
          .map((claim) => {
            const listing = listings.find(
              (item) => item.id === claim.listing_id
            );

            return {
              ...claim,
              listing,
              privateDetails:
                claim.status === "approved" && listing
                  ? {
                      contact_method: listing.private_contact,
                      pickup_instructions: listing.private_instructions
                    }
                  : null
            };
          });
      }

      return claims
        .filter((claim) =>
          listings.some(
            (item) =>
              item.id === claim.listing_id &&
              item.donor_id === currentUser.id
          )
        )
        .map((claim) => ({
          ...claim,
          listing: listings.find(
            (item) => item.id === claim.listing_id
          )
        }));
    }

    if (tab === "donations") {
      const { data, error } = await db
        .from("food_listings")
        .select(
          "id,title,quantity,pickup_area,pickup_window,status,expires_at,created_at"
        )
        .eq("donor_id", currentUser.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      return data || [];
    }

    if (tab === "requests") {
      const { data, error } = await db
        .from("food_claims")
        .select(
          "id,listing_id,message,status,created_at,food_listings(title,pickup_area,pickup_window,status)"
        )
        .eq("claimant_id", currentUser.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      const rows = data || [];

      const approvedIds = rows
        .filter((item) => item.status === "approved")
        .map((item) => item.listing_id);

      let privateRows = [];

      if (approvedIds.length) {
        const { data: privateData, error: privateError } = await db
          .from("food_listing_private")
          .select("listing_id,contact_method,pickup_instructions")
          .in("listing_id", approvedIds);

        if (privateError) throw privateError;

        privateRows = privateData || [];
      }

      const privateByListing = new Map(
        privateRows.map((item) => [item.listing_id, item])
      );

      return rows.map((item) => ({
        ...item,
        listing: item.food_listings,
        privateDetails: privateByListing.get(item.listing_id) || null
      }));
    }

    const { data, error } = await db
      .from("food_claims")
      .select(
        "id,listing_id,claimant_id,message,status,created_at,food_listings!inner(title,donor_id,pickup_area)"
      )
      .eq("food_listings.donor_id", currentUser.id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return (data || []).map((item) => ({
      ...item,
      listing: item.food_listings
    }));
  }

  function renderDashboardItem(item, tab) {
    const title = tab === "donations"
      ? item.title
      : (item.listing?.title || "Food offer");

    const detail = tab === "donations"
      ? `${item.quantity || "Quantity not set"} · ${item.pickup_area || "Area not set"} · ${item.pickup_window || "Pickup time not set"}`
      : `${item.listing?.pickup_area || "Area details after approval"} · ${formatDate(item.created_at)}${item.message ? ` · “${item.message}”` : ""}`;

    const status = item.status;

    let actions = "";

    if (tab === "requests" && status === "approved" && item.privateDetails) {
      actions = `<div class="dashboard-item-actions">
        <span class="mini-action">
          Contact: ${escapeHtml(item.privateDetails.contact_method || "Not provided")}
        </span>
        ${item.privateDetails.pickup_instructions
          ? `<span class="mini-action">Pickup: ${escapeHtml(item.privateDetails.pickup_instructions)}</span>`
          : ""}
      </div>`;
    }

    if (
      tab === "donations" &&
      ["available", "reserved"].includes(status)
    ) {
      actions = `<div class="dashboard-item-actions">
        <button class="mini-action" data-complete-listing="${escapeHtml(item.id)}">
          Mark completed
        </button>
      </div>`;
    }

    if (tab === "incoming" && status === "pending") {
      actions = `<div class="dashboard-item-actions">
        <button class="mini-action" data-approve-claim="${escapeHtml(item.id)}">
          Approve
        </button>
        <button class="mini-action danger" data-reject-claim="${escapeHtml(item.id)}">
          Decline
        </button>
      </div>`;
    }

    return `<div class="dashboard-item">
      <div class="dashboard-item-main">
        <strong>${escapeHtml(title)}</strong>
        <small>${escapeHtml(detail)}</small>
        ${actions}
      </div>
      <span class="status-pill ${escapeHtml(status)}">${escapeHtml(status)}</span>
    </div>`;
  }

  async function renderDashboardTab(tab) {
    activeDashboardTab = tab;

    $$("[data-dashboard-tab]").forEach((button) => {
      button.classList.toggle(
        "active",
        button.dataset.dashboardTab === tab
      );
    });

    const content = $("#dashboardContent");

    content.innerHTML =
      '<div class="dashboard-empty"><span class="loader"></span> Loading activity…</div>';

    if (!currentUser) return;

    try {
      const data = await getDashboardData(tab);

      if (!data.length) {
        const message =
          tab === "donations"
            ? "You have not shared a food offer yet."
            : tab === "requests"
              ? "You have not requested any food offers yet."
              : "No one has requested your food offers yet.";

        content.innerHTML =
          `<div class="dashboard-empty">${escapeHtml(message)}</div>`;

      } else {
        content.innerHTML =
          `<div class="dashboard-list">${data.map((item) =>
            renderDashboardItem(item, tab)
          ).join("")}</div>`;

        content.querySelectorAll("[data-complete-listing]").forEach((button) => {
          button.addEventListener("click", () =>
            completeListing(button.dataset.completeListing)
          );
        });

        content.querySelectorAll("[data-approve-claim]").forEach((button) => {
          button.addEventListener("click", () =>
            updateClaim(button.dataset.approveClaim, "approved")
          );
        });

        content.querySelectorAll("[data-reject-claim]").forEach((button) => {
          button.addEventListener("click", () =>
            updateClaim(button.dataset.rejectClaim, "rejected")
          );
        });
      }

    } catch (error) {
      console.error("Dashboard load failed:", error);

      content.innerHTML =
        `<div class="dashboard-empty">Could not load this section: ${escapeHtml(error.message || "Please try again.")}</div>`;
    }
  }

  async function openDashboard(tab = "donations") {
    if (!currentUser) {
      openAuth("login");
      return;
    }

    $("#dashboardWelcome").textContent =
      `Hello, ${displayName()}. Here is your FoodShare activity.`;

    const incomingTab = $("[data-dashboard-tab='incoming']");
    const donationTab = $("[data-dashboard-tab='donations']");
    const requestsTab = $("[data-dashboard-tab='requests']");

    incomingTab.classList.toggle("hidden", !canDonate());
    donationTab.classList.toggle("hidden", !canDonate());
    requestsTab.classList.toggle("hidden", !canClaim());

    if (!canDonate() && tab === "donations") tab = "requests";
    if (!canClaim() && tab === "requests") tab = "donations";
    if (!canDonate() && tab === "incoming") tab = "requests";

    openModal("dashboardModal");

    await renderDashboardTab(tab);
  }

  async function completeListing(listingId) {
    try {
      if (db) {
        const { error } = await db
          .from("food_listings")
          .update({ status: "completed" })
          .eq("id", listingId)
          .eq("donor_id", currentUser.id);

        if (error) throw error;

      } else {
        const listings = demoListings().map((item) =>
          item.id === listingId
            ? { ...item, status: "completed" }
            : item
        );

        writeStore(STORAGE.listings, listings);
      }

      showToast("Food offer marked as completed.");

      await renderDashboardTab("donations");
      await loadListings();

    } catch (error) {
      showToast(error.message || "Could not update this offer.");
    }
  }

  async function updateClaim(claimId, status) {
    try {
      if (db) {
        if (status === "approved") {
          const { error } = await db.rpc(
            "approve_food_claim",
            { p_claim_id: claimId }
          );

          if (error) throw error;

        } else {
          const { error } = await db
            .from("food_claims")
            .update({ status: "rejected" })
            .eq("id", claimId);

          if (error) throw error;
        }

      } else {
        const claims = demoClaims().map((claim) =>
          claim.id === claimId
            ? { ...claim, status }
            : claim
        );

        writeStore(STORAGE.claims, claims);

        if (status === "approved") {
          const targetClaim = claims.find(
            (claim) => claim.id === claimId
          );

          writeStore(
            STORAGE.listings,
            demoListings().map((item) =>
              item.id === targetClaim?.listing_id
                ? { ...item, status: "reserved" }
                : item
            )
          );
        }
      }

      showToast(
        status === "approved"
          ? "Request approved. Coordinate the collection privately."
          : "Request declined."
      );

      await renderDashboardTab("incoming");
      await loadListings();

    } catch (error) {
      showToast(error.message || "Could not update this request.");
    }
  }

  // =====================================================
  // AUTHENTICATION
  // =====================================================

  async function handleAuthSubmit(event) {
    event.preventDefault();

    if (!db) {
      setFormMessage(
        "#authMessage",
        "Demo mode is active. Use “Explore with a demo account” below. Add Supabase keys to enable real accounts.",
        true
      );

      return;
    }

    const submit = $("#authSubmit");

    submit.disabled = true;

    submit.textContent = authMode === "signup"
      ? "Creating account…"
      : "Logging in…";

    const email = $("#authEmail").value.trim();
    const password = $("#authPassword").value;

    try {
      if (authMode === "signup") {
        const name = $("#authName").value.trim();
        const role = $("#authRole").value;
        const organization = $("#authOrg").value.trim();

        if (!name) {
          throw new Error("Please enter your name.");
        }

        if (role === "ngo" && !organization) {
          throw new Error("Please enter your organisation name.");
        }

        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: {
            // Permanent GitHub Pages confirmation destination.
            emailRedirectTo:
              "https://lenscircle.github.io/foodshare-project/",

            data: {
              full_name: name,
              role: role,
              organization_name: organization || null
            }
          }
        });

        if (error) throw error;

        if (!data.session) {
          setAuthMode("login");

          setFormMessage(
            "#authMessage",
            "Account created. Check your email for the confirmation link, then log in."
          );

          return;
        }

        currentUser = data.user;

        await loadProfile();

        closeModal($("#authModal"));
        updateHeaderAccount();

        showToast("Welcome to FoodShare. Your account is ready.");

      } else {
        const { data, error } = await db.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;

        currentUser = data.user;

        await loadProfile();

        closeModal($("#authModal"));
        updateHeaderAccount();

        showToast(`Welcome back, ${displayName()}.`);
      }

      await loadListings();

    } catch (error) {
      console.error("Authentication error:", error);

      setFormMessage(
        "#authMessage",
        error.message || "Authentication failed. Please try again.",
        true
      );

    } finally {
      submit.disabled = false;

      submit.innerHTML = authMode === "signup"
        ? 'Create my account <span>↗</span>'
        : 'Log in <span>↗</span>';
    }
  }

  async function signOut() {
    if (db) {
      const { error } = await db.auth.signOut();

      if (error) {
        showToast(error.message);
        return;
      }
    }

    currentUser = null;
    currentProfile = null;

    closeModal($("#dashboardModal"));

    updateHeaderAccount();

    await loadListings();

    showToast("You have logged out.");
  }

  function enterDemoAccount() {
    if (db) {
      setFormMessage(
        "#authMessage",
        "Demo account is available only before connecting Supabase. Create a real account to continue.",
        true
      );

      return;
    }

    currentUser = {
      id: "demo-local-member",
      email: "demo@foodshare.local",
      user_metadata: {
        full_name: "Demo Community Member",
        role: "ngo",
        organization_name: "FoodShare Demo Group"
      }
    };

    currentProfile = {
      id: currentUser.id,
      full_name: "Demo Community Member",
      role: "ngo",
      organization_name: "FoodShare Demo Group"
    };

    closeModal($("#authModal"));

    updateHeaderAccount();

    showToast("You are exploring FoodShare in demo mode.");

    renderListings();
  }

  // =====================================================
  // EVENT LISTENERS
  // =====================================================

  function setUpEvents() {
    $("#loginButton").addEventListener("click", () =>
      openAuth("login")
    );

    $("#signupButton").addEventListener("click", () =>
      openAuth("signup")
    );

    $("#heroDonateButton").addEventListener("click", beginDonation);
    $("#filterShareButton").addEventListener("click", beginDonation);

    $("#closingJoinButton").addEventListener("click", () =>
      currentUser ? openDashboard() : openAuth("signup")
    );

    $("#accountButton").addEventListener("click", () =>
      openDashboard()
    );

    $("#donationForm").addEventListener(
      "submit",
      handleDonationSubmit
    );

    $("#claimForm").addEventListener(
      "submit",
      handleClaimSubmit
    );

    $("#authForm").addEventListener(
      "submit",
      handleAuthSubmit
    );

    $("#demoLoginButton").addEventListener(
      "click",
      enterDemoAccount
    );

    $("#signoutButton").addEventListener(
      "click",
      signOut
    );

    $("#authRole").addEventListener("change", () => {
      $("#orgField").classList.toggle(
        "hidden",
        $("#authRole").value !== "ngo"
      );
    });

    $$("[data-auth-mode]").forEach((button) => {
      button.addEventListener("click", () =>
        setAuthMode(button.dataset.authMode)
      );
    });

    $$("[data-dashboard-tab]").forEach((button) => {
      button.addEventListener("click", () =>
        renderDashboardTab(button.dataset.dashboardTab)
      );
    });

    $$("[data-close-modal]").forEach((button) => {
      button.addEventListener("click", () =>
        closeModal(button.closest(".modal-backdrop"))
      );
    });

    $$(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (event) => {
        if (event.target === backdrop) {
          closeModal(backdrop);
        }
      });
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        $$(".modal-backdrop:not(.hidden)").forEach(closeModal);
      }
    });

    ["#searchInput", "#typeFilter", "#sortFilter"].forEach(
      (selector) => {
        $(selector).addEventListener(
          selector === "#searchInput" ? "input" : "change",
          renderListings
        );
      }
    );

    $("#clearFiltersButton").addEventListener("click", () => {
      $("#searchInput").value = "";
      $("#typeFilter").value = "all";
      $("#sortFilter").value = "newest";

      renderListings();
    });

    $("#mobileMenuToggle").addEventListener("click", () => {
      const nav = $("#mainNav");

      nav.classList.toggle("open");

      $("#mobileMenuToggle").setAttribute(
        "aria-expanded",
        String(nav.classList.contains("open"))
      );
    });

    $$("#mainNav a").forEach((link) => {
      link.addEventListener("click", () => {
        $("#mainNav").classList.remove("open");

        $("#mobileMenuToggle").setAttribute(
          "aria-expanded",
          "false"
        );
      });
    });
  }

  // =====================================================
  // APPLICATION INITIALIZATION
  // =====================================================

  async function init() {
    $("#currentYear").textContent = new Date().getFullYear();

    if (!db) {
      seedDemoData();

      $("#demoBanner").classList.remove("hidden");

    } else {
      await refreshSession();

      db.auth.onAuthStateChange((_event, session) => {
        currentUser = session?.user || null;

        updateHeaderAccount();

        window.setTimeout(async () => {
          await loadProfile();

          updateHeaderAccount();

          await loadListings();
        }, 0);
      });
    }

    updateHeaderAccount();

    setUpEvents();

    await loadListings();
  }

  document.addEventListener("DOMContentLoaded", init);

})();
