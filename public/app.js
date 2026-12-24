(function () {
  const routes = {
    overview: "business_overview_dashboard",
    "business-profile": "business_profile_overview",
    reviews: "all_reviews",
    responses: "review_detail_response",
    "collect-reviews": "review_collection_overview",
    analytics: "analytics_overview",
    customers: "customer_feedback_issue_tracking",
    competitors: "competitor_overview",
    tools: "reputation_tools_overview",
    automation: "automation_rules",
    team: "team_management",
    billing: "subscription_billing",
    settings: "workspace_settings",
    account: "workspace_settings",
    help: "help_support",
    signout: "business_login",
    branding: "edit_business_information",
    verification: "business_ownership_verification",
    preview: "business_profile_overview",
    history: "review_collection_overview",
    "invitation-history": "review_collection_overview",
    "rating-trends": "analytics_overview",
    "location-analytics": "analytics_overview",
    "reports-centre": "analytics_overview",
    "social-cards": "reputation_tools_overview",
    "trust-badges": "reputation_tools_overview",
  };

  const pageAliases = {
    resetpassword: "reset_password",
    writeareview: "write_a_review",
    businessoverviewdashboard: "business_overview_dashboard",
    businessprofileoverview: "business_profile_overview",
    editbusinessinformation: "edit_business_information",
    businesslocationsoverview: "business_locations_overview",
    allreviews: "all_reviews",
    reviewdetailpage: "review_detail_response",
    reviewcollectionoverview: "review_collection_overview",
    qrcodegenerator: "qr_code_generator",
    invitationcomposer: "send_review_invitations",
    analyticsoverview: "analytics_overview",
    sentimentanalysis: "sentiment_analysis",
    customerfeedbackoverview: "customer_feedback_issue_tracking",
    issueresolutiondetails: "issue_resolution_details",
    competitoroverview: "competitor_overview",
    competitorcomparison: "competitor_comparison",
    competitorsentimentanalysis: "competitor_sentiment_benchmark",
    reputationtoolsoverview: "reputation_tools_overview",
    widgetcustomisation: "website_widget_customisation",
    automationworkflows: "automation_rules",
    teammanagement: "team_management",
    subscriptionbilling: "subscription_billing",
    businesslogin: "business_login",
    businesssignup: "business_signup",
    businesssearchclaim: "find_claim_business",
    businessownershipverification: "business_ownership_verification",
    initialsetupchecklist: "initial_business_setup_checklist",
    workspacesettings: "workspace_settings",
    helpsupport: "help_support",
    notificationcenter: "notifications_activity",
  };

  const pagePath = location.pathname.split("/").pop().replace(/\.html$/, "");
  const page = pagePath === "write-a-review" ? "write_a_review" : pagePath;
  const anchors = new Set(
    Array.from(document.querySelectorAll("[id]"), (element) => element.id),
  );

  function routeFor(key) {
    const slug = routes[key];
    return slug ? `/screens/${slug}.html` : null;
  }

  document.querySelectorAll("a[href]").forEach((link) => {
    const href = link.getAttribute("href");
    if (!href || href.startsWith("mailto:") || href.startsWith("tel:")) return;

    if (href.startsWith("#")) {
      const key = href.slice(1);
      if (key === "forgot-password" || key === "privacy" || key === "terms" || key === "status") {
        return;
      }
      if (anchors.has(key)) return;
      const destination = routeFor(key);
      if (destination) link.href = destination;
      return;
    }

    if (/^(?:https?:)?\/\//i.test(href)) return;
    const target = href.split(/[?#]/, 1)[0].split("/").pop();
    const normalized = target.replace(/\.html$/i, "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const slug = pageAliases[normalized];
    if (slug) {
      const suffix = href.match(/[?#].*$/)?.[0] || "";
      link.href = `/screens/${slug}.html${suffix}`;
    }
  });

  const toast = document.createElement("div");
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  Object.assign(toast.style, {
    position: "fixed",
    right: "20px",
    bottom: "20px",
    zIndex: "1000",
    maxWidth: "min(420px, calc(100vw - 40px))",
    padding: "12px 16px",
    borderRadius: "6px",
    background: "#192D59",
    color: "#fff",
    font: "500 13px Inter, sans-serif",
    boxShadow: "0 8px 24px rgba(25,36,58,.18)",
    opacity: "0",
    transform: "translateY(6px)",
    transition: "opacity 120ms ease-out, transform 120ms ease-out",
    pointerEvents: "none",
  });
  document.body.append(toast);
  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.style.opacity = "1";
    toast.style.transform = "translateY(0)";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(6px)";
    }, 2800);
  }

  function showDialog(title, body) {
    const backdrop = document.createElement("div");
    backdrop.setAttribute("role", "presentation");
    Object.assign(backdrop.style, {
      position: "fixed",
      inset: "0",
      zIndex: "1001",
      display: "grid",
      placeItems: "center",
      padding: "20px",
      background: "rgba(25,45,89,.38)",
    });

    const dialog = document.createElement("section");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-labelledby", "verity-dialog-title");
    Object.assign(dialog.style, {
      width: "min(440px, 100%)",
      padding: "24px",
      border: "1px solid #E3E8F2",
      borderRadius: "8px",
      background: "#fff",
      color: "#19243A",
      font: "14px/1.5 Inter, sans-serif",
      boxShadow: "0 8px 24px rgba(25,36,58,.18)",
    });

    const heading = document.createElement("h2");
    heading.id = "verity-dialog-title";
    heading.textContent = title;
    Object.assign(heading.style, { margin: "0 0 12px", fontSize: "18px" });
    const content = document.createElement("div");
    content.append(body);
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    Object.assign(close.style, {
      marginTop: "20px",
      padding: "8px 14px",
      border: "0",
      borderRadius: "5px",
      background: "#2457D6",
      color: "#fff",
      font: "500 13px Inter, sans-serif",
      cursor: "pointer",
    });
    const dismiss = () => backdrop.remove();
    close.addEventListener("click", dismiss);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) dismiss();
    });
    dialog.append(heading, content, close);
    backdrop.append(dialog);
    document.body.append(backdrop);
    close.focus();
  }

  function openPasswordDialog() {
    const form = document.createElement("form");
    const label = document.createElement("label");
    label.textContent = "Work email";
    label.htmlFor = "reset-email";
    const input = document.createElement("input");
    input.id = "reset-email";
    input.type = "email";
    input.required = true;
    input.autocomplete = "email";
    input.placeholder = "you@company.com";
    Object.assign(input.style, {
      display: "block",
      boxSizing: "border-box",
      width: "100%",
      marginTop: "6px",
      padding: "9px 10px",
      border: "1px solid #CBD5E6",
      borderRadius: "5px",
      font: "14px Inter, sans-serif",
    });
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Send reset instructions";
    Object.assign(submit.style, {
      marginTop: "14px",
      padding: "9px 12px",
      border: "0",
      borderRadius: "5px",
      background: "#2457D6",
      color: "#fff",
      font: "500 13px Inter, sans-serif",
      cursor: "pointer",
    });
    form.append(label, input, submit);
    showDialog("Reset your password", form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!input.reportValidity()) return;
      submit.disabled = true;
      try {
        await authRequest("request-password-reset", {
          email: input.value.trim(),
          redirectTo: `${location.origin}/screens/reset_password.html`,
        });
        form.replaceChildren(
          Object.assign(document.createElement("p"), {
            textContent: "If that account exists, password reset instructions have been sent.",
          }),
        );
      } catch (error) {
        showToast(error.message);
        submit.disabled = false;
      }
    });
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href^='#']");
    if (link) {
      const key = link.getAttribute("href").slice(1);
      if (key === "forgot-password") {
        event.preventDefault();
        openPasswordDialog();
        return;
      }
      if (["privacy", "terms", "status"].includes(key)) {
        event.preventDefault();
        if (key === "status") {
          void fetch("/api/health")
            .then((response) => response.json().catch(() => ({ status: "unavailable" })))
            .then((health) => showDialog(
              "System status",
              document.createTextNode(health.status === "ok"
                ? "Database and application API services are operating normally."
                : "Application status is currently unavailable."),
            ))
            .catch(() => showDialog("System status", document.createTextNode("Application status could not be checked.")));
          return;
        }
        const info = key === "privacy"
          ? "Verity handles account, workspace and review data for the purposes shown in the portal. Do not submit sensitive documents unless requested for verification."
          : "Use this portal only for lawful business operations. Workspace owners are responsible for customer communications and for obtaining appropriate consent.";
        showDialog(link.textContent.trim() || "Verity information", document.createTextNode(info));
        return;
      }
    }

  });

  document.addEventListener("input", (event) => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== "search") return;
    const query = input.value.trim().toLowerCase();
    const candidates = document.querySelectorAll(
      "tbody tr, [data-searchable], #company-results > *, #preview-cards > *",
    );
    candidates.forEach((candidate) => {
      candidate.hidden = Boolean(query) && !candidate.textContent.toLowerCase().includes(query);
    });
  });

  const publicPages = new Set(["business_login", "business_signup", "reset_password", "write_a_review"]);
  const authPages = new Set(["business_login", "business_signup", "reset_password"]);

  async function apiRequest(url, options = {}) {
    const activeWorkspaceId = localStorage.getItem("verity.activeWorkspaceId");
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
        ...(activeWorkspaceId ? { "X-Workspace-Id": activeWorkspaceId } : {}),
      },
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = result.error || result.message || result.error_description;
      throw new Error(
        result.code === "INVALID_EMAIL_OR_PASSWORD"
          ? "Incorrect email or password."
          : message || `Request failed (${response.status}).`,
      );
    }
    return result;
  }

  function workspaceApiPath(resource, suffix = "") {
    const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
    if (!workspaceId) throw new Error("Select a business workspace to continue.");
    return `/api/workspaces/${encodeURIComponent(workspaceId)}/${resource}${suffix}`;
  }

  function setText(selector, value) {
    const element = document.querySelector(selector);
    if (element) element.textContent = value;
  }

  function appendEmptyRow(tbody, columns, message) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = columns;
    cell.className = "px-4 py-8 text-center text-sm text-secondary-text";
    cell.textContent = message;
    row.append(cell);
    tbody.replaceChildren(row);
  }

  function showWorkspaceError(error) {
    let status = document.getElementById("workspace-data-status");
    if (!status) {
      status = document.createElement("p");
      status.id = "workspace-data-status";
      status.setAttribute("role", "alert");
      status.className = "mx-4 rounded border border-negative/30 bg-negative-light px-4 py-3 text-sm text-negative-text sm:mx-6 lg:mx-8";
      document.querySelector("main")?.prepend(status);
    }
    status.textContent = `Workspace data could not be loaded: ${error.message}`;
  }

  function clearWorkspaceError() {
    document.getElementById("workspace-data-status")?.remove();
  }

  function rangeDates(range) {
    const end = new Date();
    const start = new Date(end);
    if (range === "ytd") start.setMonth(0, 1);
    else start.setDate(start.getDate() - (range === "90d" ? 90 : range === "6m" ? 183 : 30));
    return { from: start.toISOString(), to: end.toISOString() };
  }

  async function loadDashboardMetrics(range = "30d") {
    const dates = rangeDates(range);
    const params = new URLSearchParams(dates);
    const result = await apiRequest(`${workspaceApiPath("dashboard")}?${params}`);
    const metrics = result.metrics;
    const rating = metrics.averageRating === null ? "—" : metrics.averageRating.toFixed(1);
    setText("#kpi-rating", `${rating} / 5`);
    setText("#kpi-total", metrics.totalReviews.toLocaleString());
    setText("#kpi-new", metrics.rangeReviews.toLocaleString());
    setText("#kpi-volume", metrics.rangeReviews.toLocaleString());
    setText("#kpi-rate", `${metrics.responseRate}%`);
    setText("#kpi-pending", metrics.unansweredReviews.toLocaleString());
    setText("#kpi-verified", metrics.publishedRangeReviews
      ? `${Math.round(metrics.verifiedReviews / metrics.publishedRangeReviews * 100)}%`
      : "0%");
    const workspaceName = result.workspace.name;
    const workspaceCaption = document.getElementById("dashboard-workspace-caption");
    if (workspaceCaption) {
      workspaceCaption.textContent = `${workspaceName} · Reputation performance & customer trust summary`;
    }
    document.querySelectorAll("#workspace-name, [data-business-name]").forEach((element) => {
      element.textContent = workspaceName;
    });
    const workspaceLabel = document.querySelector("#workspace-btn p:first-of-type");
    if (workspaceLabel) workspaceLabel.textContent = workspaceName;
    document.querySelectorAll("#workspace-menu [data-workspace]").forEach((element) => {
      if (element.dataset.workspace.startsWith(`${workspaceName}|`)) {
        element.setAttribute("aria-current", "true");
      }
    });
    document.querySelectorAll("main [data-demo-data]").forEach((element) => element.remove());
    const verifiedKpi = document.getElementById("kpi-verified");
    if (verifiedKpi) verifiedKpi.textContent = metrics.publishedRangeReviews
      ? `${Math.round(metrics.verifiedReviews / metrics.publishedRangeReviews * 100)}%`
      : "0%";
    setText("#kpi-response", `${metrics.responseRate}%`);
    renderDashboardBreakdowns(result);
    const ratingDelta = document.getElementById("kpi-rating-delta");
    if (ratingDelta) ratingDelta.textContent = "Selected period";
    return result;
  }

  async function loadDashboardReviews() {
    const tbody = document.getElementById("dashboard-reviews-tbody");
    if (!tbody) return;
    tbody.hidden = false;
    appendEmptyRow(tbody, 5, "Loading recent reviews…");
    try {
      const { reviews } = await apiRequest(`${workspaceApiPath("reviews")}?page=1&pageSize=5`);
      if (!reviews.length) {
        appendEmptyRow(tbody, 5, "No reviews have been received yet.");
        return;
      }
      tbody.replaceChildren(...reviews.map((review) => {
        const row = document.createElement("tr");
        row.className = "hover:bg-surface-hover";
        const customer = document.createElement("td");
        customer.className = "px-4 py-3.5 text-sm text-on-surface";
        customer.textContent = review.customer_name || "Customer";
        const score = document.createElement("td");
        score.className = "px-4 py-3.5 text-sm tabular-nums text-on-surface";
        score.textContent = `${Number(review.rating).toFixed(1)} / 5`;
        const body = document.createElement("td");
        body.className = "px-4 py-3.5 text-sm text-secondary-text";
        body.textContent = review.title || review.body || "Review";
        const status = document.createElement("td");
        status.className = "px-4 py-3.5 text-sm text-secondary-text";
        status.textContent = review.status === "pending" ? "Awaiting review" : review.has_response ? "Responded" : "Needs response";
        const action = document.createElement("td");
        action.className = "px-4 py-3.5 text-right";
        const link = document.createElement("a");
        link.className = "font-label text-label-md text-primary";
        link.href = `/screens/review_detail_response.html?reviewId=${encodeURIComponent(review.id)}`;
        link.textContent = "Open";
        action.append(link);
        row.append(customer, score, body, status, action);
        return row;
      }));
    } catch (error) {
      appendEmptyRow(tbody, 5, "Recent reviews could not be loaded.");
      showWorkspaceError(error);
    }
  }

  async function loadWorkspaceNavigationCounts(workspaceId) {
    const result = await apiRequest(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/reviews?page=1&pageSize=1`,
    );
    setText("#nav-review-count", Number(result.summary?.total || 0).toLocaleString());
    setText("#nav-response-count", Number(result.summary?.awaiting_response || 0).toLocaleString());
  }

  function reviewFilterParams() {
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    const search = document.getElementById("review-search")?.value.trim();
    const rating = document.getElementById("filter-rating")?.value;
    const status = document.getElementById("filter-status")?.value;
    if (search) params.set("q", search);
    if (rating && rating !== "all") params.set("rating", rating);
    if (status && status !== "all") params.set("status", status);
    const category = document.getElementById("filter-category")?.value;
    if (category && category !== "all") params.set("category", category);
    const activeTab = document.querySelector(".rev-tab.border-primary")?.dataset.tab || "all";
    if (activeTab === "verified") params.set("verified", "true");
    if (activeTab === "unverified") params.set("verified", "false");
    if (activeTab === "positive") params.set("minRating", "4");
    if (activeTab === "critical") params.set("maxRating", "2");
    if (activeTab === "unanswered") params.set("status", "awaiting_response");
    if (activeTab === "reported") params.set("status", "reported");
    return params;
  }

  function renderReviewRows(tbody, reviews) {
    if (!reviews.length) {
      appendEmptyRow(tbody, 7, "No reviews match these filters.");
      return;
    }
    const rows = reviews.map((review) => {
      const row = document.createElement("tr");
      row.className = "review-row hover:bg-surface-hover";
      row.dataset.verified = String(review.is_verified);
      row.dataset.rating = String(review.rating);
      row.dataset.status = review.status === "pending" ? "pending_moderation"
        : review.has_response ? "responded" : "awaiting_response";
      row.dataset.category = review.category || "";
      row.dataset.reported = String(review.is_reported);
      row.dataset.unread = String(review.is_unread);
      const customer = document.createElement("td");
      customer.className = "px-4 py-3.5 align-top";
      const name = document.createElement("p");
      name.className = "font-label text-label-lg text-on-surface";
      name.textContent = review.customer_name || "Customer";
      const source = document.createElement("p");
      source.className = "font-label text-label-sm text-secondary-text";
      source.textContent = review.product_name || review.service_name || review.category || review.source || "Verity";
      customer.append(name, source);

      const rating = document.createElement("td");
      rating.className = "px-4 py-3.5 align-top tabular-nums";
      rating.textContent = `${Number(review.rating).toFixed(1)} / 5`;

      const content = document.createElement("td");
      content.className = "px-4 py-3.5 align-top max-w-md";
      const title = document.createElement("p");
      title.className = "font-label text-label-md text-on-surface";
      title.textContent = review.title || "Customer review";
      const body = document.createElement("p");
      body.className = "font-body text-body-sm text-secondary-text mt-0.5";
      body.textContent = review.body || "";
      content.append(title, body);
      if (review.tags?.length) {
        const tags = document.createElement("p");
        tags.className = "mt-1 text-xs text-secondary-text";
        tags.textContent = `Tags: ${review.tags.join(", ")}`;
        content.append(tags);
      }

      const verification = document.createElement("td");
      verification.className = "px-4 py-3.5 align-top";
      verification.textContent = review.purchase_verification_method === "merchant_order_match"
        ? "Merchant-confirmed"
        : review.purchase_verification_method === "independent"
          ? "Independently verified"
          : review.is_verified ? "Verified (method not recorded)" : "Unverified";

      const date = document.createElement("td");
      date.className = "px-4 py-3.5 align-top tabular-nums";
      date.textContent = new Date(review.created_at).toLocaleDateString();

      const status = document.createElement("td");
      status.className = "px-4 py-3.5 align-top";
      status.textContent = review.status === "pending" ? "Awaiting moderation"
        : review.is_reported ? "Reported"
          : review.has_response ? "Responded" : "Awaiting response";

      const action = document.createElement("td");
      action.className = "px-4 py-3.5 align-top text-right";
      const link = document.createElement("a");
      link.className = "font-label text-label-md text-primary hover:text-primary-hover";
      link.href = `/screens/review_detail_response.html?reviewId=${encodeURIComponent(review.id)}`;
      link.textContent = review.has_response ? "Open" : "Reply";
      action.append(link);
      row.append(customer, rating, content, verification, date, status, action);
      return row;
    });
    tbody.replaceChildren(...rows);
  }

  let reviewLoadTimer;
  let reviewPage = 1;
  let reviewSort = "date";
  let reviewDirection = "desc";
  async function loadReviews() {
    const tbody = document.getElementById("reviews-tbody");
    if (!tbody) return;
    tbody.hidden = false;
    const params = reviewFilterParams();
    params.set("page", String(reviewPage));
    params.set("pageSize", "25");
    params.set("sort", reviewSort);
    params.set("direction", reviewDirection);
    tbody.setAttribute("aria-busy", "true");
    appendEmptyRow(tbody, 7, "Loading reviews…");
    try {
      const result = await apiRequest(`${workspaceApiPath("reviews")}?${params}`);
      renderReviewRows(tbody, result.reviews);
      const summary = result.summary || {};
      setText("#reviews-stat-total", Number(summary.total || 0).toLocaleString());
      setText("#reviews-stat-rating", summary.average_rating === null || summary.average_rating === undefined
        ? "—" : Number(summary.average_rating).toFixed(1));
      setText("#reviews-stat-awaiting", Number(summary.awaiting_response || 0).toLocaleString());
      setText("#reviews-stat-verified", Number(summary.verified || 0).toLocaleString());
      setText("#reviews-tab-unanswered-count", String(summary.awaiting_response || 0));
      setText("#reviews-tab-reported-count", String(summary.reported || 0));
      const pageCount = document.getElementById("review-page-count");
      if (pageCount) pageCount.textContent = result.total
        ? `Page ${result.page} of ${result.totalPages} · ${result.total} reviews`
        : "0 reviews";
      let pager = document.getElementById("review-pagination");
      if (!pager) {
        pager = document.createElement("nav");
        pager.id = "review-pagination";
        pager.className = "flex items-center justify-between border-t border-border px-4 py-3";
        pager.setAttribute("aria-label", "Review pages");
        document.querySelector("#reviews-tbody")?.closest("table")?.parentElement?.after(pager);
      }
      pager.replaceChildren();
      const previous = document.createElement("button");
      previous.type = "button";
      previous.className = "rounded border border-border px-3 py-1.5 text-sm disabled:opacity-50";
      previous.textContent = "Previous";
      previous.disabled = result.page <= 1;
      previous.addEventListener("click", () => {
        reviewPage = Math.max(1, reviewPage - 1);
        void loadReviews();
      });
      const next = document.createElement("button");
      next.type = "button";
      next.className = previous.className;
      next.textContent = "Next";
      next.disabled = result.page >= result.totalPages;
      next.addEventListener("click", () => {
        reviewPage += 1;
        void loadReviews();
      });
      pager.append(previous, next);
      clearWorkspaceError();
    } catch (error) {
      appendEmptyRow(tbody, 7, "Reviews could not be loaded.");
      showWorkspaceError(error);
    } finally {
      tbody.removeAttribute("aria-busy");
    }
  }

  async function loadReviewQuestions(workspaceId) {
    const container = document.getElementById("review-questions-list");
    if (!container) return;
    container.replaceChildren(Object.assign(document.createElement("p"), {
      className: "rounded border border-border bg-surface p-5 text-sm text-secondary-text",
      textContent: "Loading customer questions…",
    }));
    try {
      const query = document.getElementById("question-search")?.value.trim();
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      const { questions } = await apiRequest(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/questions${params.size ? `?${params}` : ""}`,
      );
      if (!questions.length) {
        container.replaceChildren(Object.assign(document.createElement("p"), {
          className: "rounded border border-border bg-surface p-5 text-sm text-secondary-text",
          textContent: "No customer questions have been received yet.",
        }));
        return;
      }
      container.replaceChildren(...questions.map((question) => {
        const card = document.createElement("article");
        card.className = "rounded border border-border bg-surface p-5 flex flex-col gap-3";
        const prompt = document.createElement("p");
        prompt.className = "font-body text-body-md text-on-surface";
        prompt.textContent = question.question;
        const state = document.createElement("p");
        state.className = "text-xs uppercase tracking-wide text-secondary-text";
        state.textContent = `${question.status.replaceAll("_", " ")} · ${new Date(question.created_at).toLocaleString()}`;
        const editor = document.createElement("textarea");
        editor.rows = 3;
        editor.maxLength = 5000;
        editor.className = "w-full rounded border border-border bg-surface p-3 text-sm text-on-surface";
        editor.placeholder = "Write an accurate answer for the public profile…";
        editor.value = question.answer || "";
        const actions = document.createElement("div");
        actions.className = "flex flex-wrap gap-2";
        const saveDraft = document.createElement("button");
        saveDraft.type = "button";
        saveDraft.className = "rounded border border-border px-3 py-2 text-sm text-on-surface";
        saveDraft.textContent = "Save draft";
        const publish = document.createElement("button");
        publish.type = "button";
        publish.className = "rounded bg-primary px-3 py-2 text-sm text-on-primary";
        publish.textContent = "Publish answer";
        const historyButton = document.createElement("button");
        historyButton.type = "button";
        historyButton.className = "rounded border border-border px-3 py-2 text-sm text-on-surface";
        historyButton.textContent = "View answer history";
        const history = document.createElement("div");
        history.className = "hidden flex-col gap-2 text-sm text-secondary-text";
        historyButton.addEventListener("click", async () => {
          if (!history.classList.contains("hidden")) {
            history.classList.add("hidden");
            return;
          }
          history.classList.remove("hidden");
          history.style.display = "flex";
          history.replaceChildren(Object.assign(document.createElement("p"), {
            textContent: "Loading answer history…",
          }));
          try {
            const result = await apiRequest(
              `/api/workspaces/${encodeURIComponent(workspaceId)}/questions/${encodeURIComponent(question.id)}/answers`,
            );
            const entries = [
              ...(result.answers || []).map((answer) => ({ ...answer, recorded_at: answer.updated_at })),
              ...(result.history || []),
            ].sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime());
            history.replaceChildren(...(entries.length ? entries.map((entry) => {
              const item = document.createElement("p");
              item.className = "rounded bg-surface-subtle p-2 whitespace-pre-wrap";
              item.textContent = `${entry.status} · ${new Date(entry.recorded_at).toLocaleString()}: ${entry.body}`;
              return item;
            }) : [Object.assign(document.createElement("p"), { textContent: "No answer history yet." })]));
          } catch (error) {
            history.replaceChildren(Object.assign(document.createElement("p"), {
              className: "text-negative-text",
              textContent: `Answer history could not be loaded: ${error.message}`,
            }));
          }
        });
        const save = async (statusValue) => {
          const text = editor.value.trim();
          if (!text) return showToast("Write an answer before saving.");
          const base = `/api/workspaces/${encodeURIComponent(workspaceId)}/questions/${encodeURIComponent(question.id)}/answers`;
          const url = question.answer_id ? `${base}/${encodeURIComponent(question.answer_id)}` : base;
          try {
            await apiRequest(url, {
              method: question.answer_id ? "PATCH" : "POST",
              body: JSON.stringify({ body: text, status: statusValue }),
            });
            await loadReviewQuestions(workspaceId);
            showToast(statusValue === "published" ? "Answer published to the public profile API." : "Answer draft saved.");
          } catch (error) {
            showToast(error.message);
          }
        };
        saveDraft.addEventListener("click", () => void save("draft"));
        publish.addEventListener("click", () => void save("published"));
        actions.append(saveDraft, publish, historyButton);
        card.append(prompt, state, editor, actions, history);
        return card;
      }));
    } catch (error) {
      container.replaceChildren(Object.assign(document.createElement("p"), {
        className: "rounded border border-negative bg-negative-light p-5 text-sm text-negative-text",
        textContent: `Customer questions could not be loaded: ${error.message}`,
      }));
    }
  }

  function scheduleReviewReload() {
    clearTimeout(reviewLoadTimer);
    reviewPage = 1;
    reviewLoadTimer = setTimeout(() => void loadReviews(), 180);
  }

  async function loadCompetitors() {
    const tbody = document.getElementById("competitor-tbody");
    if (!tbody) return;
    try {
      const { competitors } = await apiRequest(workspaceApiPath("competitors"));
      tbody.replaceChildren();
      if (!competitors.length) {
        appendEmptyRow(tbody, 3, "No competitors are tracked yet. Add a competitor to begin.");
        return;
      }
      tbody.replaceChildren(...competitors.map((competitor) => {
        const row = document.createElement("tr");
        row.className = "hover:bg-surface-hover";
        const name = document.createElement("td");
        name.className = "px-4 py-3.5 font-label text-label-lg text-on-surface";
        name.textContent = competitor.name;
        const website = document.createElement("td");
        website.className = "px-4 py-3.5 text-right text-secondary-text";
        website.textContent = competitor.website || "—";
        const availability = document.createElement("td");
        availability.className = "px-4 py-3.5 text-right text-secondary-text";
        availability.textContent = "Performance metrics unavailable";
        row.append(name, website, availability);
        return row;
      }));
    } catch (error) {
      tbody.replaceChildren();
      appendEmptyRow(tbody, 6, "Competitor data could not be loaded.");
      showWorkspaceError(error);
    }
  }

  async function loadTeamMembers(workspaceId) {
    const tbody = document.querySelector("main table tbody");
    if (!tbody || page !== "team_management") return;
    const count = document.getElementById("team-member-count");
    try {
      const { members } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/members`);
      if (count) count.textContent = `${members.length} workspace member${members.length === 1 ? "" : "s"}`;
      if (!members.length) {
        appendEmptyRow(tbody, 4, "No workspace members are available.");
        return;
      }
      tbody.replaceChildren(...members.map((member) => {
        const row = document.createElement("tr");
        row.className = "hover:bg-surface-hover";
        const identity = document.createElement("td");
        identity.className = "px-4 py-3.5";
        const user = document.createElement("p");
        user.className = "font-label text-label-lg text-on-surface";
        user.textContent = member.user_id === window.veritySession?.user?.id ? "You" : member.user_id;
        const email = document.createElement("p");
        email.className = "font-mono text-mono-sm text-secondary-text";
        email.textContent = member.user_id;
        identity.append(user, email);
        const role = document.createElement("td");
        role.className = "px-4 py-3.5";
        role.textContent = member.role.replaceAll("_", " ");
        const branch = document.createElement("td");
        branch.className = "px-4 py-3.5";
        branch.textContent = "Workspace-wide";
        const state = document.createElement("td");
        state.className = "px-4 py-3.5";
        state.textContent = member.status;
        row.append(identity, role, branch, state);
        return row;
      }));
    } catch (error) {
      if (count) count.textContent = "Member count unavailable";
      appendEmptyRow(tbody, 4, "Team members could not be loaded.");
      showWorkspaceError(error);
    }
  }

  async function loadWorkspaceNotifications(workspaceId) {
    const { notifications } = await apiRequest(
      `/api/workspaces/${encodeURIComponent(workspaceId)}/notifications`,
    );
    const unreadCount = notifications.filter((item) => item.status !== "read").length;
    document.querySelectorAll('[aria-label="Unread notifications"]').forEach((badge) => {
      badge.hidden = unreadCount === 0;
    });
    const feed = document.getElementById("notification-feed");
    const dashboardList = document.getElementById("dashboard-notification-list");
    if (feed) {
      const render = () => {
        const categoryFor = (category) => category === "review_dispute" ? "moderation"
          : ["business_review", "customer_issue", "review_response"].includes(category) ? "critical" : "system";
        const filtered = notifications.filter((item) =>
          notificationFeedFilter === "all" || categoryFor(item.category) === notificationFeedFilter);
        feed.replaceChildren(...(filtered.length ? filtered.map((item) => {
          const article = document.createElement("article");
          article.dataset.notifItem = "";
          article.dataset.cat = categoryFor(item.category);
          article.className = `p-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between${item.status === "read" ? "" : " bg-surface-subtle"}`;
          const content = document.createElement("div");
          content.className = "min-w-0";
          const title = document.createElement("h3");
          title.className = "font-headline text-headline-sm text-on-surface";
          title.textContent = item.title;
          const body = document.createElement("p");
          body.className = "mt-1 text-sm text-secondary-text";
          body.textContent = item.body;
          const time = document.createElement("p");
          time.className = "mt-1 text-xs text-secondary-text";
          time.textContent = new Date(item.created_at).toLocaleString();
          content.append(title, body, time);
          article.append(content);
          if (item.href) {
            const link = document.createElement("a");
            link.href = safeNotificationHref(item.href);
            link.dataset.notificationId = String(item.id);
            link.className = "self-start rounded border border-border px-3 py-1.5 text-sm text-primary";
            link.textContent = "Open";
            article.append(link);
          }
          return article;
        }) : [Object.assign(document.createElement("p"), {
          className: "p-5 text-sm text-secondary-text",
          textContent: notificationFeedFilter === "all" ? "No workspace notifications yet." : "No notifications in this category.",
        })]));
      };
      notificationFeedRender = render;
      render();
      document.querySelectorAll("[data-notif-filter]").forEach((button) => {
        if (button.dataset.bound === "true") return;
        button.dataset.bound = "true";
        button.addEventListener("click", () => {
          notificationFeedFilter = button.dataset.notifFilter || "all";
          notificationFeedRender?.();
        });
      });
      const allButton = document.querySelector('[data-notif-filter="all"] span');
      if (allButton) allButton.textContent = `All (${notifications.length})`;
    }
    if (dashboardList) {
      dashboardList.replaceChildren(...(notifications.length ? notifications.slice(0, 5).map((item) => {
        const link = document.createElement("a");
        link.className = "block px-4 py-3 hover:bg-surface-hover";
        link.href = safeNotificationHref(item.href);
        link.dataset.notificationId = String(item.id);
        const title = document.createElement("p");
        title.className = "text-sm text-on-surface";
        title.textContent = item.title;
        const time = document.createElement("p");
        time.className = "mt-1 text-xs text-secondary-text";
        time.textContent = new Date(item.created_at).toLocaleString();
        link.append(title, time);
        return link;
      }) : [Object.assign(document.createElement("p"), {
        className: "px-4 py-3 text-sm text-secondary-text",
        textContent: "No workspace notifications yet.",
      })]));
    }
  }

  async function loadWorkspaceNotificationPreferences(workspaceId) {
    const container = document.getElementById("notification-preferences");
    if (!container) return;
    container.replaceChildren(Object.assign(document.createElement("p"), {
      className: "text-sm text-secondary-text",
      textContent: "Loading notification preferences…",
    }));
    try {
      const { preferences } = await apiRequest(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/notification-preferences`,
      );
      if (!preferences.length) {
        container.replaceChildren(Object.assign(document.createElement("p"), {
          className: "text-sm text-secondary-text",
          textContent: "No notification categories are available.",
        }));
        return;
      }
      container.replaceChildren(...preferences.map((preference) => {
        const label = document.createElement("label");
        label.className = "flex items-start justify-between gap-3 rounded border border-border p-3";
        const copy = document.createElement("span");
        const title = document.createElement("strong");
        title.className = "block text-sm text-on-surface";
        title.textContent = preference.label;
        const description = document.createElement("small");
        description.className = "text-secondary-text";
        description.textContent = preference.purpose === "promotional"
          ? "Optional platform updates"
          : "Service and account updates";
        copy.append(title, description);
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.className = "mt-1 size-4 accent-primary";
        checkbox.checked = Boolean(preference.enabled);
        checkbox.disabled = Boolean(preference.mandatory);
        checkbox.setAttribute("aria-label", `${preference.label} notifications`);
        checkbox.addEventListener("change", async () => {
          checkbox.disabled = true;
          try {
            await apiRequest(
              `/api/workspaces/${encodeURIComponent(workspaceId)}/notification-preferences`,
              {
                method: "PATCH",
                body: JSON.stringify({
                  preferences: [{ category: preference.category, enabled: checkbox.checked }],
                }),
              },
            );
            showToast("Notification preference saved across VERITY.");
          } catch (error) {
            showToast(error.message);
            await loadWorkspaceNotificationPreferences(workspaceId);
          } finally {
            checkbox.disabled = Boolean(preference.mandatory);
          }
        });
        label.append(copy, checkbox);
        return label;
      }));
    } catch (error) {
      container.replaceChildren(Object.assign(document.createElement("p"), {
        className: "text-sm text-negative",
        role: "alert",
        textContent: error.message || "Notification preferences could not be loaded.",
      }));
    }
  }

  let notificationFeedFilter = "all";
  let notificationFeedRender = null;

  function safeNotificationHref(href) {
    const fallback = "/screens/notifications_activity.html";
    if (!href) return fallback;
    const candidate = new URL(href, location.origin);
    return candidate.origin === location.origin
      ? candidate.pathname + candidate.search + candidate.hash
      : fallback;
  }

  async function loadDashboardActionCenter(workspaceId, metrics) {
    const container = document.getElementById("dashboard-action-items");
    if (!container) return;
    const [issueResult, questionResult] = await Promise.all([
      apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues`),
      apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/questions?status=unanswered`),
    ]);
    const actions = [
      {
        count: Number(metrics.unansweredReviews || 0),
        title: "Pending business responses",
        body: "Published customer reviews that still need a business response.",
        href: "/screens/all_reviews.html?status=awaiting_response",
      },
      {
        count: Number(issueResult.summary?.open || 0),
        title: "Open customer issues",
        body: "Issues that have not been marked resolved by the business.",
        href: "/screens/customer_feedback_issue_tracking.html",
      },
      {
        count: (questionResult.questions || []).length,
        title: "Unanswered customer questions",
        body: "Customer questions awaiting an official business answer.",
        href: "/screens/all_reviews.html#questions",
      },
    ].filter((item) => item.count > 0);
    setText("#action-items-count", `${actions.reduce((sum, item) => sum + item.count, 0)} items`);
    container.hidden = false;
    if (!actions.length) {
      container.replaceChildren(Object.assign(document.createElement("p"), {
        className: "rounded border border-border bg-surface-subtle p-3 text-sm text-secondary-text",
        textContent: "No outstanding review, issue, or question actions.",
      }));
      return;
    }
    container.replaceChildren(...actions.map((item) => {
      const card = document.createElement("article");
      card.className = "rounded border border-border bg-surface-subtle p-3.5";
      const title = document.createElement("p");
      title.className = "font-label text-label-lg text-on-surface";
      title.textContent = `${item.count.toLocaleString()} ${item.title}`;
      const body = document.createElement("p");
      body.className = "mt-0.5 text-sm text-secondary-text";
      body.textContent = item.body;
      const link = document.createElement("a");
      link.className = "mt-2 inline-block text-sm text-primary";
      link.href = item.href;
      link.textContent = "Review";
      card.append(title, body, link);
      return card;
    }));
  }

  async function loadCustomerIssues(workspaceId) {
    const tbody = document.getElementById("customer-issues-tbody");
    if (!tbody) return;
    tbody.hidden = false;
    appendEmptyRow(tbody, 6, "Loading customer issues…");
    try {
      const { issues, summary } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues`);
      setText("#issues-stat-total", Number(summary?.total || 0).toLocaleString());
      setText("#issues-stat-open", Number(summary?.open || 0).toLocaleString());
      setText("#issues-stat-resolved", Number(summary?.resolved_90d || 0).toLocaleString());
      setText("#issues-stat-resolution", summary?.avg_resolution_hours === null || summary?.avg_resolution_hours === undefined
        ? "—" : `${summary.avg_resolution_hours}h`);
      const openCount = issues.filter((issue) => issue.status !== "resolved").length;
      const resolvedCount = issues.length - openCount;
      const filterCounts = {
        all: issues.length,
        open: openCount,
        resolved: resolvedCount,
      };
      document.querySelectorAll(".case-filter-btn").forEach((button) => {
        const label = button.dataset.caseFilter === "open" ? "Open Issues"
          : button.dataset.caseFilter === "resolved" ? "Resolved" : "All";
        button.querySelector("span")?.replaceChildren(document.createTextNode(`${label} (${filterCounts[button.dataset.caseFilter] ?? 0})`));
      });
      if (!issues.length) {
        appendEmptyRow(tbody, 6, "No customer issues have been reported.");
        return;
      }
      const render = (filter = "all") => {
        const filtered = issues.filter((issue) =>
          filter === "all" || (filter === "open" ? issue.status !== "resolved"
            : filter === "resolved" ? issue.status === "resolved" : issue.status === filter));
        if (!filtered.length) {
          appendEmptyRow(tbody, 6, "No issues match this filter.");
          return;
        }
        tbody.replaceChildren(...filtered.map((issue) => {
          const row = document.createElement("tr");
          row.dataset.caseStatus = issue.status === "resolved" ? "resolved" : "open";
          row.className = "hover:bg-surface-hover";
          const values = [
            issue.reporter_name || "Customer",
            `Issue #${issue.id}`,
            `${issue.priority} · ${issue.category}: ${issue.summary}`,
            issue.status.replaceAll("_", " "),
            issue.assigned_user_id || "Unassigned",
          ];
          values.forEach((value) => {
            const cell = document.createElement("td");
            cell.className = "px-4 py-3.5 text-sm text-on-surface";
            cell.textContent = value;
            row.append(cell);
          });
          const action = document.createElement("td");
          action.className = "px-4 py-3.5 text-right";
          const link = document.createElement("a");
          link.className = "font-label text-label-md text-primary";
          link.href = `/screens/issue_resolution_details.html?issueId=${encodeURIComponent(issue.id)}`;
          link.textContent = "Open Case";
          action.append(link);
          row.append(action);
          return row;
        }));
      };
      render();
      document.querySelectorAll(".case-filter-btn").forEach((button) => {
        button.addEventListener("click", () => render(button.dataset.caseFilter));
      });
      const summaryValue = document.querySelector("main section [data-case-count]");
      if (summaryValue) summaryValue.textContent = String(issues.length);
    } catch (error) {
      appendEmptyRow(tbody, 6, "Customer issues could not be loaded.");
      showWorkspaceError(error);
    }
  }

  let currentIssueId = null;
  async function saveIssueStatus(status) {
    if (!currentIssueId || !status) return showToast("Select a customer issue status.");
    const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
    try {
      await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues/${encodeURIComponent(currentIssueId)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadIssueDetail(workspaceId);
      showToast(status === "resolved" ? "Issue marked resolved by the business; customer confirmation remains separate." : "Issue status saved.");
    } catch (error) {
      showToast(error.message);
    }
  }

  async function loadIssueDetail(workspaceId) {
    currentIssueId = new URLSearchParams(location.search).get("issueId");
    const main = document.querySelector("main");
    if (!currentIssueId) {
      main?.replaceChildren(Object.assign(document.createElement("p"), {
        className: "rounded border border-border bg-surface p-5 text-sm text-secondary-text",
        textContent: "Choose an issue from Customers to view its resolution history.",
      }));
      return;
    }
    const { issues } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues`);
    const issue = issues.find((item) => String(item.id) === String(currentIssueId));
    if (!issue) throw new Error("Customer issue not found in this workspace.");
    setText("#case-title", `Issue #${issue.id}`);
    setText("#case-number", `Issue #${issue.id}`);
    setText("#issue-summary", issue.summary);
    setText("#issue-meta", `${issue.category} · ${issue.priority} priority · Opened ${new Date(issue.created_at).toLocaleString()}`);
    setText("#case-status-badge", `${issue.status.replaceAll("_", " ")} · ${issue.priority}`);
    setText("#issue-assignee", issue.assigned_user_id || "Unassigned");
    setText("#issue-confirmation-state", [
      issue.business_resolved_at ? `Marked resolved by business ${new Date(issue.business_resolved_at).toLocaleString()}` : "",
      issue.customer_confirmed_at ? `Confirmed by customer ${new Date(issue.customer_confirmed_at).toLocaleString()}` : "Not customer-confirmed",
    ].filter(Boolean).join(" · "));
    const statusSelect = document.getElementById("issue-status-select");
    if (statusSelect) statusSelect.value = issue.status;
    const workspacePath = `/api/workspaces/${encodeURIComponent(workspaceId)}`;
    if (issue.business_review_id) {
      const { reviews } = await apiRequest(`${workspacePath}/reviews?reviewId=${encodeURIComponent(issue.business_review_id)}`);
      const linkedReview = reviews[0];
      if (linkedReview) {
        setText("#linked-review-meta", `${linkedReview.product_name || linkedReview.service_name || linkedReview.category || "Customer review"} · ${new Date(linkedReview.created_at).toLocaleDateString()}`);
        setText("#linked-review-rating", `${Number(linkedReview.rating).toFixed(1)} / 5 Stars`);
        setText("#linked-review-body", linkedReview.body || "No review text was provided.");
        setText("#linked-review-response-status", linkedReview.has_response ? "Official response published" : "No published response");
        const link = document.getElementById("linked-review-response-link");
        if (link) link.href = `/screens/review_detail_response.html?reviewId=${encodeURIComponent(linkedReview.id)}`;
      }
    } else {
      setText("#linked-review-meta", "No review linked to this issue.");
      setText("#linked-review-body", "This issue was created without a review.");
    }
    const assignmentSelect = document.getElementById("issue-assignment-select");
    if (assignmentSelect) {
      const { members } = await apiRequest(`${workspacePath}/members`);
      assignmentSelect.replaceChildren(new Option("Unassigned", ""));
      for (const member of members || []) {
        assignmentSelect.append(new Option(`${member.user_id} · ${member.role.replaceAll("_", " ")}`, member.user_id));
      }
      assignmentSelect.value = issue.assigned_user_id || "";
    }
    const timeline = document.getElementById("resolution-timeline");
    if (timeline) {
      const { events } = await apiRequest(`${workspacePath}/issues/${encodeURIComponent(issue.id)}/events`);
      timeline.replaceChildren(...(events.length ? events.map((event) => {
        const entry = document.createElement("article");
        entry.className = "rounded bg-surface-subtle border border-border p-3";
        const title = document.createElement("p");
        title.className = "text-xs text-secondary-text";
        title.textContent = `${event.actor_user_id} · ${event.event_type.replaceAll("_", " ")} · ${new Date(event.created_at).toLocaleString()}`;
        const message = document.createElement("p");
        message.className = "mt-1 whitespace-pre-wrap text-sm text-on-surface";
        message.textContent = event.message;
        entry.append(title, message);
        return entry;
      }) : [Object.assign(document.createElement("p"), {
        className: "text-sm text-secondary-text",
        textContent: "No resolution timeline events yet.",
      })]));
    }
  }

  async function loadBusinessProfile(workspaceId, workspaceName) {
    const { profile } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/profile`);
    const values = profile || {
      business_name: workspaceName,
      description: "",
      category: "",
      website: "",
      public_email: "",
      public_phone: "",
      address: {},
    };
    const fields = {
      "biz-name": values.business_name || "",
      "biz-website": values.website || "",
      "biz-industry": values.category || "",
      "biz-desc": values.description || "",
      "biz-brand-mark": values.brand_mark || "",
      "biz-email": values.public_email || "",
      "biz-phone": values.public_phone || "",
      "biz-addr": typeof values.address === "string" ? values.address : values.address?.street || "",
    };
    for (const [id, value] of Object.entries(fields)) {
      const field = document.getElementById(id);
      if (field) field.value = value;
    }
    setText("#business-profile-name", values.business_name || workspaceName);
    setText("#business-profile-category", values.category || "Business category not set");
    setText("#business-profile-description", values.description || "Add a business description to complete your public profile.");
    setText("#business-profile-website", values.website || "Not provided");
    setText("#business-profile-email", values.public_email || "Not provided");
    setText("#business-profile-phone", values.public_phone || "Not provided");
    const address = typeof values.address === "string" ? { street: values.address } : values.address || {};
    setText("#business-profile-address", address.street || "Not provided");
    const mark = values.brand_mark || String(values.business_name || workspaceName)
      .trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] || "").join("").toUpperCase();
    setText("#business-profile-mark", mark || "B");
    if (page === "business_profile_overview" && !profile) {
      document.querySelectorAll("main article").forEach((article) => {
        if (article.textContent.includes("Trust & Verification") || article.textContent.includes("Brand Assets")) article.remove();
      });
    }
  }

  const cachedLocations = new Map();
  let locationSearchTimer = null;
  async function loadBusinessLocations(workspaceId) {
    const grid = document.getElementById("locations-grid");
    if (!grid) return;
    const searchField = document.getElementById("locations-search");
    if (searchField && searchField.dataset.locationSearchBound !== "true") {
      searchField.dataset.locationSearchBound = "true";
      searchField.addEventListener("input", () => {
        clearTimeout(locationSearchTimer);
        locationSearchTimer = setTimeout(() => {
          void loadBusinessLocations(localStorage.getItem("verity.activeWorkspaceId"));
        }, 180);
      });
    }
    grid.replaceChildren(Object.assign(document.createElement("p"), {
      className: "col-span-full rounded border border-border bg-surface p-6 text-center text-sm text-secondary-text",
      textContent: "Loading business locations…",
    }));
    const search = document.getElementById("locations-search")?.value.trim() || "";
    let locations;
    try {
      const params = new URLSearchParams({ pageSize: "100", search });
      ({ locations } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/locations?${params}`));
    } catch (error) {
      grid.replaceChildren(Object.assign(document.createElement("p"), {
        className: "col-span-full rounded border border-negative bg-negative-light p-6 text-center text-sm text-negative-text",
        textContent: `Could not load business locations: ${error.message}`,
      }));
      throw error;
    }
    cachedLocations.clear();
    locations.forEach((location) => cachedLocations.set(String(location.id), location));
    const count = document.getElementById("locations-count");
    if (count) count.textContent = `${locations.length} location${locations.length === 1 ? "" : "s"}`;
    if (!locations.length) {
      grid.replaceChildren(Object.assign(document.createElement("p"), {
        className: "col-span-full rounded border border-border bg-surface p-6 text-center text-sm text-secondary-text",
        textContent: "No business locations have been added.",
      }));
      return;
    }
    grid.replaceChildren(...locations.map((location) => {
      const card = document.createElement("article");
      card.className = "bg-surface border border-border rounded-md p-5 shadow-sm flex flex-col justify-between gap-4 h-full";
      const details = document.createElement("div");
      details.className = "flex flex-col gap-3";
      const title = document.createElement("h3");
      title.className = "font-headline text-headline-sm text-on-surface";
      title.textContent = location.name;
      const address = document.createElement("p");
      address.className = "text-sm text-secondary-text mt-1";
      const addressData = typeof location.address === "object" ? location.address : {};
      address.textContent = addressData.street || (typeof location.address === "string" ? location.address : "") ||
        Object.values(addressData).filter(Boolean).join(", ") || "Address not provided";
      const status = document.createElement("p");
      status.className = "text-sm text-secondary-text";
      status.textContent = `${location.status === "active" ? "Active" : "Inactive"} · ${Number(location.review_count || 0)} reviews · ${
        location.average_rating === null ? "No rating yet" : `${Number(location.average_rating).toFixed(2)} average rating`
      }`;
      const contacts = document.createElement("p");
      contacts.className = "text-sm text-secondary-text";
      contacts.textContent = [location.phone, location.email].filter(Boolean).join(" · ") || "No public contact details";
      const associated = document.createElement("p");
      associated.className = "text-sm text-secondary-text";
      associated.textContent = `Products: ${(location.product_names || []).join(", ") || "none"} · Services: ${(location.service_names || []).join(", ") || "none"}`;
      const members = document.createElement("p");
      members.className = "text-xs text-secondary-text";
      members.textContent = `Location access members: ${(location.member_user_ids || []).length}`;
      details.append(title, address, status, contacts, associated, members);
      const actions = document.createElement("footer");
      actions.className = "pt-3 border-t border-border flex items-center justify-end gap-3";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.dataset.editLocation = String(location.id);
      edit.className = "font-label text-label-md text-primary";
      edit.textContent = "Edit";
      const createLink = document.createElement("button");
      createLink.type = "button";
      createLink.dataset.locationReviewLink = String(location.id);
      createLink.className = "font-label text-label-md text-primary";
      createLink.textContent = "Review link";
      const deactivate = document.createElement("button");
      deactivate.type = "button";
      deactivate.dataset.deleteLocation = String(location.id);
      deactivate.className = "font-label text-label-md text-negative-text";
      deactivate.textContent = "Deactivate";
      actions.append(edit, createLink, deactivate);
      card.append(details, actions);
      return card;
    }));
    if (grid.dataset.locationActionsBound === "true") return;
    grid.dataset.locationActionsBound = "true";
    grid.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-edit-location], button[data-delete-location], button[data-location-review-link]");
      if (!button) return;
      const id = button.dataset.editLocation || button.dataset.deleteLocation || button.dataset.locationReviewLink;
      const apiUrl = `/api/workspaces/${encodeURIComponent(localStorage.getItem("verity.activeWorkspaceId"))}/catalog/locations/${encodeURIComponent(id)}`;
      if (button.dataset.locationReviewLink) {
        const location = cachedLocations.get(String(button.dataset.locationReviewLink));
        if (!location) return showToast("Location is no longer available. Reload the page.");
        try {
          const { url } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/review-links`, {
            method: "POST",
            body: JSON.stringify({ locationId: location.id, label: `${location.name} review link` }),
          });
          const content = document.createElement("p");
          content.className = "break-all text-sm text-secondary-text";
          content.textContent = `Copy and share this location-specific link: ${url}`;
          showDialog("Review link created", content);
        } catch (error) {
          showToast(error.message);
        }
        return;
      }
      if (button.dataset.deleteLocation) {
        if (!confirm("Deactivate this location? Existing order and review records will be retained.")) return;
        try {
          await apiRequest(apiUrl, { method: "DELETE" });
          await loadBusinessLocations(localStorage.getItem("verity.activeWorkspaceId"));
        } catch (error) {
          showToast(error.message);
        }
        return;
      }
      const current = cachedLocations.get(String(id));
      if (!current) return showToast("Location data is no longer available. Reload the page.");
      let currentAddress = current.address;
      if (typeof currentAddress === "string") {
        try {
          currentAddress = JSON.parse(currentAddress);
        } catch {
          currentAddress = { street: currentAddress };
        }
      }
      const form = document.createElement("form");
      form.className = "grid gap-3";
      const makeInput = (labelText, value, type = "text") => {
        const label = document.createElement("label");
        label.className = "grid gap-1 text-sm";
        label.append(document.createTextNode(labelText));
        const input = document.createElement("input");
        input.type = type;
        input.value = value || "";
        input.className = "rounded border border-border px-3 py-2";
        label.append(input);
        return { label, input };
      };
      const name = makeInput("Location name", current.name);
      name.input.required = true;
      const street = makeInput("Street address", currentAddress?.street || (typeof current.address === "string" ? current.address : ""));
      const phone = makeInput("Public phone", current.phone, "tel");
      const email = makeInput("Public email", current.email, "email");
      const timezone = makeInput("Timezone", current.timezone || "UTC");
      const hours = document.createElement("textarea");
      hours.rows = 3;
      hours.className = "rounded border border-border px-3 py-2 text-sm";
      hours.value = JSON.stringify(current.operating_hours || {}, null, 2);
      const hoursLabel = document.createElement("label");
      hoursLabel.className = "grid gap-1 text-sm";
      hoursLabel.append(document.createTextNode("Operating hours (JSON)"), hours);
      const status = document.createElement("select");
      status.className = "rounded border border-border px-3 py-2";
      for (const value of ["active", "inactive"]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = value;
        option.selected = value === current.status;
        status.append(option);
      }
      const memberIds = makeInput("Assigned workspace member IDs (comma-separated)", (current.member_user_ids || []).join(","));
      const save = document.createElement("button");
      save.type = "submit";
      save.className = "rounded bg-primary px-4 py-2 text-sm text-on-primary";
      save.textContent = "Save location";
      form.append(name.label, street.label, phone.label, email.label, timezone.label, hoursLabel, status, memberIds.label, save);
      form.addEventListener("submit", async (submitEvent) => {
        submitEvent.preventDefault();
        try {
          let operatingHours;
          try {
            operatingHours = JSON.parse(hours.value || "{}");
          } catch {
            return showToast("Operating hours must be valid JSON.");
          }
          await apiRequest(apiUrl, {
            method: "PATCH",
            body: JSON.stringify({
              name: name.input.value.trim(),
              address: { ...currentAddress, street: street.input.value.trim() },
              phone: phone.input.value.trim(),
              email: email.input.value.trim(),
              timezone: timezone.input.value.trim(),
              operatingHours,
              status: status.value,
              memberUserIds: memberIds.input.value.split(",").map((value) => value.trim()).filter(Boolean),
            }),
          });
          form.closest("[role=presentation]")?.remove();
          await loadBusinessLocations(localStorage.getItem("verity.activeWorkspaceId"));
          showToast("Location updated.");
        } catch (error) {
          showToast(error.message);
        }
      });
      showDialog("Edit business location", form);
    });
  }

  const catalogState = {
    products: { page: 1, items: [] },
    services: { page: 1, items: [] },
    orders: { page: 1, items: [] },
    customers: { page: 1, items: [] },
  };
  let catalogSearchTimer = null;
  let activeCatalogCustomerId = null;

  function catalogPath(workspaceId, resource, suffix = "") {
    return `/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/${resource}${suffix}`;
  }

  function appendCatalogCell(row, value, className = "px-3 py-3 text-sm text-on-surface") {
    const cell = document.createElement("td");
    cell.className = className;
    cell.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
    row.append(cell);
    return cell;
  }

  function bindDebouncedCatalogFilter(element, callback) {
    if (!element || element.dataset.catalogFilterBound === "true") return;
    element.dataset.catalogFilterBound = "true";
    element.addEventListener("input", () => {
      clearTimeout(catalogSearchTimer);
      catalogSearchTimer = setTimeout(callback, 180);
    });
    element.addEventListener("change", callback);
  }

  function setCatalogPagination(resource, pagination) {
    const status = document.getElementById(`${resource}-page-status`);
    const total = Number(pagination?.total || 0);
    const page = Number(pagination?.page || 1);
    const pageSize = Number(pagination?.pageSize || 25);
    if (status) status.textContent = total
      ? `Page ${page} · ${Math.min((page - 1) * pageSize + 1, total)}–${Math.min(page * pageSize, total)} of ${total}`
      : "No matching records";
    const previous = document.getElementById(`${resource}-prev`);
    const next = document.getElementById(`${resource}-next`);
    if (previous) previous.disabled = page <= 1;
    if (next) next.disabled = page * pageSize >= total;
  }

  function setEmptyTable(tbody, columns, message, isError = false) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = columns;
    cell.className = `p-5 text-center text-sm ${isError ? "text-negative-text" : "text-secondary-text"}`;
    cell.textContent = message;
    row.append(cell);
    tbody.replaceChildren(row);
  }

  async function loadCatalogResource(workspaceId, resource) {
    const tbody = document.getElementById(`${resource}-tbody`);
    if (!tbody) return;
    const columns = resource === "products" ? 6 : resource === "services" ? 6 : 7;
    setEmptyTable(tbody, columns, `Loading ${resource}…`);
    const params = new URLSearchParams({
      page: String(catalogState[resource].page),
      pageSize: "25",
      search: document.getElementById(`${resource}-search`)?.value.trim() || "",
      status: document.getElementById(`${resource}-status`)?.value || "",
    });
    if (resource === "products") params.set("category", document.getElementById("products-category")?.value.trim() || "");
    if (resource === "orders") params.set("sort", document.getElementById("orders-sort")?.value || "order_date");
    let response;
    try {
      response = await apiRequest(`${catalogPath(workspaceId, resource)}?${params}`);
    } catch (error) {
      setEmptyTable(tbody, columns, `Could not load ${resource}: ${error.message}`, true);
      throw error;
    }
    const records = response[resource] || [];
    catalogState[resource].items = records;
    setCatalogPagination(resource, response.pagination);
    if (!records.length) {
      setEmptyTable(tbody, columns, `No ${resource} found. Create a record or adjust the filters.`);
      return;
    }
    tbody.replaceChildren(...records.map((item) => {
      const row = document.createElement("tr");
      row.className = "border-t border-border hover:bg-background";
      if (resource === "products") {
        appendCatalogCell(row, `${item.name}${item.brand ? ` · ${item.brand}` : ""}`);
        appendCatalogCell(row, [item.sku, item.model].filter(Boolean).join(" · "));
        appendCatalogCell(row, [
          item.indicative_price === null ? "" : `${item.currency} ${Number(item.indicative_price).toFixed(2)}`,
          item.availability?.replaceAll("_", " "),
          item.status,
          item.admin_listing_status ? `VERITY ${item.admin_listing_status}` : "",
        ].filter(Boolean).join(" · "));
        appendCatalogCell(row, (item.location_ids || []).length ? `${item.location_ids.length} locations` : "Workspace-wide");
        appendCatalogCell(row, item.review_count ? `${Number(item.average_rating).toFixed(2)} / 5 · ${item.review_count}` : "No reviews");
        const actions = document.createElement("td");
        actions.className = "px-3 py-3 text-right";
        const edit = document.createElement("button");
        edit.type = "button"; edit.dataset.productEdit = String(item.id); edit.className = "mr-3 text-primary"; edit.textContent = "Edit";
        const preview = document.createElement("button");
        preview.type = "button"; preview.dataset.catalogPreview = `products|${item.public_slug || ""}`; preview.className = "mr-3 text-primary"; preview.textContent = "Preview";
        const link = document.createElement("button");
        link.type = "button"; link.dataset.productReviewLink = String(item.id); link.className = "mr-3 text-primary"; link.textContent = "Review link";
        const archive = document.createElement("button");
        archive.type = "button"; archive.dataset.productArchive = String(item.id); archive.className = "text-negative-text"; archive.textContent = "Archive";
        if (item.status === "archived") archive.disabled = true;
        actions.append(edit, preview, link, archive);
        row.append(actions);
      } else if (resource === "services") {
        appendCatalogCell(row, item.name);
        appendCatalogCell(row, [item.category || "Uncategorized", item.admin_listing_status ? `VERITY ${item.admin_listing_status}` : ""].filter(Boolean).join(" · "));
        appendCatalogCell(row, item.indicative_price === null ? "Not set" : `${item.currency} ${Number(item.indicative_price).toFixed(2)}`);
        appendCatalogCell(row, (item.location_ids || []).length ? `${item.location_ids.length} locations` : "Workspace-wide");
        appendCatalogCell(row, item.review_count ? `${Number(item.average_rating).toFixed(2)} / 5 · ${item.review_count}` : "No reviews");
        const actions = document.createElement("td");
        actions.className = "px-3 py-3 text-right";
        const edit = document.createElement("button");
        edit.type = "button"; edit.dataset.serviceEdit = String(item.id); edit.className = "mr-3 text-primary"; edit.textContent = "Edit";
        const preview = document.createElement("button");
        preview.type = "button"; preview.dataset.catalogPreview = `services|${item.public_slug || ""}`; preview.className = "mr-3 text-primary"; preview.textContent = "Preview";
        const link = document.createElement("button");
        link.type = "button"; link.dataset.serviceReviewLink = String(item.id); link.className = "mr-3 text-primary"; link.textContent = "Review link";
        const archive = document.createElement("button");
        archive.type = "button"; archive.dataset.serviceArchive = String(item.id); archive.className = "text-negative-text"; archive.textContent = "Archive";
        if (item.status === "archived") archive.disabled = true;
        actions.append(edit, preview, link, archive);
        row.append(actions);
      } else {
        appendCatalogCell(row, item.external_reference);
        appendCatalogCell(row, item.customer_name);
        appendCatalogCell(row, `${item.order_date ? new Date(item.order_date).toLocaleDateString() : "Date not recorded"}${item.location_id ? ` · Location ${item.location_id}` : ""}`);
        appendCatalogCell(row, `${item.item_count} item${item.item_count === 1 ? "" : "s"}`);
        const statusCell = document.createElement("td");
        statusCell.className = "px-3 py-3";
        const statusSelect = document.createElement("select");
        statusSelect.dataset.orderStatus = String(item.id);
        statusSelect.className = "max-w-32 rounded border-border py-1 text-xs";
        for (const status of ["pending", "confirmed", "fulfilled", "cancelled", "refunded"]) {
          const option = document.createElement("option");
          option.value = status; option.textContent = status; option.selected = status === item.status;
          statusSelect.append(option);
        }
        statusCell.append(statusSelect);
        row.append(statusCell);
        appendCatalogCell(row, item.has_review ? "Review submitted" : item.invitation_status ? `Invite: ${item.invitation_status}` : "No review");
        const actions = document.createElement("td");
        actions.className = "px-3 py-3";
        const detail = document.createElement("button");
        detail.type = "button"; detail.dataset.orderDetail = String(item.id); detail.className = "mr-2 text-primary"; detail.textContent = "Details";
        const invite = document.createElement("button");
        invite.type = "button"; invite.dataset.orderInvite = String(item.id); invite.className = "text-primary"; invite.textContent = "Invite";
        invite.disabled = Boolean(item.invitation_status) || item.status === "pending" || item.status === "cancelled" || item.status === "refunded";
        actions.append(detail, invite);
        row.append(actions);
      }
      return row;
    }));
  }

  function fillSelect(select, items, placeholder, labelForItem = (item) => item.name) {
    if (!select) return;
    select.replaceChildren(new Option(placeholder, ""));
    items.forEach((item) => {
      const option = new Option(labelForItem(item), String(item.id));
      select.append(option);
    });
  }

  function catalogFormData(form, resource) {
    const data = Object.fromEntries(new FormData(form).entries());
    if (resource === "products" || resource === "services") {
      data.indicativePrice = data.indicativePrice === "" ? null : Number(data.indicativePrice);
      data.locationIds = Array.from(form.elements.locationIds.selectedOptions, (option) => option.value);
      data.currency = (data.currency || "USD").trim().toUpperCase();
      if (resource === "products") {
        data.images = (data.images || "").split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
        data.variants = (data.variants || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean).map((line) => {
          const [name, sku] = line.split("|").map((part) => part.trim());
          return { name, sku: sku || "" };
        });
      }
    }
    return data;
  }

  async function createCatalogReviewLink(workspaceId, resource, item) {
    const locationId = (item.location_ids || [])[0] || null;
    const body = resource === "products" ? { productId: item.id, locationId, label: `${item.name} review link` }
      : { serviceId: item.id, locationId, label: `${item.name} review link` };
    const { url } = await apiRequest(catalogPath(workspaceId, "review-links"), {
      method: "POST", body: JSON.stringify(body),
    });
    const content = document.createElement("p");
    content.className = "break-all text-sm text-secondary-text";
    content.textContent = `Copy and share this ${resource === "products" ? "product" : "service"} review link: ${url}`;
    showDialog("Review link created", content);
  }

  async function showCatalogPreview(resource, publicSlug) {
    if (!publicSlug) return showToast("This listing has no public preview.");
    const modal = document.getElementById("catalog-preview");
    const content = document.getElementById("catalog-preview-content");
    const title = document.getElementById("catalog-preview-title");
    content.replaceChildren(Object.assign(document.createElement("p"), {
      className: "text-sm text-secondary-text", textContent: "Loading public preview…",
    }));
    modal.hidden = false;
    try {
      const result = await apiRequest(`/api/public/catalog/${resource}/${encodeURIComponent(publicSlug)}`);
      const listing = result.listing;
      title.textContent = listing.name;
      const details = document.createElement("div");
      details.className = "grid gap-3";
      const category = document.createElement("p");
      category.className = "text-sm text-secondary-text";
      category.textContent = [listing.brand, listing.category].filter(Boolean).join(" · ") || "Business listing";
      const description = document.createElement("p");
      description.className = "whitespace-pre-wrap text-sm";
      description.textContent = listing.description || "No description published.";
      const rating = document.createElement("p");
      rating.className = "text-sm font-medium";
      rating.textContent = listing.review_count ? `${Number(listing.average_rating).toFixed(2)} / 5 from ${listing.review_count} published reviews` : "No published reviews yet.";
      details.append(category, description, rating);
      for (const imageUrl of listing.images || []) {
        const image = document.createElement("img");
        image.src = imageUrl;
        image.alt = listing.name;
        image.loading = "lazy";
        image.className = "max-h-64 rounded object-contain";
        details.prepend(image);
      }
      content.replaceChildren(details);
    } catch (error) {
      content.replaceChildren(Object.assign(document.createElement("p"), {
        className: "text-sm text-negative-text", textContent: `Preview unavailable: ${error.message}`,
      }));
    }
  }

  async function loadReviewCollectionLinks(workspaceId) {
    const container = document.getElementById("review-links-list");
    if (!container) return;
    try {
      const { links } = await apiRequest(catalogPath(workspaceId, "review-links"));
      if (!links.length) {
        container.replaceChildren(Object.assign(document.createElement("p"), {
          className: "py-3 text-sm text-secondary-text", textContent: "No collection links have been created.",
        }));
        return;
      }
      container.replaceChildren(...links.map((link) => {
        const row = document.createElement("div");
        row.className = "flex flex-wrap items-center justify-between gap-3 py-3 text-sm";
        const title = document.createElement("p");
        title.className = "font-medium";
        title.textContent = `${link.label} · ${[link.location_name, link.product_name, link.service_name].filter(Boolean).join(" / ") || "Business-wide"} · ${link.status}`;
        row.append(title);
        if (link.status === "active") {
          const revoke = document.createElement("button");
          revoke.type = "button"; revoke.dataset.reviewLinkRevoke = String(link.id);
          revoke.className = "text-negative-text"; revoke.textContent = "Revoke";
          row.append(revoke);
        }
        return row;
      }));
    } catch (error) {
      container.replaceChildren(Object.assign(document.createElement("p"), {
        className: "py-3 text-sm text-negative-text", textContent: `Could not load review links: ${error.message}`,
      }));
    }
  }

  async function loadCatalogManagement(workspaceId) {
    if (!document.querySelector("[data-catalog-panel]")) return;
    const tabs = document.querySelectorAll("[data-catalog-tab]");
    tabs.forEach((tab) => {
      if (tab.dataset.bound === "true") return;
      tab.dataset.bound = "true";
      tab.addEventListener("click", () => {
        tabs.forEach((item) => {
          const active = item === tab;
          item.classList.toggle("border-primary", active);
          item.classList.toggle("text-primary", active);
          item.classList.toggle("font-semibold", active);
          item.classList.toggle("border-transparent", !active);
          item.classList.toggle("text-secondary-text", !active);
        });
        document.querySelectorAll("[data-catalog-panel]").forEach((panel) => {
          panel.hidden = panel.dataset.catalogPanel !== tab.dataset.catalogTab;
        });
      });
    });
    for (const [resource, inputId] of [["products", "product-add-toggle"], ["services", "service-add-toggle"], ["orders", "order-add-toggle"]]) {
      const toggle = document.getElementById(inputId);
      const form = document.getElementById(resource === "products" ? "product-form" : resource === "services" ? "service-form" : "order-form");
      if (!toggle || !form || toggle.dataset.bound === "true") continue;
      toggle.dataset.bound = "true";
      toggle.addEventListener("click", () => { form.hidden = !form.hidden; });
      form.querySelector("[data-form-cancel]")?.addEventListener("click", () => {
        form.reset(); delete form.dataset.editId; form.hidden = true;
      });
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const editId = form.dataset.editId;
        try {
          let result;
          if (resource === "orders") {
            const data = Object.fromEntries(new FormData(form).entries());
            const productId = data.productId || "";
            const serviceId = data.serviceId || "";
            if (Boolean(productId) === Boolean(serviceId)) {
              return showToast("Select exactly one product or service for this order.");
            }
            const name = productId
              ? catalogState.products.items.find((item) => String(item.id) === productId)?.name
              : catalogState.services.items.find((item) => String(item.id) === serviceId)?.name;
            const sku = productId
              ? catalogState.products.items.find((item) => String(item.id) === productId)?.sku || ""
              : "";
            result = await apiRequest(catalogPath(workspaceId, "orders"), {
              method: "POST",
              body: JSON.stringify({
                externalReference: data.externalReference, customerId: data.customerId || null,
                locationId: data.locationId || null, orderDate: data.orderDate || null,
                fulfilledAt: data.fulfilledAt || null, status: data.status, currency: data.currency,
                items: [{ productId: productId || null, serviceId: serviceId || null, name, sku,
                  quantity: Number(data.quantity), unitPrice: Number(data.unitPrice) }],
              }),
            });
          } else {
            const data = catalogFormData(form, resource);
            result = await apiRequest(catalogPath(workspaceId, resource, editId ? `/${encodeURIComponent(editId)}` : ""), {
              method: editId ? "PATCH" : "POST", body: JSON.stringify(data),
            });
          }
          form.reset(); delete form.dataset.editId; form.hidden = true;
          await Promise.all([
            loadCatalogResource(workspaceId, resource),
            ...(resource === "products" || resource === "services" ? [loadCatalogSelectOptions(workspaceId)] : []),
            resource === "orders" ? loadCatalogResource(workspaceId, "orders") : Promise.resolve(),
          ]);
          showToast(editId ? "Catalog record updated." : "Record saved.");
          return result;
        } catch (error) {
          showToast(error.message);
        }
      });
    }

    for (const resource of ["products", "services", "orders"]) {
      bindDebouncedCatalogFilter(document.getElementById(`${resource}-search`), () => {
        catalogState[resource].page = 1;
        void loadCatalogResource(workspaceId, resource).catch((error) => showToast(error.message));
      });
      bindDebouncedCatalogFilter(document.getElementById(`${resource}-status`), () => {
        catalogState[resource].page = 1;
        void loadCatalogResource(workspaceId, resource).catch((error) => showToast(error.message));
      });
      document.getElementById(`${resource}-prev`)?.addEventListener("click", () => {
        catalogState[resource].page = Math.max(1, catalogState[resource].page - 1);
        void loadCatalogResource(workspaceId, resource).catch((error) => showToast(error.message));
      });
      document.getElementById(`${resource}-next`)?.addEventListener("click", () => {
        catalogState[resource].page += 1;
        void loadCatalogResource(workspaceId, resource).catch((error) => showToast(error.message));
      });
    }
    bindDebouncedCatalogFilter(document.getElementById("products-category"), () => {
      catalogState.products.page = 1;
      void loadCatalogResource(workspaceId, "products").catch((error) => showToast(error.message));
    });
    document.getElementById("orders-sort")?.addEventListener("change", () => {
      void loadCatalogResource(workspaceId, "orders").catch((error) => showToast(error.message));
    });
    document.getElementById("products-export").href = `${catalogPath(workspaceId, "products")}?export=csv`;
    document.getElementById("orders-export").href = `${catalogPath(workspaceId, "orders")}?export=csv`;
    document.querySelectorAll("[data-csv-import]").forEach((input) => {
      if (input.dataset.bound === "true") return;
      input.dataset.bound = "true";
      input.addEventListener("change", async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const result = await apiRequest(catalogPath(workspaceId, `import/${input.dataset.csvImport}`), {
            method: "POST", body: await file.text(), headers: { "Content-Type": "text/csv" },
          });
          showToast(`Imported ${result.imported} record${result.imported === 1 ? "" : "s"}.`);
          await loadCatalogResource(workspaceId, input.dataset.csvImport);
          await loadCatalogSelectOptions(workspaceId);
        } catch (error) {
          showToast(error.message);
        } finally {
          input.value = "";
        }
      });
    });
    for (const resource of ["products", "services"]) {
      const tbody = document.getElementById(`${resource}-tbody`);
      tbody?.addEventListener("click", async (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        const item = catalogState[resource].items.find((record) => String(record.id) === String(
          button.dataset.productEdit || button.dataset.serviceEdit || button.dataset.productArchive ||
          button.dataset.serviceArchive || button.dataset.productReviewLink || button.dataset.serviceReviewLink ||
          (button.dataset.catalogPreview || "").split("|")[1],
        ));
        try {
          if (button.dataset.productEdit || button.dataset.serviceEdit) {
            if (!item) return;
            const form = document.getElementById(resource === "products" ? "product-form" : "service-form");
            form.hidden = false; form.dataset.editId = String(item.id);
            for (const [key, value] of Object.entries({
              name: item.name, brand: item.brand, category: item.category, sku: item.sku, model: item.model,
              indicativePrice: item.indicative_price ?? "", currency: item.currency || "USD",
              availability: item.availability || "unknown", status: item.status,
              description: item.description || "", images: (item.images || []).join("\n"),
              variants: (item.variants || []).map((variant) => `${variant.name} | ${variant.sku || ""}`).join("\n"),
              externalId: item.external_id || "",
            })) {
              const field = form.elements.namedItem(key);
              if (field) field.value = value;
            }
            await loadCatalogSelectOptions(workspaceId);
            const locationSelect = form.elements.namedItem("locationIds");
            if (locationSelect) Array.from(locationSelect.options).forEach((option) => {
              option.selected = (item.location_ids || []).map(String).includes(option.value);
            });
            form.scrollIntoView({ behavior: "smooth", block: "start" });
          } else if (button.dataset.productArchive || button.dataset.serviceArchive) {
            if (!item || !confirm(`Archive "${item.name}"? Existing orders and reviews will remain.`)) return;
            await apiRequest(catalogPath(workspaceId, resource, `/${encodeURIComponent(item.id)}`), { method: "DELETE" });
            await loadCatalogResource(workspaceId, resource);
            await loadCatalogSelectOptions(workspaceId);
            showToast(`${resource === "products" ? "Product" : "Service"} archived.`);
          } else if (button.dataset.catalogPreview) {
            const [type, publicSlug] = button.dataset.catalogPreview.split("|");
            await showCatalogPreview(type, publicSlug);
          } else if (button.dataset.productReviewLink || button.dataset.serviceReviewLink) {
            if (item) await createCatalogReviewLink(workspaceId, resource, item);
          }
        } catch (error) {
          showToast(error.message);
        }
      });
    }
    document.getElementById("orders-tbody")?.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      try {
        if (button.dataset.orderInvite) {
          const result = await apiRequest(catalogPath(workspaceId, "orders", `/${encodeURIComponent(button.dataset.orderInvite)}/invitation`), { method: "POST", body: JSON.stringify({}) });
          showToast(result.message);
          await loadCatalogResource(workspaceId, "orders");
        }
        if (button.dataset.orderDetail) {
          const result = await apiRequest(catalogPath(workspaceId, "orders", `/${encodeURIComponent(button.dataset.orderDetail)}`));
          const body = document.createElement("div");
          body.className = "grid gap-2 text-sm";
          body.append(Object.assign(document.createElement("p"), { textContent: `Order ${result.order.external_reference} · ${result.order.status}` }));
          result.items.forEach((item) => body.append(Object.assign(document.createElement("p"), {
            className: "border-t border-border pt-2",
            textContent: `${item.item_name} · ${item.quantity} × ${result.order.currency} ${Number(item.unit_price).toFixed(2)}`,
          })));
          showDialog("Order details", body);
        }
      } catch (error) {
        showToast(error.message);
      }
    });
    document.getElementById("orders-tbody")?.addEventListener("change", async (event) => {
      const select = event.target.closest("select[data-order-status]");
      if (!select) return;
      try {
        await apiRequest(catalogPath(workspaceId, "orders", `/${encodeURIComponent(select.dataset.orderStatus)}`), {
          method: "PATCH", body: JSON.stringify({ status: select.value }),
        });
        showToast("Order status saved.");
      } catch (error) {
        showToast(error.message);
        await loadCatalogResource(workspaceId, "orders");
      }
    });
    document.getElementById("review-links-list")?.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-review-link-revoke]");
      if (!button || !confirm("Revoke this review link? New submissions will no longer be accepted.")) return;
      try {
        await apiRequest(catalogPath(workspaceId, "review-links", `/${encodeURIComponent(button.dataset.reviewLinkRevoke)}`), { method: "DELETE" });
        await loadReviewCollectionLinks(workspaceId);
        showToast("Review link revoked.");
      } catch (error) { showToast(error.message); }
    });
    document.getElementById("refresh-review-links")?.addEventListener("click", () => {
      void loadReviewCollectionLinks(workspaceId);
    });
    document.getElementById("catalog-preview-close")?.addEventListener("click", () => {
      document.getElementById("catalog-preview").hidden = true;
    });
    document.getElementById("catalog-preview")?.addEventListener("click", (event) => {
      if (event.target.id === "catalog-preview") event.currentTarget.hidden = true;
    });
    await loadCatalogSelectOptions(workspaceId);
    await Promise.all([
      loadCatalogResource(workspaceId, "products"),
      loadCatalogResource(workspaceId, "services"),
      loadCatalogResource(workspaceId, "orders"),
      loadReviewCollectionLinks(workspaceId),
    ]);
  }

  async function loadCatalogSelectOptions(workspaceId) {
    const [locationResult, customerResult, productResult, serviceResult] = await Promise.all([
      apiRequest(catalogPath(workspaceId, "locations?pageSize=100&status=active")),
      apiRequest(catalogPath(workspaceId, "customers?pageSize=100")),
      apiRequest(catalogPath(workspaceId, "products?status=active&pageSize=100")),
      apiRequest(catalogPath(workspaceId, "services?status=active&pageSize=100")),
    ]);
    const locations = locationResult.locations || [];
    catalogState.products.items = productResult.products || catalogState.products.items;
    catalogState.services.items = serviceResult.services || catalogState.services.items;
    fillSelect(document.getElementById("product-locations"), locations, "Choose product locations");
    fillSelect(document.getElementById("service-locations"), locations, "Choose service locations");
    fillSelect(document.getElementById("order-location"), locations, "No location");
    fillSelect(document.getElementById("order-customer"), customerResult.customers || [], "No linked customer",
      (item) => `${item.name || "Customer"} · ${item.id}`);
    fillSelect(document.getElementById("order-product"), (productResult.products || []).filter((item) => item.status === "active"),
      "Select product", (item) => `${item.name}${item.sku ? ` · ${item.sku}` : ""}`);
    fillSelect(document.getElementById("order-service"), (serviceResult.services || []).filter((item) => item.status === "active"),
      "Select service");
    const productSelect = document.getElementById("order-product");
    const serviceSelect = document.getElementById("order-service");
    if (productSelect && serviceSelect && productSelect.dataset.bound !== "true") {
      productSelect.dataset.bound = "true";
      serviceSelect.dataset.bound = "true";
      productSelect.addEventListener("change", () => { if (productSelect.value) serviceSelect.value = ""; });
      serviceSelect.addEventListener("change", () => { if (serviceSelect.value) productSelect.value = ""; });
    }
  }

  async function loadCustomerDirectory(workspaceId) {
    const tbody = document.getElementById("customers-tbody");
    if (!tbody) return;
    setEmptyTable(tbody, 7, "Loading customers…");
    const params = new URLSearchParams({
      page: String(catalogState.customers.page), pageSize: "25",
      search: document.getElementById("customers-search")?.value.trim() || "",
      consent: document.getElementById("customers-consent-filter")?.value || "",
    });
    try {
      const result = await apiRequest(`${catalogPath(workspaceId, "customers")}?${params}`);
      catalogState.customers.items = result.customers || [];
      setCatalogPagination("customers", result.pagination);
      if (!catalogState.customers.items.length) {
        setEmptyTable(tbody, 7, "No customer records yet. Add a customer or import a CSV.");
        return;
      }
      tbody.replaceChildren(...catalogState.customers.items.map((customer) => {
        const row = document.createElement("tr");
        row.className = "border-t border-border hover:bg-background";
        appendCatalogCell(row, `${customer.name || "Unnamed customer"}${customer.erased_at ? " · erased" : ""}`);
        appendCatalogCell(row, [customer.email, customer.phone].filter(Boolean).join(" · ") || "No contact");
        appendCatalogCell(row, customer.consent_status?.replaceAll("_", " "));
        appendCatalogCell(row, customer.order_count);
        appendCatalogCell(row, customer.review_count);
        appendCatalogCell(row, customer.invitation_count);
        const actions = document.createElement("td");
        actions.className = "px-3 py-3 text-right";
        const view = document.createElement("button");
        view.type = "button"; view.dataset.customerView = String(customer.id); view.className = "mr-3 text-primary"; view.textContent = "History / contact";
        const consent = document.createElement("select");
        consent.dataset.customerConsent = String(customer.id);
        consent.className = "mr-2 rounded border-border py-1 text-xs";
        for (const value of ["unknown", "opted_in", "opted_out"]) {
          const option = new Option(value.replaceAll("_", " "), value);
          option.selected = customer.consent_status === value;
          consent.append(option);
        }
        actions.append(consent, view);
        if (!customer.erased_at) {
          const erase = document.createElement("button");
          erase.type = "button"; erase.dataset.customerErase = String(customer.id); erase.className = "text-negative-text"; erase.textContent = "Erase PII";
          actions.append(erase);
        }
        row.append(actions);
        return row;
      }));
    } catch (error) {
      setEmptyTable(tbody, 7, `Could not load customers: ${error.message}`, true);
      throw error;
    }
  }

  async function openCustomerHistory(workspaceId, customerId) {
    activeCatalogCustomerId = String(customerId);
    const modal = document.getElementById("customer-details");
    const content = document.getElementById("customer-details-content");
    content.replaceChildren(Object.assign(document.createElement("p"), {
      className: "text-sm text-secondary-text", textContent: "Loading customer history…",
    }));
    modal.hidden = false;
    try {
      const result = await apiRequest(catalogPath(workspaceId, "customers",
        `/${encodeURIComponent(customerId)}?history=1`));
      const customer = result.customer;
      const detail = document.createElement("div");
      detail.className = "grid gap-1 text-sm";
      detail.append(
        Object.assign(document.createElement("p"), {
          textContent: `${customer.name || "Customer"} · ${customer.consent_status.replaceAll("_", " ")}`,
        }),
        Object.assign(document.createElement("p"), {
          id: "customer-private-contact",
          textContent: `Email: ${customer.email || "Not recorded"} · Phone: ${customer.phone || "Not recorded"}`,
        }),
        Object.assign(document.createElement("p"), {
          textContent: `Source: ${customer.source || "unknown"}`,
        }),
      );
      const revealContact = document.createElement("button");
      revealContact.type = "button";
      revealContact.className = "justify-self-start text-sm text-primary underline";
      revealContact.textContent = "Reveal contact details";
      revealContact.addEventListener("click", async () => {
        try {
          const privateResult = await apiRequest(catalogPath(workspaceId, "customers",
            `/${encodeURIComponent(customerId)}?includeContact=1`));
          const contact = privateResult.customer;
          detail.querySelector("#customer-private-contact").textContent =
            `Email: ${contact.email || "Not recorded"} · Phone: ${contact.phone || "Not recorded"}`;
          revealContact.remove();
        } catch (error) {
          showToast(error.message);
        }
      });
      detail.append(revealContact);
      const heading = document.createElement("h3");
      heading.className = "mt-4 font-semibold";
      heading.textContent = "Orders, reviews, invitations and interactions";
      detail.append(heading);
      const timeline = [
        ...(result.orders || []).map((item) => ({ date: item.order_date, text: `Order ${item.external_reference} · ${item.status}` })),
        ...(result.reviews || []).map((item) => ({ date: item.created_at, text: `Review · ${item.rating}/5 · ${item.status}` })),
        ...(result.invitations || []).map((item) => ({ date: item.created_at, text: `Review invitation · ${item.status}` })),
        ...(result.interactions || []).map((item) => ({ date: item.created_at, text: `${item.interaction_type}: ${item.summary}` })),
      ].sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
      if (!timeline.length) detail.append(Object.assign(document.createElement("p"), {
        className: "mt-2 text-sm text-secondary-text", textContent: "No customer activity recorded yet.",
      }));
      timeline.forEach((item) => {
        const entry = document.createElement("p");
        entry.className = "border-t border-border py-2 text-sm";
        entry.textContent = `${item.date ? new Date(item.date).toLocaleString() : "Date not recorded"} · ${item.text}`;
        detail.append(entry);
      });
      content.replaceChildren(detail);
    } catch (error) {
      content.replaceChildren(Object.assign(document.createElement("p"), {
        className: "text-sm text-negative-text", textContent: `Customer details unavailable: ${error.message}`,
      }));
      if (error.message.includes("permission")) showToast(error.message);
    }
  }

  async function loadCustomerManagement(workspaceId) {
    if (!document.getElementById("customers-tbody")) return;
    const search = document.getElementById("customers-search");
    const consent = document.getElementById("customers-consent-filter");
    bindDebouncedCatalogFilter(search, () => {
      catalogState.customers.page = 1;
      void loadCustomerDirectory(workspaceId).catch((error) => showToast(error.message));
    });
    bindDebouncedCatalogFilter(consent, () => {
      catalogState.customers.page = 1;
      void loadCustomerDirectory(workspaceId).catch((error) => showToast(error.message));
    });
    document.getElementById("customers-prev")?.addEventListener("click", () => {
      catalogState.customers.page = Math.max(1, catalogState.customers.page - 1);
      void loadCustomerDirectory(workspaceId).catch((error) => showToast(error.message));
    });
    document.getElementById("customers-next")?.addEventListener("click", () => {
      catalogState.customers.page += 1;
      void loadCustomerDirectory(workspaceId).catch((error) => showToast(error.message));
    });
    document.getElementById("customers-export").href = `${catalogPath(workspaceId, "customers")}?export=csv`;
    document.getElementById("customers-import")?.addEventListener("change", async (event) => {
      const input = event.currentTarget;
      const file = input.files?.[0];
      if (!file) return;
      try {
        const result = await apiRequest(catalogPath(workspaceId, "import/customers"), {
          method: "POST", body: await file.text(), headers: { "Content-Type": "text/csv" },
        });
        showToast(`Imported or matched ${result.imported} customer record${result.imported === 1 ? "" : "s"}.`);
        await loadCustomerDirectory(workspaceId);
      } catch (error) {
        showToast(error.message);
      } finally { input.value = ""; }
    });
    document.getElementById("customer-create")?.addEventListener("click", async () => {
      try {
        const result = await apiRequest(catalogPath(workspaceId, "customers"), {
          method: "POST",
          body: JSON.stringify({
            name: document.getElementById("customer-name").value.trim(),
            email: document.getElementById("customer-email").value.trim(),
            phone: document.getElementById("customer-phone").value.trim(),
            consentStatus: document.getElementById("customer-consent").value,
          }),
        });
        ["customer-name", "customer-email", "customer-phone"].forEach((id) => { document.getElementById(id).value = ""; });
        document.getElementById("customer-consent").value = "unknown";
        await loadCustomerDirectory(workspaceId);
        showToast(result.merged ? "Existing customer matched and updated." : "Customer saved.");
      } catch (error) { showToast(error.message); }
    });
    document.getElementById("customers-tbody")?.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.dataset.customerView) {
        await openCustomerHistory(workspaceId, button.dataset.customerView);
      } else if (button.dataset.customerErase) {
        const customer = catalogState.customers.items.find((item) => String(item.id) === button.dataset.customerErase);
        if (!customer || !confirm(`Permanently erase contact details for ${customer.name || "this customer"}? Order and review records will be retained.`)) return;
        try {
          await apiRequest(catalogPath(workspaceId, "customers", `/${encodeURIComponent(button.dataset.customerErase)}`), { method: "DELETE" });
          await loadCustomerDirectory(workspaceId);
          showToast("Customer contact details erased.");
        } catch (error) { showToast(error.message); }
      }
    });
    document.getElementById("customers-tbody")?.addEventListener("change", async (event) => {
      const select = event.target.closest("select[data-customer-consent]");
      if (!select) return;
      try {
        await apiRequest(catalogPath(workspaceId, "customers", `/${encodeURIComponent(select.dataset.customerConsent)}`), {
          method: "PATCH", body: JSON.stringify({ consentStatus: select.value }),
        });
        showToast("Consent status saved.");
      } catch (error) { showToast(error.message); }
    });
    document.getElementById("customer-details-close")?.addEventListener("click", () => {
      document.getElementById("customer-details").hidden = true;
      activeCatalogCustomerId = null;
    });
    document.getElementById("customer-details")?.addEventListener("click", (event) => {
      if (event.target.id === "customer-details") event.currentTarget.hidden = true;
    });
    document.getElementById("customer-interaction-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!activeCatalogCustomerId) return showToast("Select a customer first.");
      try {
        await apiRequest(catalogPath(workspaceId, "customers",
          `/${encodeURIComponent(activeCatalogCustomerId)}/interactions`), {
          method: "POST",
          body: JSON.stringify({
            type: document.getElementById("customer-interaction-type").value,
            summary: document.getElementById("customer-interaction-summary").value.trim(),
            locationId: document.getElementById("customer-interaction-location").value || null,
          }),
        });
        document.getElementById("customer-interaction-summary").value = "";
        await openCustomerHistory(workspaceId, activeCatalogCustomerId);
        showToast("Customer interaction saved.");
      } catch (error) { showToast(error.message); }
    });
    const locationResult = await apiRequest(catalogPath(workspaceId, "locations?pageSize=100&status=active"));
    fillSelect(document.getElementById("customer-interaction-location"), locationResult.locations || [], "Workspace-wide interaction (owners/admins)");
    await loadCustomerDirectory(workspaceId);
  }

  async function loadWorkspaceSettings(workspaceId, workspaceName) {
    const result = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/settings`);
    const settings = result.settings || {};
    const name = document.getElementById("ws-name");
    if (name) name.value = result.workspaceName || settings.workspaceName || workspaceName;
    const timezone = document.getElementById("ws-tz");
    if (timezone && settings.timezone) timezone.value = settings.timezone;
    const language = document.getElementById("ws-lang");
    if (language && settings.language) language.value = settings.language;
    try {
      const privacy = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/privacy/retention`);
      const retention = privacy.retention || {};
      const retentionField = document.getElementById("privacy-retention-days");
      const legalHoldField = document.getElementById("privacy-legal-hold");
      if (retentionField) retentionField.value = Number(retention.retention_days || 2555);
      if (legalHoldField) legalHoldField.checked = retention.legal_hold === true;
    } catch (error) {
      showToast(error.message);
    }
  }

  async function loadSubscriptionBilling(workspaceId) {
    const root = `/api/workspaces/${encodeURIComponent(workspaceId)}/billing`;
    const status = document.getElementById("billing-status");
    try {
      const result = await apiRequest(`${root}/overview`);
      const subscription = result.subscription || {};
      const planName = subscription.plan_name || "Free";
      setText("#billing-plan-name", planName);
      setText("#billing-plan-status", (subscription.status || "inactive").replaceAll("_", " "));
      const cycle = subscription.billing_cycle || "monthly";
      const cycleLabel = cycle === "annual" ? "annual" : "monthly";
      const renewal = subscription.current_period_end
        ? `Billed ${cycleLabel} · Next renewal ${new Date(subscription.current_period_end).toLocaleDateString()}`
        : `Billed ${cycleLabel} · Renewal date not reported`;
      setText("#billing-renewal", renewal);
      const amount = cycle === "annual"
        ? subscription.annual_amount_minor
        : subscription.monthly_amount_minor;
      setText("#billing-plan-price", amount === null || amount === undefined
        ? "Price not configured"
        : `${subscription.plan_currency === "INR" ? "₹" : `${subscription.plan_currency || "—"} `}${(Number(amount) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2})} / ${cycle === "annual" ? "year" : "month"}`);

      const usageContainer = document.getElementById("billing-usage");
      usageContainer.replaceChildren();
      const usageMap = new Map((result.usage || []).map((item) => [item.feature_key, Number(item.used)]));
      const entitlements = subscription.entitlements || {};
      const priority = ["monthly_review_invitations", "locations", "team_members", "products", "widgets"];
      priority.forEach((key) => {
        if (!(key in entitlements) && key !== "monthly_review_invitations") return;
        const limit = entitlements[key];
        const used = usageMap.get(key) || 0;
        const label = {
          monthly_review_invitations: "Monthly invitations",
          locations: "Locations",
          team_members: "Team members",
          products: "Products",
          widgets: "Website widgets",
        }[key];
        const item = document.createElement("div");
        item.className = "flex flex-col gap-1.5";
        const limitText = limit === -1 ? "Unlimited" : String(limit);
        const text = document.createElement("div");
        text.className = "flex items-center justify-between gap-2";
        const name = document.createElement("span");
        name.className = "text-sm text-secondary-text";
        name.textContent = label;
        const value = document.createElement("span");
        value.className = "text-sm tabular-nums";
        value.textContent = `${used} / ${limitText}`;
        text.append(name, value);
        const track = document.createElement("div");
        track.className = "h-2 w-full overflow-hidden rounded-full bg-surface-hover";
        const bar = document.createElement("div");
        bar.className = "h-full rounded-full bg-primary";
        const percentage = typeof limit === "number" && limit > 0
          ? Math.min(100, Math.max(0, used / limit * 100))
          : 0;
        bar.style.width = `${percentage}%`;
        track.append(bar);
        item.append(text, track);
        usageContainer.append(item);
      });

      const providerStatus = document.getElementById("billing-provider-status");
      if (providerStatus) {
        providerStatus.textContent = result.provider.configured
          ? `Razorpay is configured in ${result.provider.testMode ? "test" : "live"} mode. Activation requires a verified webhook.`
          : "Razorpay is not configured. Set RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. No payment is attempted.";
      }

      const planSelect = document.getElementById("billing-plan-select");
      planSelect.replaceChildren();
      (result.plans || []).forEach((plan) => {
        const option = document.createElement("option");
        option.value = plan.code;
        const amountMinor = cycle === "annual" ? plan.annual_amount_minor : plan.monthly_amount_minor;
        const priceText = amountMinor === 0
          ? "₹0"
          : amountMinor === null
            ? "Price not configured"
            : `${plan.currency === "INR" ? "₹" : `${plan.currency} `}${(Number(amountMinor) / 100).toFixed(2)}`;
        option.textContent = `${plan.name} · ${priceText} / ${cycle === "annual" ? "year" : "month"}`;
        option.selected = plan.code === (subscription.plan_code || "");
        planSelect.append(option);
      });

      const comparison = document.getElementById("billing-plan-comparison");
      comparison.replaceChildren();
      (result.plans || []).forEach((plan) => {
        const card = document.createElement("article");
        card.className = "rounded border border-border p-4";
        const title = document.createElement("h4");
        title.className = "font-semibold";
        title.textContent = plan.name;
        const description = document.createElement("p");
        description.className = "mt-1 text-sm text-secondary-text";
        description.textContent = plan.description || "No plan description configured.";
        const limits = document.createElement("ul");
        limits.className = "mt-3 grid gap-1 text-sm";
        Object.entries(plan.entitlements || {}).forEach(([key, value]) => {
          if (!Object.prototype.hasOwnProperty.call({
            monthly_review_invitations: true,
            locations: true,
            team_members: true,
            widgets: true,
            campaigns: true,
            automations: true,
            report_exports: true,
          }, key)) return;
          const line = document.createElement("li");
          const label = key.replaceAll("_", " ");
          line.textContent = `${label}: ${value === -1 ? "Unlimited" : value === true ? "Included" : value === false ? "Not included" : value}`;
          limits.append(line);
        });
        card.append(title, description, limits);
        comparison.append(card);
      });

      const profile = result.billingProfile;
      if (profile) {
        document.getElementById("billing-name").value = profile.billing_name || "";
        document.getElementById("billing-email").value = profile.billing_email || "";
        document.getElementById("billing-phone").value = profile.billing_phone || "";
        document.getElementById("billing-gstin").value = profile.gstin || "";
        document.getElementById("billing-address").value = profile.address
          ? Object.values(profile.address).filter(Boolean).join(", ")
          : "";
        document.getElementById("billing-tax-exempt").checked = profile.tax_exempt === true;
      }

      const tbody = document.getElementById("billing-invoice-tbody");
      tbody.replaceChildren();
      if (!(result.invoices || []).length) {
        appendEmptyRow(tbody, 5, "No transactions or invoices have been recorded.");
      } else {
        result.invoices.forEach((invoice) => {
          const row = document.createElement("tr");
          row.className = "hover:bg-surface-hover";
          const reference = invoice.invoice_reference || invoice.provider_reference || `#${invoice.id}`;
          const date = invoice.created_at ? new Date(invoice.created_at).toLocaleDateString() : "—";
          const amount = Number(invoice.amount_minor || 0);
          const amountText = `${invoice.currency === "INR" ? "₹" : `${invoice.currency || "—"} `}${(amount / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
          [reference, date, amountText, invoice.status || "pending"].forEach((value, index) => {
            const cell = document.createElement("td");
            cell.className = `px-4 py-3.5 ${index >= 2 ? "text-right tabular-nums" : ""}`;
            cell.textContent = value;
            row.append(cell);
          });
          const downloadCell = document.createElement("td");
          downloadCell.className = "px-4 py-3.5 text-right";
          const download = document.createElement("a");
          download.className = "text-primary hover:text-primary-hover";
          download.textContent = "PDF";
          download.href = `/api/workspaces/${encodeURIComponent(workspaceId)}/billing/invoices/${encodeURIComponent(invoice.id)}`;
          download.setAttribute("download", "");
          downloadCell.append(download);
          const evidenceInput = document.createElement("input");
          evidenceInput.type = "file";
          evidenceInput.accept = "application/pdf,image/jpeg,image/png";
          evidenceInput.className = "sr-only";
          evidenceInput.setAttribute("aria-label", `Choose an invoice or receipt for ${reference}`);
          const evidenceStatus = document.createElement("span");
          evidenceStatus.className = "block text-xs text-secondary-text";
          evidenceStatus.setAttribute("role", "status");
          const attachButton = (kind) => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "ml-2 text-primary hover:text-primary-hover";
            button.textContent = kind === "invoice" ? "Attach invoice" : "Attach receipt";
            button.addEventListener("click", () => {
              evidenceInput.dataset.evidenceKind = kind;
              evidenceInput.click();
            });
            return button;
          };
          evidenceInput.addEventListener("change", async () => {
            const file = evidenceInput.files?.[0];
            const kind = evidenceInput.dataset.evidenceKind;
            evidenceInput.value = "";
            if (!file || !["invoice", "receipt"].includes(kind)) return;
            evidenceStatus.textContent = "Uploading and scanning…";
            try {
              await uploadBusinessEvidence(workspaceId, kind, invoice.id, file);
              evidenceStatus.textContent = "Document securely stored and scanned.";
            } catch (error) {
              evidenceStatus.textContent = error instanceof Error ? error.message : "The document upload failed.";
            }
          });
          downloadCell.append(
            evidenceInput,
            attachButton("invoice"),
            attachButton("receipt"),
            evidenceStatus,
          );
          row.append(downloadCell);
          tbody.append(row);
        });
      }
      document.getElementById("billing-reactivate-btn").classList.toggle(
        "hidden",
        !subscription.cancel_at_period_end,
      );
      if (status) status.textContent = `Current plan: ${planName}. Public review rankings and moderation rights are independent of subscription status.`;
    } catch (error) {
      if (status) status.textContent = `Billing data could not be loaded: ${error.message}`;
      throw error;
    }
  }

  async function loadReputationTools(workspaceId) {
    const root = `/api/workspaces/${encodeURIComponent(workspaceId)}/widgets`;
    const status = document.getElementById("reputation-tools-status");
    try {
      const [{ definitions }, { installations }] = await Promise.all([
        apiRequest(`${root}/definitions`),
        apiRequest(`${root}/installations`),
      ]);
      const cards = document.getElementById("widget-cards");
      if (cards) {
        cards.replaceChildren();
        if (!definitions.length) {
          const empty = document.createElement("p");
          empty.className = "rounded border border-border bg-surface p-5 text-sm text-secondary-text";
          empty.textContent = "No widgets have been created. Create a widget to preview real public reviews.";
          cards.append(empty);
        }
        definitions.forEach((widget) => {
          const card = document.createElement("article");
          card.className = "bg-surface border border-border rounded-md p-5 shadow-sm";
          const title = document.createElement("h3");
          title.className = "font-headline text-headline-sm text-on-surface";
          title.textContent = widget.name;
          const detail = document.createElement("p");
          detail.className = "mt-2 text-sm text-secondary-text";
          detail.textContent = `${widget.widget_type.replaceAll("_", " ")} · ${widget.status} · ${Number(widget.impressions_30d || 0).toLocaleString()} impressions in 30 days`;
          const link = document.createElement("a");
          link.href = `/screens/website_widget_customisation.html?widgetId=${encodeURIComponent(widget.id)}`;
          link.className = "mt-4 inline-flex text-sm font-medium text-primary hover:text-primary-hover";
          link.textContent = "Configure widget";
          card.append(title, detail, link);
          cards.append(card);
        });
      }
      const tbody = document.getElementById("widget-installations-tbody");
      if (tbody) {
        if (!installations.length) appendEmptyRow(tbody, 4, "No website installations have been registered.");
        else tbody.replaceChildren(...installations.map((installation) => {
          const row = document.createElement("tr");
          row.className = "hover:bg-surface-hover";
          const values = [
            installation.widget_name,
            installation.domain,
            `${Number(installation.impressions_30d || 0).toLocaleString()} / ${Number(installation.interactions_30d || 0).toLocaleString()}`,
            installation.status === "active" ? "Verified · active" : installation.status,
          ];
          for (const value of values) {
            const cell = document.createElement("td");
            cell.className = "px-4 py-3.5 text-sm text-on-surface";
            cell.textContent = value || "—";
            row.append(cell);
          }
          return row;
        }));
      }
      if (status) status.textContent = `${definitions.length} widget${definitions.length === 1 ? "" : "s"} · ${installations.length} website installation${installations.length === 1 ? "" : "s"}. Usage reflects tracked events only.`;
    } catch (error) {
      if (status) status.textContent = `Widget data could not be loaded: ${error.message}`;
      throw error;
    }
  }

  let widgetBuilderState = { workspaceId: null, options: null, widget: null, installations: [], embedCode: "" };
  let widgetPreviewTimer;
  let widgetPreviewSequence = 0;
  const widgetTypeLabels = {
    rating_badge: "Overall business rating badge",
    compact_rating: "Compact star rating",
    review_carousel: "Review carousel",
    review_grid: "Review grid",
    review_feed: "Full review feed",
    product_reviews: "Product ratings and reviews",
    service_reviews: "Service reviews",
    photo_video_reviews: "Photo and video reviews",
    verified_purchase_reviews: "Verified purchase reviews",
    experience_summary: "Customer experience summary",
    floating_review_badge: "Floating review badge",
    write_review_button: "Write a Review button",
    customer_qa: "Customer Q&A",
    customer_resolution_showcase: "Customer resolution showcase",
  };

  function widgetConfigFromForm() {
    const scopeType = document.getElementById("widget-scope-type").value;
    return {
      name: document.getElementById("widget-name").value.trim(),
      scope: {
        type: scopeType,
        id: scopeType === "business" ? null : document.getElementById("widget-scope-id").value,
      },
      theme: document.getElementById("widget-theme").value,
      font: document.getElementById("widget-font").value,
      layout: document.getElementById("widget-layout").value,
      accentColor: document.getElementById("widget-accent").value,
      backgroundColor: document.getElementById("widget-background").value,
      textColor: document.getElementById("widget-text-color").value,
      width: Number(document.getElementById("widget-width").value),
      maxReviews: Number(document.getElementById("widget-max-reviews").value),
      spacing: Number(document.getElementById("widget-spacing").value),
      borderRadius: Number(document.getElementById("widget-radius").value),
      filter: document.getElementById("widget-filter").value,
      reviewUrl: document.getElementById("widget-review-url").value.trim(),
      showDate: document.getElementById("widget-show-date").checked,
      showVerified: document.getElementById("widget-show-verified").checked,
      showResponses: document.getElementById("widget-show-responses").checked,
      showMedia: document.getElementById("widget-show-media").checked,
    };
  }

  function applyWidgetConfiguration(widget) {
    widgetBuilderState.widget = widget;
    if (!widget) return;
    const config = widget.configuration || {};
    document.getElementById("widget-name").value = widget.name || "";
    document.getElementById("widget-type").value = widget.widget_type;
    document.getElementById("widget-scope-type").value = config.scope?.type || "business";
    populateWidgetEntities();
    if (config.scope?.id) document.getElementById("widget-scope-id").value = String(config.scope.id);
    for (const [id, value] of [
      ["widget-theme", config.theme || "light"], ["widget-font", config.font || "system"],
      ["widget-layout", config.layout || "inline"], ["widget-accent", config.accentColor || "#3157d5"],
      ["widget-background", config.backgroundColor || "#ffffff"], ["widget-text-color", config.textColor || "#202124"],
      ["widget-width", config.width || 720], ["widget-max-reviews", config.maxReviews || 4],
      ["widget-spacing", config.spacing || 16], ["widget-radius", config.borderRadius ?? 12],
      ["widget-filter", config.filter || "all"], ["widget-review-url", config.reviewUrl || ""],
      ["widget-show-date", config.showDate !== false], ["widget-show-verified", config.showVerified !== false],
      ["widget-show-responses", config.showResponses !== false], ["widget-show-media", config.showMedia !== false],
    ]) {
      const field = document.getElementById(id);
      if (!field) continue;
      if (field.type === "checkbox") field.checked = Boolean(value);
      else field.value = value;
    }
    const url = new URL(location.href);
    if (widget.id) url.searchParams.set("widgetId", widget.id);
    history.replaceState(null, "", url);
  }

  function populateWidgetEntities() {
    const type = document.getElementById("widget-scope-type").value;
    const select = document.getElementById("widget-scope-id");
    const collection = type === "product" ? widgetBuilderState.options?.products
      : type === "service" ? widgetBuilderState.options?.services
        : type === "location" ? widgetBuilderState.options?.locations : [];
    select.replaceChildren(new Option(type === "business" ? "All business reviews" : `Choose ${type}`, ""));
    (collection || []).forEach((item) => {
      const option = new Option(`${item.name}${item.review_count === undefined ? "" : ` · ${item.review_count} reviews`}`, String(item.id));
      select.append(option);
    });
    select.disabled = type === "business";
  }

  function renderWidgetBuilderPreview(data) {
    const container = document.getElementById("widget-preview-content");
    if (!container) return;
    container.replaceChildren();
    const config = data.widget.configuration;
    const outer = document.createElement("section");
    outer.className = "mx-auto rounded border p-4";
    outer.style.maxWidth = `${config.width}px`;
    outer.style.borderRadius = `${config.borderRadius}px`;
    outer.style.padding = `${config.spacing}px`;
    outer.style.color = config.textColor;
    outer.style.backgroundColor = config.backgroundColor;
    outer.style.fontFamily = config.font === "serif" ? "Georgia, serif" : config.font === "inter" ? "Inter, sans-serif" : "system-ui, sans-serif";
    const title = document.createElement("h3");
    title.className = "font-semibold";
    title.textContent = data.businessName;
    outer.append(title);
    if (data.averageRating !== null) {
      const rating = document.createElement("p");
      rating.className = "mt-1 text-sm";
      rating.textContent = `★ ${Number(data.averageRating).toFixed(1)} / 5 · ${Number(data.reviewCount).toLocaleString()} published reviews`;
      rating.style.color = config.accentColor;
      outer.append(rating);
    } else {
      const empty = document.createElement("p");
      empty.className = "mt-2 text-sm text-secondary-text";
      empty.textContent = "No published reviews yet. This is a genuine empty state.";
      outer.append(empty);
    }
    if (data.displayLabel) {
      const label = document.createElement("p");
      label.className = "mt-2 text-xs text-secondary-text";
      label.textContent = data.displayLabel;
      outer.append(label);
    }
    if (data.widget.type === "experience_summary") {
      data.experienceDimensions.forEach((item) => {
        const row = document.createElement("p");
        row.className = "mt-2 text-sm";
        row.textContent = `${item.name}: ${item.average}/5 · ${item.sample_size} responses`;
        outer.append(row);
      });
    } else if (data.widget.type === "customer_qa") {
      data.questions.forEach((item) => {
        const row = document.createElement("div");
        row.className = "mt-3 border-t border-border pt-3";
        const question = document.createElement("p");
        question.className = "font-medium";
        question.textContent = item.question;
        const answer = document.createElement("p");
        answer.className = "mt-1 text-sm";
        answer.textContent = item.answer;
        row.append(question, answer);
        outer.append(row);
      });
    } else {
      const reviews = document.createElement("div");
      reviews.className = "mt-4 grid gap-3";
      data.reviews.forEach((review) => {
        const card = document.createElement("article");
        card.className = "rounded border border-border p-3";
        const score = document.createElement("p");
        score.className = "text-xs font-medium";
        score.textContent = `${review.rating}/5${config.showVerified && review.verifiedPurchase ? " · Verified purchase" : ""}`;
        score.style.color = config.accentColor;
        card.append(score);
        if (review.title) {
          const heading = document.createElement("h4");
          heading.className = "mt-1 font-medium";
          heading.textContent = review.title;
          card.append(heading);
        }
        const body = document.createElement("p");
        body.className = "mt-1 whitespace-pre-wrap text-sm";
        body.textContent = review.body;
        card.append(body);
        if (config.showResponses && review.businessResponse) {
          const response = document.createElement("p");
          response.className = "mt-2 border-l-2 border-primary pl-2 text-xs";
          response.textContent = `Business response: ${review.businessResponse}`;
          card.append(response);
        }
        if (config.showMedia && review.media?.length) {
          const mediaLabel = document.createElement("p");
          mediaLabel.className = "mt-2 text-xs text-secondary-text";
          mediaLabel.textContent = `${review.media.length} public customer media item${review.media.length === 1 ? "" : "s"}`;
          card.append(mediaLabel);
        }
        reviews.append(card);
      });
      outer.append(reviews);
    }
    const powered = document.createElement("p");
    powered.className = "mt-4 text-right text-xs text-secondary-text";
    powered.textContent = "View VERITY review source · Powered by VERITY";
    outer.append(powered);
    container.append(outer);
  }

  async function refreshWidgetBuilderPreview() {
    clearTimeout(widgetPreviewTimer);
    const sequence = ++widgetPreviewSequence;
    widgetPreviewTimer = setTimeout(async () => {
      const type = document.getElementById("widget-type").value;
      const config = widgetConfigFromForm();
      const status = document.getElementById("widget-status");
      try {
        const result = await apiRequest(`/api/workspaces/${encodeURIComponent(widgetBuilderState.workspaceId)}/widgets/preview`, {
          method: "POST",
          body: JSON.stringify({ widgetType: type, configuration: config }),
        });
        if (sequence !== widgetPreviewSequence) return;
        renderWidgetBuilderPreview(result.preview);
        if (status && !widgetBuilderState.widget) status.textContent = "Previewing actual published reviews. Save this configuration to keep it.";
      } catch (error) {
        if (sequence !== widgetPreviewSequence) return;
        if (status) status.textContent = `Preview unavailable: ${error.message}`;
      }
    }, 140);
  }

  function renderWidgetInstallations() {
    const list = document.getElementById("widget-installations");
    if (!list) return;
    list.replaceChildren();
    const items = widgetBuilderState.installations.filter((item) =>
      !widgetBuilderState.widget || String(item.widget_id) === String(widgetBuilderState.widget.id));
    if (!items.length) {
      const empty = document.createElement("li");
      empty.className = "text-secondary-text";
      empty.textContent = "No registered websites for this widget.";
      list.append(empty);
      return;
    }
    items.forEach((installation) => {
      const row = document.createElement("li");
      row.className = "flex flex-wrap items-center justify-between gap-2 rounded border border-border p-3";
      const detail = document.createElement("span");
      detail.textContent = `${installation.domain} · ${installation.status} · ${Number(installation.impressions_30d || 0)} impressions / ${Number(installation.interactions_30d || 0)} interactions (30d)`;
      const actions = document.createElement("span");
      actions.className = "flex gap-2";
      const rotate = document.createElement("button");
      rotate.type = "button";
      rotate.dataset.widgetAction = "rotate-token";
      rotate.dataset.installationId = installation.id;
      rotate.className = "text-primary underline";
      rotate.textContent = "New embed code";
      const analytics = document.createElement("button");
      analytics.type = "button";
      analytics.dataset.widgetAction = "analytics";
      analytics.dataset.widgetId = installation.widget_id;
      analytics.className = "text-primary underline";
      analytics.textContent = "Usage";
      const disable = document.createElement("button");
      disable.type = "button";
      disable.dataset.widgetAction = "disable-installation";
      disable.dataset.installationId = installation.id;
      disable.className = "text-negative-text underline";
      disable.textContent = "Disable";
      actions.append(rotate, analytics, disable);
      if (installation.last_activity_at) {
        detail.textContent += ` · Last activity ${new Date(installation.last_activity_at).toLocaleString()}`;
      }
      row.append(detail, actions);
      list.append(row);
    });
  }

  async function loadWidgetBuilder(workspaceId) {
    widgetBuilderState = { workspaceId, options: null, widget: null, installations: [], embedCode: "" };
    const status = document.getElementById("widget-status");
    const root = `/api/workspaces/${encodeURIComponent(workspaceId)}/widgets`;
    try {
      const [{ types, products, services, locations, metrics, workspace, signingConfigured }, { definitions }, { installations }] =
        await Promise.all([
          apiRequest(`${root}/options`),
          apiRequest(`${root}/definitions`),
          apiRequest(`${root}/installations`),
        ]);
      widgetBuilderState.options = { types, products, services, locations, metrics, workspace, signingConfigured };
      widgetBuilderState.installations = installations;
      const typeSelect = document.getElementById("widget-type");
      const availability = new Map(types.map((item) => [item.type, item]));
      Array.from(typeSelect.options).forEach((option) => {
        const item = availability.get(option.value);
        option.disabled = !item?.available;
        if (item && !item.available) option.textContent = `${widgetTypeLabels[option.value]} — unavailable`;
      });
      document.getElementById("widget-availability").textContent = types
        .filter((item) => !item.available)
        .map((item) => `${widgetTypeLabels[item.type]}: ${item.reason}`)
        .join(" ");
      const params = new URLSearchParams(location.search);
      const selectedWidget = definitions.find((item) => String(item.id) === params.get("widgetId"));
      if (selectedWidget) {
        applyWidgetConfiguration(selectedWidget);
        document.getElementById("disable-widget-btn").disabled = selectedWidget.status !== "published";
      } else {
        document.getElementById("widget-name").value = `${workspace.business_name || workspace.name} review widget`;
        populateWidgetEntities();
      }
      if (status) {
        status.textContent = signingConfigured
          ? "Widget data is ready. Published widgets require a registered domain to render."
          : "Widget preview and draft saving are available. Publishing requires WIDGET_SIGNING_SECRET (at least 32 characters) on the server.";
      }
      renderWidgetInstallations();
      document.querySelectorAll("#widget-name, #widget-type, #widget-scope-type, #widget-scope-id, #widget-filter, #widget-layout, #widget-theme, #widget-font, #widget-accent, #widget-background, #widget-text-color, #widget-width, #widget-max-reviews, #widget-spacing, #widget-radius, #widget-review-url, #widget-show-date, #widget-show-verified, #widget-show-responses, #widget-show-media")
        .forEach((field) => {
          if (field.dataset.widgetConnected) return;
          field.dataset.widgetConnected = "true";
          field.addEventListener("input", () => void refreshWidgetBuilderPreview());
          field.addEventListener("change", () => {
            if (field.id === "widget-scope-type") populateWidgetEntities();
            if (field.id === "widget-type") {
              const desiredScope = field.value === "product_reviews" ? "product"
                : field.value === "service_reviews" ? "service" : "";
              if (desiredScope) {
                document.getElementById("widget-scope-type").value = desiredScope;
                populateWidgetEntities();
              }
            }
            void refreshWidgetBuilderPreview();
          });
        });
      document.querySelectorAll("[data-widget-preview-size]").forEach((button) => {
        if (button.dataset.widgetConnected) return;
        button.dataset.widgetConnected = "true";
        button.addEventListener("click", () => {
          const width = { desktop: "100%", tablet: "768px", mobile: "375px" }[button.dataset.widgetPreviewSize];
          document.getElementById("widget-preview-content").style.maxWidth = width;
        });
      });
      document.getElementById("register-widget-domain-btn").disabled = !selectedWidget || selectedWidget.status !== "published";
      renderWidgetInstallations();
      await refreshWidgetBuilderPreview();
    } catch (error) {
      if (status) status.textContent = `Widget management could not be loaded: ${error.message}`;
      throw error;
    }
  }

  async function handleWidgetAction(action, button) {
    const { workspaceId, widget } = widgetBuilderState;
    const status = document.getElementById("widget-status");
    const root = `/api/workspaces/${encodeURIComponent(workspaceId)}/widgets`;
    const setStatus = (message) => { if (status) status.textContent = message; };
    try {
      if (action === "save") {
        const widgetType = document.getElementById("widget-type").value;
        const configuration = widgetConfigFromForm();
        if (!configuration.name || configuration.name.length < 2) throw new Error("Enter a widget name of at least two characters.");
        const result = await apiRequest(widget
          ? `${root}/definitions/${encodeURIComponent(widget.id)}`
          : `${root}/definitions`, {
          method: widget ? "PATCH" : "POST",
          body: JSON.stringify({ name: configuration.name, widgetType, configuration }),
        });
        applyWidgetConfiguration(result.widget);
        document.getElementById("disable-widget-btn").disabled = true;
        document.getElementById("register-widget-domain-btn").disabled = true;
        setStatus("Widget draft saved to this workspace.");
        showToast("Widget saved.");
        await refreshWidgetBuilderPreview();
        return;
      }
      if (action === "publish") {
        if (!widget) await handleWidgetAction("save");
        const current = widgetBuilderState.widget;
        if (!current) return;
        const result = await apiRequest(`${root}/definitions/${encodeURIComponent(current.id)}/publish`, { method: "POST" });
        applyWidgetConfiguration(result.widget);
        document.getElementById("disable-widget-btn").disabled = false;
        document.getElementById("register-widget-domain-btn").disabled = false;
        setStatus("Widget published. Register an exact website domain and add its embed code.");
        await loadWidgetBuilder(workspaceId);
        showToast("Widget published.");
        return;
      }
      if (action === "duplicate") {
        if (!widget) throw new Error("Save a widget before duplicating it.");
        const result = await apiRequest(`${root}/definitions/${encodeURIComponent(widget.id)}/duplicate`, { method: "POST" });
        applyWidgetConfiguration(result.widget);
        document.getElementById("disable-widget-btn").disabled = true;
        document.getElementById("register-widget-domain-btn").disabled = true;
        setStatus("A new draft copy was created.");
        showToast("Widget duplicated.");
        await refreshWidgetBuilderPreview();
        return;
      }
      if (action === "disable") {
        if (!widget) throw new Error("Save a widget before disabling it.");
        if (!window.confirm("Disable this widget on all registered websites?")) return;
        const result = await apiRequest(`${root}/definitions/${encodeURIComponent(widget.id)}`, {
          method: "PATCH", body: JSON.stringify({ status: "disabled" }),
        });
        applyWidgetConfiguration(result.widget);
        setStatus("Widget disabled. Existing embeds will stop serving public review data.");
        showToast("Widget disabled.");
        return;
      }
      if (action === "archive") {
        if (!widget) throw new Error("Save a widget before archiving it.");
        if (!window.confirm("Archive this widget? Its event history will be retained.")) return;
        await apiRequest(`${root}/definitions/${encodeURIComponent(widget.id)}`, { method: "DELETE" });
        widgetBuilderState.widget = null;
        const url = new URL(location.href);
        url.searchParams.delete("widgetId");
        history.replaceState(null, "", url);
        setStatus("Widget archived. Its event history is retained.");
        showToast("Widget archived.");
        await loadWidgetBuilder(workspaceId);
        return;
      }
      if (action === "copy") {
        if (!widgetBuilderState.embedCode) throw new Error("Register or rotate a website installation to generate its embed code.");
        await navigator.clipboard.writeText(widgetBuilderState.embedCode);
        showToast("Embed code copied.");
        return;
      }
      if (action === "analytics") {
        const widgetId = button.dataset.widgetId || widget?.id;
        if (!widgetId) throw new Error("Choose a widget to view usage.");
        const result = await apiRequest(`${root}/definitions/${encodeURIComponent(widgetId)}/analytics`);
        const labels = {
          impression: "Impressions",
          review_interaction: "Review interactions",
          profile_click: "Public profile clicks",
          write_review_click: "Write-a-Review clicks",
        };
        const list = document.createElement("ul");
        list.className = "grid gap-2";
        for (const [type, label] of Object.entries(labels)) {
          const item = document.createElement("li");
          const count = result.events.find((event) => event.event_type === type)?.count || 0;
          item.textContent = `${label}: ${Number(count).toLocaleString()}`;
          list.append(item);
        }
        const note = document.createElement("p");
        note.className = "mt-3 text-secondary-text";
        note.textContent = "Attributed review submissions are not counted until a trusted review-submission integration is configured.";
        list.append(note);
        showDialog("Widget usage · last 30 days", list);
        return;
      }
      if (action === "register") {
        if (!widget?.id || widget.status !== "published") throw new Error("Publish this widget before registering a website.");
        const domain = document.getElementById("widget-install-domain").value.trim();
        const result = await apiRequest(`${root}/installations`, {
          method: "POST",
          body: JSON.stringify({ widgetId: widget.id, domain }),
        });
        const embedCode = result.embedCode;
        widgetBuilderState.embedCode = embedCode;
        const code = document.getElementById("widget-embed-code");
        code.textContent = embedCode;
        code.classList.remove("hidden");
        document.getElementById("widget-install-result").textContent = result.instructions;
        document.getElementById("widget-install-domain").value = "";
        showToast("Website registered. Copy the one-time embed code.");
        await loadWidgetBuilder(workspaceId);
        widgetBuilderState.embedCode = embedCode;
        document.getElementById("widget-embed-code").textContent = embedCode;
        document.getElementById("widget-embed-code").classList.remove("hidden");
        return;
      }
      if (action === "rotate-token") {
        const result = await apiRequest(`${root}/installations/${encodeURIComponent(button.dataset.installationId)}/rotate-token`, {
          method: "POST",
        });
        widgetBuilderState.embedCode = result.embedCode;
        const code = document.getElementById("widget-embed-code");
        code.textContent = result.embedCode;
        code.classList.remove("hidden");
        document.getElementById("widget-install-result").textContent = "A new embed token was issued. The previous token is no longer valid.";
        await loadWidgetBuilder(workspaceId);
        return;
      }
      if (action === "disable-installation") {
        if (!window.confirm("Disable this website installation?")) return;
        await apiRequest(`${root}/installations/${encodeURIComponent(button.dataset.installationId)}`, { method: "DELETE" });
        await loadWidgetBuilder(workspaceId);
        showToast("Website installation disabled.");
      }
    } catch (error) {
      setStatus(error.message);
      showToast(error.message);
    }
  }

  function renderMonthlyCharts(result) {
    const monthly = result.monthly || result.trend || [];
    for (const [id, field] of [["chart-rating-view", "average_rating"], ["chart-volume-view", "reviews"]]) {
      const container = document.getElementById(id);
      if (!container) continue;
      container.hidden = false;
      if (!monthly.length) {
        container.replaceChildren(Object.assign(document.createElement("p"), {
          className: "py-12 text-center text-sm text-secondary-text",
          textContent: "No review data is available for this period.",
        }));
        continue;
      }
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 680 220");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", field === "reviews" ? "Review volume by month" : "Average review rating by month");
      svg.setAttribute("class", "w-full h-auto");
      const values = monthly.map((item) => Number(item[field]) || 0);
      const max = Math.max(...values, field === "reviews" ? 1 : 5);
      const min = field === "reviews" ? 0 : Math.min(...values, 1);
      const points = values.map((value, index) => {
        const x = values.length === 1 ? 340 : 48 + index * (608 / (values.length - 1));
        const y = 180 - ((value - min) / Math.max(max - min, 1)) * 140;
        return `${x},${y}`;
      }).join(" ");
      for (const y of [40, 85, 130, 180]) {
        const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", "40");
        line.setAttribute("x2", "660");
        line.setAttribute("y1", String(y));
        line.setAttribute("y2", String(y));
        line.setAttribute("stroke", "#E3E8F2");
        svg.append(line);
      }
      const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      polyline.setAttribute("points", points);
      polyline.setAttribute("fill", "none");
      polyline.setAttribute("stroke", "#2457D6");
      polyline.setAttribute("stroke-width", "3");
      svg.append(polyline);
      monthly.forEach((item, index) => {
        const point = points.split(" ")[index].split(",");
        const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circle.setAttribute("cx", point[0]);
        circle.setAttribute("cy", point[1]);
        circle.setAttribute("r", "5");
        circle.setAttribute("fill", "#2457D6");
        svg.append(circle);
        const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", point[0]);
        label.setAttribute("y", "205");
        label.setAttribute("text-anchor", "middle");
        label.setAttribute("fill", "#5A657A");
        label.setAttribute("font-size", "11");
        label.textContent = new Date(item.month || item.period).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
        svg.append(label);
      });
      container.replaceChildren(svg);
    }
  }

  function renderDashboardBreakdowns(result) {
    const metrics = result.metrics || {};
    const publishedCount = Number(metrics.publishedRangeReviews || 0);
    const verifiedCount = Number(metrics.verifiedReviews || 0);
    const unverifiedCount = Number(metrics.unverifiedReviews || 0);
    const verifiedPercent = publishedCount ? Math.round(verifiedCount / publishedCount * 100) : 0;
    const unverifiedPercent = publishedCount ? 100 - verifiedPercent : 0;
    setText("#verified-summary-percent", publishedCount ? `${verifiedPercent}% verified` : "No published reviews");
    setText("#verified-summary-count", `Verified: ${verifiedCount.toLocaleString()}`);
    setText("#unverified-summary-count", `Unverified: ${unverifiedCount.toLocaleString()}`);
    const verifiedBar = document.getElementById("verified-summary-bar");
    const unverifiedBar = document.getElementById("unverified-summary-bar");
    if (verifiedBar) verifiedBar.style.width = `${verifiedPercent}%`;
    if (unverifiedBar) unverifiedBar.style.width = `${unverifiedPercent}%`;

    const distribution = result.ratingDistribution || [];
    const counts = new Map(distribution.map((item) => [Number(item.rating), Number(item.count)]));
    const total = distribution.reduce((sum, item) => sum + Number(item.count), 0);
    setText("#rating-distribution-total", `${total.toLocaleString()} reviews in selected period`);
    document.querySelectorAll("[data-rating-count]").forEach((countElement) => {
      const rating = Number(countElement.dataset.ratingCount);
      const count = counts.get(rating) || 0;
      countElement.textContent = count.toLocaleString();
      const bar = document.querySelector(`[data-rating-bar="${rating}"]`);
      if (bar) bar.style.width = `${total ? count / total * 100 : 0}%`;
    });
    const sentimentSummary = document.getElementById("dashboard-sentiment-summary");
    if (sentimentSummary) {
      if (!total) {
        sentimentSummary.textContent = "No published reviews in this period yet. Rating-based sentiment will appear when feedback arrives.";
      } else {
        const positive = (counts.get(4) || 0) + (counts.get(5) || 0);
        const neutral = counts.get(3) || 0;
        const negative = (counts.get(1) || 0) + (counts.get(2) || 0);
        sentimentSummary.textContent = `Rating-based: ${positive} positive · ${neutral} neutral · ${negative} negative. Text themes are available in Analytics & Insights.`;
      }
    }
  }

  async function generateDashboardReport(button) {
    const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
    if (!workspaceId) throw new Error("Select a business workspace to generate a report.");
    const range = document.querySelector(".range-btn.bg-primary-light")?.dataset.range || "30d";
    const period = rangeDates(range);
    const reportName = `Reputation report ${period.from.slice(0, 10)} to ${period.to.slice(0, 10)}`;
    button.disabled = true;
    try {
      const { report } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/intelligence/reports`, {
        method: "POST",
        body: JSON.stringify({
          name: reportName,
          reportType: "reputation",
          parameters: period,
        }),
      });
      const exportUrl = `/api/workspaces/${encodeURIComponent(workspaceId)}/intelligence/reports/${encodeURIComponent(report.id)}/export.pdf`;
      const response = await fetch(exportUrl, {
        credentials: "same-origin",
        headers: { "X-Workspace-Id": workspaceId },
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.error || `The PDF report could not be downloaded (${response.status}).`);
      }
      if (!response.headers.get("content-type")?.includes("application/pdf")) {
        throw new Error("The report service did not return a PDF file.");
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const download = document.createElement("a");
      download.href = objectUrl;
      download.download = `${reportName.replaceAll(" ", "-").toLowerCase()}.pdf`;
      download.hidden = true;
      document.body.append(download);
      download.click();
      download.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast("PDF report generated and downloaded.");
    } finally {
      button.disabled = false;
    }
  }

  function analyticsParams(prefix) {
    const params = new URLSearchParams();
    const range = document.getElementById(`${prefix}-range`)?.value ||
      document.getElementById("range-filter")?.value || "90d";
    const from = document.getElementById(`${prefix}-from`)?.value ||
      document.getElementById("analytics-from")?.value || "";
    const to = document.getElementById(`${prefix}-to`)?.value ||
      document.getElementById("analytics-to")?.value || "";
    if (Boolean(from) !== Boolean(to)) throw new Error("Choose both a start and end date.");
    if (from && to) {
      if (from > to) throw new Error("Start date must be on or before end date.");
      params.set("from", new Date(`${from}T00:00:00.000Z`).toISOString());
      params.set("to", new Date(`${to}T23:59:59.999Z`).toISOString());
    } else {
      const dates = rangeDates(range);
      params.set("from", dates.from);
      params.set("to", dates.to);
    }
    const pairs = [
      ["locationId", prefix === "sentiment" ? "sentiment-location" : "location-filter"],
      ["productId", prefix === "sentiment" ? "sentiment-product" : "analytics-product-filter"],
      ["serviceId", prefix === "sentiment" ? "sentiment-service" : "analytics-service-filter"],
    ];
    pairs.forEach(([key, id]) => {
      const value = document.getElementById(id)?.value;
      if (value) params.set(key, value);
    });
    return params;
  }

  function setAnalyticsSelectOptions(id, items, label) {
    const select = document.getElementById(id);
    if (!select) return;
    const current = select.value;
    select.replaceChildren(new Option(label, ""));
    items.forEach((item) => select.append(new Option(item.name, String(item.id))));
    if (items.some((item) => String(item.id) === current)) select.value = current;
  }

  function formatAnalyticsDuration(minutes) {
    if (minutes === null || minutes === undefined || !Number.isFinite(Number(minutes))) return "—";
    const value = Math.max(0, Math.round(Number(minutes)));
    if (value < 60) return `${value} min`;
    const hours = Math.floor(value / 60);
    const remainder = value % 60;
    return `${hours}h ${remainder}m`;
  }

  function formatPeriodChange(value, suffix = "") {
    if (value === null || value === undefined) return "Insufficient comparison data";
    const number = Number(value);
    return `${number > 0 ? "+" : ""}${number}${suffix} vs prior period`;
  }

  function renderAnalyticsInsights(analytics, workspaceId) {
    const target = document.getElementById("analytics-insights");
    if (!target) return;
    target.replaceChildren();
    const build = (title, body, className = "border-border") => {
      const item = document.createElement("div");
      item.className = `rounded border ${className} bg-surface-subtle p-3 text-sm`;
      const heading = document.createElement("strong");
      heading.textContent = title;
      const text = document.createElement("p");
      text.className = "mt-1 text-secondary-text";
      text.textContent = body;
      item.append(heading, text);
      return item;
    };
    const positive = analytics.topics
      .filter((topic) => topic.sentiment.positive > 0)
      .sort((a, b) => b.averageRating - a.averageRating)[0];
    const issue = analytics.recurringIssues[0];
    if (positive) {
      target.append(build(
        "Highest-rated feedback theme",
        `${positive.label}: average ${positive.averageRating.toFixed(2)} / 5 across ${positive.mentions} keyword-matched reviews.`,
        "border-positive",
      ));
    }
    if (issue) {
      const item = build(
        "Recurring issue signal",
        `${issue.label}: ${issue.sentiment.negative} reviews with ratings of 1–2 mention this topic. Check the supporting reviews before taking action.`,
        "border-negative",
      );
      const evidence = issue.supportingReviews[0];
      if (evidence?.id) {
        const createTask = document.createElement("button");
        createTask.type = "button";
        createTask.className = "mt-2 text-left text-primary underline";
        createTask.textContent = "Create resolution task from supporting review";
        createTask.addEventListener("click", () => {
          const categories = {
            quality: "product_quality",
            delivery: "delivery",
            support: "customer_service",
          };
          const summary = `Follow up on recurring feedback about ${issue.label}. ${issue.sentiment.negative} low-rated reviews mention this topic.`;
          void openCreateReviewIssueDialog(workspaceId, evidence.id, summary, categories[issue.id] || "other")
            .catch((error) => showToast(error.message));
        });
        item.append(createTask);
      }
      target.append(item);
    }
    if (!positive && !issue) target.append(build("No recurring themes detected", "There is not enough matching review text in this filtered period."));
    target.append(build("Review insights", analytics.aiAssistant.message));
    const sample = document.getElementById("analytics-insights-sample");
    if (sample) {
      sample.textContent = `${analytics.coverage.analyzedReviews.toLocaleString()} of ${analytics.coverage.totalReviews.toLocaleString()} published reviews analyzed`;
    }
  }

  function renderAnalyticsFingerprint(analytics) {
    const target = document.getElementById("experience-breakdown-list");
    if (!target) return;
    target.replaceChildren();
    if (!analytics.fingerprint.length) {
      target.append(Object.assign(document.createElement("p"), {
        className: "text-sm text-secondary-text",
        textContent: "No published reviews mention these experience dimensions in the selected period.",
      }));
      return;
    }
    analytics.fingerprint.forEach((dimension) => {
      const row = document.createElement("div");
      row.className = "flex flex-col gap-1.5";
      const labelRow = document.createElement("div");
      labelRow.className = "flex items-center justify-between gap-2 text-sm";
      const label = document.createElement("span");
      label.className = "text-on-surface";
      label.textContent = dimension.label;
      const value = document.createElement("span");
      value.className = "tabular-nums text-secondary-text";
      value.textContent = dimension.averageRating === null
        ? `Insufficient rating data · ${dimension.reviewCount} reviews`
        : `${dimension.averageRating.toFixed(2)} / 5 · ${dimension.reviewCount} reviews`;
      labelRow.append(label, value);
      const track = document.createElement("div");
      track.className = "h-2 w-full overflow-hidden rounded-full bg-surface-hover";
      const bar = document.createElement("div");
      bar.className = "h-full rounded-full bg-primary";
      bar.style.width = `${dimension.averageRating === null ? 0 : (dimension.averageRating / 5) * 100}%`;
      track.append(bar);
      row.append(labelRow, track);
      target.append(row);
    });
  }

  function renderAnalyticsTable(bodyId, rows, emptyMessage, metricFields = ["average_rating", "review_count"]) {
    const body = document.getElementById(bodyId);
    if (!body) return;
    body.replaceChildren();
    if (!rows.length) return appendEmptyRow(body, metricFields.length + 1, emptyMessage);
    rows.forEach((item) => {
      const row = document.createElement("tr");
      row.className = "border-b border-border";
      const name = document.createElement("td");
      name.className = "px-4 py-3 text-sm";
      name.textContent = item.name;
      row.append(name);
      metricFields.forEach((field) => {
        const cell = document.createElement("td");
        cell.className = "px-4 py-3 text-right text-sm tabular-nums";
        const value = item[field];
        if (value === null || value === undefined) {
          cell.textContent = "—";
        } else if (field === "average_rating") {
          cell.textContent = `${Number(value).toFixed(2)} / 5`;
        } else if (field === "review_count") {
          cell.textContent = Number(value).toLocaleString();
        } else {
          cell.textContent = `${Number(value)}%`;
        }
        row.append(cell);
      });
      body.append(row);
    });
  }

  function renderAnalyticsRatingDistribution(rows) {
    const target = document.getElementById("analytics-rating-distribution-body");
    if (!target) return;
    target.replaceChildren();
    const counts = new Map(rows.map((item) => [Number(item.rating), Number(item.count)]));
    const maximum = Math.max(0, ...counts.values());
    if (!maximum) {
      target.append(Object.assign(document.createElement("p"), {
        className: "text-sm text-secondary-text",
        textContent: "No published ratings in this period.",
      }));
      return;
    }
    for (let rating = 5; rating >= 1; rating -= 1) {
      const count = counts.get(rating) || 0;
      const row = document.createElement("div");
      row.className = "grid grid-cols-[4rem_1fr_4rem] items-center gap-3 text-sm";
      const label = document.createElement("span");
      label.className = "text-secondary-text";
      label.textContent = `${rating} star${rating === 1 ? "" : "s"}`;
      const track = document.createElement("div");
      track.className = "h-2 overflow-hidden rounded-full bg-surface-hover";
      const fill = document.createElement("div");
      fill.className = "h-full rounded-full bg-primary";
      fill.style.width = `${(count / maximum) * 100}%`;
      track.append(fill);
      const value = document.createElement("span");
      value.className = "text-right tabular-nums text-on-surface";
      value.textContent = count.toLocaleString();
      row.append(label, track, value);
      target.append(row);
    }
  }

  function renderAnalyticsCollection(collection) {
    const metrics = document.getElementById("analytics-collection-metrics");
    const channels = document.getElementById("analytics-collection-channels");
    if (!metrics || !channels) return;
    metrics.replaceChildren();
    channels.replaceChildren();
    const values = [
      ["Invitations", collection.invitations],
      ["Sent", collection.sent],
      ["Delivered", collection.delivered],
      ["Opened", collection.opened],
      ["Completed", collection.completed],
      ["Conversion", collection.conversionRate === null ? "—" : `${collection.conversionRate}%`],
    ];
    values.forEach(([label, value]) => {
      const card = document.createElement("div");
      card.className = "rounded border border-border bg-surface-subtle p-3";
      const title = document.createElement("p");
      title.className = "text-xs text-secondary-text";
      title.textContent = label;
      const count = document.createElement("p");
      count.className = "mt-1 text-lg font-semibold tabular-nums";
      count.textContent = typeof value === "number" ? value.toLocaleString() : value;
      card.append(title, count);
      metrics.append(card);
    });
    if (!collection.byChannel.length) {
      appendEmptyRow(channels, 6, "No invitation events were recorded in this period.");
    }
    collection.byChannel.forEach((item) => {
      const row = document.createElement("tr");
      row.className = "border-b border-border";
      const values = [
        item.channel,
        item.sent.toLocaleString(),
        item.delivered.toLocaleString(),
        item.opened.toLocaleString(),
        item.completed.toLocaleString(),
        item.conversionRate === null ? "—" : `${item.conversionRate}%`,
      ];
      values.forEach((value, index) => {
        const cell = document.createElement("td");
        cell.className = `px-3 py-2 text-sm${index ? " text-right tabular-nums" : ""}`;
        cell.textContent = value;
        row.append(cell);
      });
      channels.append(row);
    });
  }

  function renderAnalyticsOverview(analytics, workspaceId) {
    const metrics = analytics.metrics;
    const verifiedFooter = document.getElementById("analytics-verified-footer");
    const unverifiedFooter = document.getElementById("analytics-unverified-footer");
    const periodFooter = document.getElementById("analytics-period-footer");
    if (verifiedFooter) verifiedFooter.textContent = `Verified (${metrics.verifiedCount.toLocaleString()})`;
    if (unverifiedFooter) {
      unverifiedFooter.textContent = `Unverified (${Math.max(0, metrics.reviewCount - metrics.verifiedCount).toLocaleString()})`;
    }
    if (periodFooter) {
      periodFooter.textContent = `${new Date(analytics.period.from).toLocaleDateString()} – ${new Date(analytics.period.to).toLocaleDateString()}`;
    }
    setText("#kpi-rating", metrics.averageRating === null ? "—" : `${metrics.averageRating.toFixed(2)} / 5`);
    setText("#kpi-rating-note", `${metrics.reviewCount.toLocaleString()} published reviews in this period.`);
    setText("#kpi-verified", metrics.verifiedPercentage === null ? "—" : `${metrics.verifiedPercentage}%`);
    setText("#kpi-verified-note", `${metrics.verifiedCount.toLocaleString()} of ${metrics.reviewCount.toLocaleString()} reviews are verified.`);
    setText("#kpi-response", formatAnalyticsDuration(metrics.averageResponseMinutes));
    setText("#kpi-response-note", metrics.responseRate === null
      ? "No published reviews in this period."
      : `${metrics.responseRate}% response rate · ${metrics.respondedCount} responded.`);
    setText("#kpi-volume", metrics.reviewCount.toLocaleString());
    setText("#kpi-volume-note", `${metrics.unansweredCount.toLocaleString()} published reviews awaiting a response.`);
    const changeNodes = [
      ["#kpi-rating", metrics.periodDifference.averageRating, ""],
      ["#kpi-verified", metrics.periodDifference.verifiedPercentage, " pp"],
      ["#kpi-response", metrics.periodDifference.averageResponseMinutes, " min"],
      ["#kpi-volume", metrics.periodDifference.reviewCount, ""],
    ];
    changeNodes.forEach(([selector, delta, suffix]) => {
      const node = document.querySelector(selector)?.parentElement?.querySelector("span");
      if (node) node.textContent = formatPeriodChange(delta, suffix);
    });
    renderMonthlyCharts(analytics);
    renderAnalyticsFingerprint(analytics);
    renderAnalyticsInsights(analytics, workspaceId);
    renderAnalyticsTable(
      "location-performance-body",
      analytics.locations,
      "No location reviews in this period.",
      ["average_rating", "review_count", "verified_percentage", "response_rate"],
    );
    renderAnalyticsTable("product-performance-body", analytics.products, "No product reviews in this period.");
    renderAnalyticsTable("service-performance-body", analytics.services, "No service reviews in this period.");
    renderAnalyticsRatingDistribution(analytics.ratingDistribution);
    renderAnalyticsCollection(analytics.collection);
    const issues = document.getElementById("analytics-issue-summary");
    if (issues) {
      issues.replaceChildren();
      const heading = document.createElement("h2");
      heading.className = "font-headline text-headline-md";
      heading.textContent = "Customer issue resolution";
      const details = document.createElement("p");
      details.className = "mt-2 text-sm text-secondary-text";
      const resolution = analytics.issues.businessResolutionRate === null
        ? "No linked issues in this period."
        : `${analytics.issues.businessResolvedCount}/${analytics.issues.issueCount} issues business-reported resolved (${analytics.issues.businessResolutionRate}%).`;
      const confirmed = analytics.issues.customerConfirmedCount
        ? `${analytics.issues.customerConfirmedCount} customer-confirmed`
        : "No customer-confirmed resolutions recorded";
      details.textContent = `${resolution} ${confirmed}.`;
      issues.append(heading, details);
    }
    [
      "analytics-kpi-grid",
      "analytics-trend-section",
      "analytics-detail-section",
      "analytics-entity-performance",
      "analytics-rating-distribution",
      "analytics-collection-summary",
      "analytics-issue-summary",
      "reports-centre",
    ].forEach((id) => {
      const element = document.getElementById(id);
      if (element) element.hidden = false;
    });
  }

  function renderSentimentThemes(targetId, topics, sentiment) {
    const target = document.getElementById(targetId);
    if (!target) return;
    target.replaceChildren();
    const filtered = topics
      .filter((topic) => topic.sentiment[sentiment] > 0)
      .sort((a, b) => b.sentiment[sentiment] - a.sentiment[sentiment])
      .slice(0, 4);
    if (!filtered.length) {
      target.append(Object.assign(document.createElement("p"), {
        className: "text-sm text-secondary-text",
        textContent: "No matching feedback themes in this period.",
      }));
      return;
    }
    filtered.forEach((topic) => {
      const card = document.createElement("article");
      card.className = "rounded border border-border bg-surface-subtle p-3.5";
      const title = document.createElement("div");
      title.className = "flex flex-wrap items-center justify-between gap-2 font-medium";
      const name = document.createElement("span");
      name.textContent = topic.label;
      const count = document.createElement("span");
      count.className = "text-xs text-secondary-text";
      count.textContent = `${topic.mentions} mentions · ${topic.sentiment[sentiment]} ${sentiment}-rated`;
      title.append(name, count);
      const evidence = document.createElement("p");
      evidence.className = "mt-2 text-sm text-secondary-text";
      evidence.textContent = topic.supportingReviews[0]?.excerpt || "No review excerpt available.";
      card.append(title, evidence);
      target.append(card);
    });
  }

  function renderSentimentTrend(analytics) {
    const target = document.getElementById("sentiment-trend-chart");
    if (!target) return;
    target.replaceChildren();
    const trend = analytics.sentimentTrend || [];
    if (!trend.length) {
      target.append(Object.assign(document.createElement("p"), {
        className: "py-8 text-center text-sm text-secondary-text",
        textContent: "No published reviews are available for this period.",
      }));
      return;
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 680 220");
    svg.setAttribute("class", "w-full h-auto");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Weekly rating-derived positive, neutral and negative review counts");
    const colors = { positive: "#16865D", neutral: "#D99532", negative: "#D9534F" };
    const max = Math.max(1, ...trend.flatMap((week) => ["positive", "neutral", "negative"].map((key) => week[key])));
    for (const y of [25, 70, 115, 160]) {
      const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
      line.setAttribute("x1", "40");
      line.setAttribute("x2", "660");
      line.setAttribute("y1", String(y));
      line.setAttribute("y2", String(y));
      line.setAttribute("stroke", "#E3E8F2");
      svg.append(line);
    }
    for (const key of ["positive", "neutral", "negative"]) {
      const points = trend.map((week, index) => {
        const x = trend.length === 1 ? 350 : 48 + index * (604 / (trend.length - 1));
        const y = 160 - (Number(week[key]) / max) * 135;
        return `${x},${y}`;
      });
      const path = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
      path.setAttribute("points", points.join(" "));
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", colors[key]);
      path.setAttribute("stroke-width", "2.5");
      svg.append(path);
    }
    trend.forEach((week, index) => {
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", String(trend.length === 1 ? 350 : 48 + index * (604 / (trend.length - 1))));
      label.setAttribute("y", "195");
      label.setAttribute("text-anchor", "middle");
      label.setAttribute("fill", "#5A657A");
      label.setAttribute("font-size", "10");
      label.textContent = new Date(week.week).toLocaleDateString(undefined, { month: "short", day: "numeric" });
      svg.append(label);
    });
    target.append(svg);
    const coverage = document.getElementById("sentiment-trend-coverage");
    if (coverage) {
      coverage.textContent = analytics.coverage.sampled
        ? `Trend is based on the most recent ${analytics.coverage.analyzedReviews.toLocaleString()} of ${analytics.coverage.totalReviews.toLocaleString()} matching published reviews.`
        : `${analytics.coverage.analyzedReviews.toLocaleString()} matching published reviews analyzed.`;
    }
  }

  function renderSentimentPage(analytics) {
    for (const key of ["positive", "neutral", "negative"]) {
      const value = analytics.sentiment[key];
      setText(`#sentiment-${key}-percent`, value.percentage === null ? "Insufficient data" : `${value.percentage}%`);
      setText(`#sentiment-${key}-count`, `${value.count.toLocaleString()} reviews`);
      const bar = document.querySelector(`[data-sentiment-bar="${key}"]`);
      if (bar) bar.style.width = `${value.percentage === null ? 0 : value.percentage}%`;
    }
    renderSentimentThemes("sentiment-positive-themes", analytics.topics, "positive");
    renderSentimentThemes("sentiment-negative-themes", analytics.topics, "negative");
    renderSentimentTrend(analytics);
    const topicBody = document.getElementById("sentiment-topic-body");
    if (topicBody) {
      topicBody.replaceChildren();
      if (!analytics.topics.length) appendEmptyRow(topicBody, 5, "No published review text matched these topics.");
      analytics.topics.forEach((topic) => {
        const row = document.createElement("tr");
        row.dataset.topicCat = topic.id;
        const name = document.createElement("td");
        name.className = "px-4 py-3.5 text-sm font-medium";
        name.textContent = topic.label;
        const mentions = document.createElement("td");
        mentions.className = "px-4 py-3.5 text-right text-sm tabular-nums";
        mentions.textContent = topic.mentions.toLocaleString();
        const rating = document.createElement("td");
        rating.className = "px-4 py-3.5 text-right text-sm tabular-nums";
        rating.textContent = topic.averageRating === null ? "—" : `${topic.averageRating.toFixed(2)} / 5`;
        const split = document.createElement("td");
        split.className = "px-4 py-3.5 text-sm";
        split.textContent = topic.sentiment.positivePercent === null
          ? "Insufficient sample (<5)"
          : `Positive ${topic.sentiment.positivePercent}% · Neutral ${topic.sentiment.neutralPercent}% · Negative ${topic.sentiment.negativePercent}%`;
        const evidence = document.createElement("td");
        evidence.className = "px-4 py-3.5 text-sm text-secondary-text";
        const excerptText = document.createElement("p");
        excerptText.textContent = topic.supportingReviews[0]?.excerpt || "No review excerpt.";
        evidence.append(excerptText);
        const review = topic.supportingReviews[0];
        if (review?.id) {
          const link = document.createElement("a");
          link.className = "mt-1 inline-block text-primary underline";
          link.href = `/screens/review_detail_response.html?reviewId=${encodeURIComponent(review.id)}`;
          link.textContent = `Open supporting review #${review.id}`;
          evidence.append(link);
        }
        row.append(name, mentions, rating, split, evidence);
        topicBody.append(row);
      });
    }
    document.getElementById("sentiment-distribution").hidden = false;
    document.getElementById("sentiment-trend-section").hidden = false;
    document.getElementById("sentiment-method-notice").hidden = false;
    document.getElementById("sentiment-theme-section").hidden = false;
    document.getElementById("sentiment-topics-section").hidden = false;
  }

  async function loadAnalyticsReports(workspaceId) {
    const body = document.getElementById("analytics-reports-body");
    if (!body) return;
    const result = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/intelligence/reports`);
    body.replaceChildren();
    if (!result.reports.length) return appendEmptyRow(body, 4, "No reports generated yet.");
    result.reports.forEach((report) => {
      const row = document.createElement("tr");
      row.className = "border-b border-border";
      const values = [report.name, report.report_type, new Date(report.created_at).toLocaleString()];
      values.forEach((value) => {
        const cell = document.createElement("td");
        cell.className = "px-3 py-2 text-sm";
        cell.textContent = value;
        row.append(cell);
      });
      const downloads = document.createElement("td");
      downloads.className = "px-3 py-2 text-sm";
      ["csv", "pdf"].forEach((format) => {
        const link = document.createElement("a");
        link.className = "mr-3 text-primary underline";
        link.href = `/api/workspaces/${encodeURIComponent(workspaceId)}/intelligence/reports/${encodeURIComponent(report.id)}/export.${format}`;
        link.textContent = format.toUpperCase();
        downloads.append(link);
      });
      row.append(downloads);
      body.append(row);
    });
  }

  async function loadAnalyticsPageData(workspaceId, sentimentPage = false) {
    const status = document.getElementById(sentimentPage ? "sentiment-page-status" : "analytics-page-status");
    const prefix = sentimentPage ? "sentiment" : "analytics";
    const api = `/api/workspaces/${encodeURIComponent(workspaceId)}/intelligence/analytics`;
    try {
      if (status) status.textContent = "Loading calculated workspace data…";
      const params = analyticsParams(prefix);
      const { analytics } = await apiRequest(`${api}?${params}`);
      const options = analytics.filterOptions;
      setAnalyticsSelectOptions(sentimentPage ? "sentiment-location" : "location-filter", options.locations, "All locations");
      setAnalyticsSelectOptions(sentimentPage ? "sentiment-product" : "analytics-product-filter", options.products, "All products");
      setAnalyticsSelectOptions(sentimentPage ? "sentiment-service" : "analytics-service-filter", options.services, "All services");
      if (sentimentPage) {
        renderSentimentPage(analytics);
      } else {
        renderAnalyticsOverview(analytics, workspaceId);
        await loadAnalyticsReports(workspaceId);
      }
      if (status) {
        const period = `${new Date(analytics.period.from).toLocaleDateString()} – ${new Date(analytics.period.to).toLocaleDateString()}`;
        const sample = analytics.coverage;
        status.textContent = `${period} · ${analytics.metrics.reviewCount.toLocaleString()} published reviews · ${sample.percentage}% of matching review text analyzed. Percentages below five reviews are suppressed.`;
      }
      const badge = document.getElementById(sentimentPage ? "sentiment-data-badge" : "analytics-data-badge");
      if (badge) badge.textContent = analytics.sentiment.method === "rating-derived" ? "Calculated workspace data" : "Workspace metrics";
      const controls = sentimentPage
        ? ["sentiment-location", "sentiment-product", "sentiment-service", "sentiment-range", "sentiment-from", "sentiment-to"]
        : ["location-filter", "analytics-product-filter", "analytics-service-filter", "range-filter", "analytics-from", "analytics-to"];
      controls.forEach((id) => {
        const control = document.getElementById(id);
        if (control && !control.dataset.analyticsConnected) {
          control.dataset.analyticsConnected = "true";
          control.addEventListener("change", () => void loadAnalyticsPageData(workspaceId, sentimentPage));
        }
      });
      if (!sentimentPage) {
        const exportButton = document.getElementById("export-csv-btn");
        if (exportButton && !exportButton.dataset.analyticsConnected) {
          exportButton.dataset.analyticsConnected = "true";
          exportButton.addEventListener("click", () => {
            const exportParams = analyticsParams("analytics");
            exportParams.set("format", "csv");
            window.location.assign(`${api}?${exportParams}`);
          });
        }
        const create = document.getElementById("create-analytics-report");
        if (create && !create.dataset.analyticsConnected) {
          create.dataset.analyticsConnected = "true";
          create.addEventListener("click", async () => {
            const reportStatus = document.getElementById("report-status");
            create.disabled = true;
            if (reportStatus) reportStatus.textContent = "Generating report from current workspace data…";
            try {
              const reportParams = analyticsParams("analytics");
              const parameters = Object.fromEntries(reportParams.entries());
              const saved = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/intelligence/reports`, {
                method: "POST",
                body: JSON.stringify({
                  name: `${document.getElementById("report-type").selectedOptions[0].textContent} report · ${new Date().toLocaleDateString()}`,
                  reportType: document.getElementById("report-type").value,
                  parameters,
                }),
              });
              if (reportStatus) reportStatus.textContent = `Saved ${saved.report.name}. Download it from report history.`;
              await loadAnalyticsReports(workspaceId);
            } catch (error) {
              if (reportStatus) reportStatus.textContent = error.message;
            } finally {
              create.disabled = false;
            }
          });
        }
      }
    } catch (error) {
      if (status) status.textContent = `Analytics could not be loaded: ${error.message}`;
      if (sentimentPage) {
        ["sentiment-distribution", "sentiment-trend-section", "sentiment-method-notice",
          "sentiment-theme-section", "sentiment-topics-section"]
          .forEach((id) => { const element = document.getElementById(id); if (element) element.hidden = true; });
      } else {
        ["analytics-kpi-grid", "analytics-trend-section", "analytics-detail-section",
          "analytics-entity-performance", "analytics-rating-distribution", "analytics-collection-summary",
          "analytics-issue-summary", "reports-centre"]
          .forEach((id) => { const element = document.getElementById(id); if (element) element.hidden = true; });
      }
    }
  }

  async function loadCollectionOverview(workspaceId) {
    const root = `/api/workspaces/${encodeURIComponent(workspaceId)}/collection`;
    const from = document.getElementById("collection-from")?.value || "";
    const to = document.getElementById("collection-to")?.value || "";
    const range = new URLSearchParams();
    if (from) range.set("from", from);
    if (to) range.set("to", to);
    const [campaignResult, invitationResult, statsResult, formResult] = await Promise.all([
      apiRequest(`${root}/campaigns`),
      apiRequest(`${root}/invitations`),
      apiRequest(`${root}/stats${range.size ? `?${range}` : ""}`),
      apiRequest(`${root}/forms`),
    ]);
    const stats = statsResult.stats;
    const sent = Number(stats.sent) || 0;
    const delivered = Number(stats.delivered) || 0;
    const setStat = (key, value) => {
      const element = document.querySelector(`[data-collection-stat="${key}"]`);
      if (element) element.textContent = value;
    };
    setStat("sent", sent.toLocaleString());
    setStat("delivered", `${delivered.toLocaleString()} (${sent ? (100 * delivered / sent).toFixed(1) : "0.0"}%)`);
    setStat("delivery-rate", "Provider-confirmed delivery only");
    setStat("conversion", `${Number(stats.conversionRate).toFixed(1)}%`);
    setStat("completed", Number(stats.completed).toLocaleString());
    setStat("scans", `${Number(stats.scans).toLocaleString()} QR scans`);

    const tbody = document.querySelector("main table tbody");
    if (tbody) {
      tbody.replaceChildren();
      const rows = [
        ...(campaignResult.campaigns || []).map((item) => ({
          name: item.name, channel: item.channel, date: item.starts_at || item.created_at,
          status: item.status, generated: `${item.completed_count || 0} / ${item.sent_count || 0}`, campaign: item,
        })),
        ...(invitationResult.invitations || []).map((item) => ({
          name: item.customer_name || item.email || item.phone || "Customer",
          channel: item.channel, date: item.sent_at || item.created_at,
          status: item.status, generated: item.completed_at ? "1" : "0",
        })),
      ].slice(0, 100);
      if (!rows.length) appendEmptyRow(tbody, 5, "No campaigns or invitations have been recorded.");
      rows.forEach((item) => {
        const row = document.createElement("tr");
        row.className = "hover:bg-surface-hover";
        [item.name, item.channel, item.date ? new Date(item.date).toLocaleDateString() : "—",
          item.status, item.generated].forEach((value) => {
          const cell = document.createElement("td");
          cell.className = "px-4 py-3.5 text-sm text-on-surface";
          cell.textContent = String(value || "—");
          row.append(cell);
        });
        if (item.campaign) {
          const actions = document.createElement("div");
          actions.className = "mt-2 flex flex-wrap gap-2";
          const edit = document.createElement("button");
          edit.type = "button";
          edit.className = "rounded border border-border px-2 py-1 text-xs";
          edit.textContent = "Edit";
          edit.addEventListener("click", () => void editReviewCampaign(workspaceId, item.campaign));
          const duplicate = document.createElement("button");
          duplicate.type = "button";
          duplicate.className = "rounded border border-border px-2 py-1 text-xs";
          duplicate.textContent = "Duplicate";
          duplicate.addEventListener("click", async () => {
            try {
              await apiRequest(`${root}/campaigns`, {
                method: "POST",
                body: JSON.stringify({
                  name: `${item.campaign.name} (copy)`, channel: item.campaign.channel,
                  audience: item.campaign.audience || [], settings: item.campaign.settings || {},
                }),
              });
              await loadCollectionOverview(workspaceId);
              showToast("Campaign duplicated as a draft.");
            } catch (error) {
              showToast(error.message);
            }
          });
          actions.append(edit, duplicate);
          row.lastElementChild.append(actions);
        }
        tbody.append(row);
      });
    }

    const form = (formResult.forms || []).find((item) => item.status === "published") ||
      (formResult.forms || []).find((item) => item.status === "draft");
    const name = document.getElementById("review-form-name");
    const dimension = document.getElementById("review-form-dimension");
    const question = document.getElementById("review-form-question");
    const formStatus = document.getElementById("review-form-status");
    if (form) {
      name.value = form.name;
      dimension.value = (form.dimensions || []).map((item) => item.label).join("\n");
      question.value = (form.questions || []).map((item) => item.label).join("\n");
      formStatus.textContent = `Current form: ${form.name} (${form.status}).`;
    }
    const apply = document.getElementById("collection-range-apply");
    if (apply && !apply.dataset.connected) {
      apply.dataset.connected = "true";
      apply.addEventListener("click", () => {
        if (from && to && from > to) return showToast("The start date must be on or before the end date.");
        void loadCollectionOverview(workspaceId).catch((error) => showToast(error.message));
      });
      document.getElementById("collection-range-clear")?.addEventListener("click", () => {
        document.getElementById("collection-from").value = "";
        document.getElementById("collection-to").value = "";
        void loadCollectionOverview(workspaceId).catch((error) => showToast(error.message));
      });
    }
    const create = document.getElementById("create-campaign-btn");
    if (create && !create.dataset.connected) {
      create.dataset.connected = "true";
      create.addEventListener("click", () => void createReviewCampaign(workspaceId));
    }
    const save = document.getElementById("review-form-save");
    if (save && !save.dataset.connected) {
      save.dataset.connected = "true";
      save.addEventListener("click", async () => {
        save.disabled = true;
        try {
          const definition = {
            name: name.value.trim(), status: "published",
            dimensions: dimension.value.split("\n").map((label) => label.trim()).filter(Boolean)
              .map((label, index) => ({ id: `rating-dimension-${index + 1}`, label, required: false })),
            questions: question.value.split("\n").map((label) => label.trim()).filter(Boolean)
              .map((label, index) => ({ id: `question-${index + 1}`, label, type: "text", required: false })),
          };
          if (form) {
            await apiRequest(`${root}/forms/${encodeURIComponent(form.id)}`, {
              method: "PATCH", body: JSON.stringify(definition),
            });
          } else {
            await apiRequest(`${root}/forms`, { method: "POST", body: JSON.stringify(definition) });
          }
          formStatus.textContent = "Review form published. New links can select this form.";
          showToast("Review form published.");
          await loadCollectionOverview(workspaceId);
        } catch (error) {
          formStatus.textContent = error.message;
        } finally {
          save.disabled = false;
        }
      });
    }
  }

  async function createReviewCampaign(workspaceId) {
    const form = document.createElement("form");
    form.className = "grid gap-3";
    const name = document.createElement("input");
    name.required = true;
    name.minLength = 2;
    name.maxLength = 160;
    name.placeholder = "Campaign name";
    name.className = "rounded border border-border px-3 py-2";
    const channel = document.createElement("select");
    channel.className = "rounded border border-border px-3 py-2";
    [["email", "Email"], ["whatsapp", "WhatsApp"], ["sms", "SMS"]].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      channel.append(option);
    });
    const schedule = document.createElement("input");
    schedule.type = "datetime-local";
    schedule.className = "rounded border border-border px-3 py-2";
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "rounded bg-primary px-4 py-2 text-on-primary";
    save.textContent = "Save campaign";
    form.append(name, channel, schedule, save);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      save.disabled = true;
      try {
        await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/campaigns`, {
          method: "POST",
          body: JSON.stringify({
            name: name.value.trim(), channel: channel.value,
            startsAt: schedule.value ? new Date(schedule.value).toISOString() : "",
            audience: [],
          }),
        });
        form.closest("[role=dialog]")?.parentElement?.remove();
        await loadCollectionOverview(workspaceId);
        showToast("Campaign saved.");
      } catch (error) {
        showToast(error.message);
        save.disabled = false;
      }
    });
    showDialog("Create review campaign", form);
  }

  async function editReviewCampaign(workspaceId, campaign) {
    const form = document.createElement("form");
    form.className = "grid gap-3";
    const name = document.createElement("input");
    name.required = true;
    name.minLength = 2;
    name.maxLength = 160;
    name.value = campaign.name;
    name.className = "rounded border border-border px-3 py-2";
    const status = document.createElement("select");
    status.className = "rounded border border-border px-3 py-2";
    ["draft", "scheduled", "active", "paused", "completed", "cancelled", "archived"].forEach((value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      option.selected = campaign.status === value;
      status.append(option);
    });
    const save = document.createElement("button");
    save.type = "submit";
    save.className = "rounded bg-primary px-4 py-2 text-on-primary";
    save.textContent = "Save changes";
    form.append(name, status, save);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      try {
        await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/campaigns/${encodeURIComponent(campaign.id)}`, {
          method: "PATCH", body: JSON.stringify({ name: name.value.trim(), status: status.value }),
        });
        form.closest("[role=dialog]")?.parentElement?.remove();
        await loadCollectionOverview(workspaceId);
        showToast("Campaign updated.");
      } catch (error) {
        showToast(error.message);
      }
    });
    showDialog("Edit campaign", form);
  }

  async function loadReviewInvitationComposer(workspaceId) {
    const root = `/api/workspaces/${encodeURIComponent(workspaceId)}`;
    const collection = `${root}/collection`;
    const [providers, campaigns, customers, orders, locations, invitations, profile] = await Promise.all([
      apiRequest(`${collection}/provider-status`),
      apiRequest(`${collection}/campaigns`),
      apiRequest(`${root}/catalog/customers?pageSize=100`),
      apiRequest(`${root}/catalog/orders?pageSize=100`),
      apiRequest(`${root}/catalog/locations?status=active&pageSize=100`),
      apiRequest(`${collection}/invitations`),
      apiRequest(`${root}/profile`),
    ]);
    document.getElementById("inv-preview-business-name").textContent = profile.profile?.business_name ||
      profile.profile?.businessName || "Business profile";
    const campaignSelect = document.getElementById("inv-campaign");
    (campaigns.campaigns || []).forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      campaignSelect.append(option);
    });
    const customerSelect = document.getElementById("inv-customer");
    (customers.customers || []).forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = `${item.name} · consent ${item.consent_status || "unknown"}`;
      customerSelect.append(option);
    });
    const orderSelect = document.getElementById("inv-order");
    (orders.orders || []).filter((item) => ["confirmed", "fulfilled"].includes(item.status)).forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = `${item.external_reference || `Order ${item.id}`} · ${item.status}`;
      orderSelect.append(option);
    });
    const locationSelect = document.getElementById("inv-location");
    (locations.locations || []).forEach((item) => {
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      locationSelect.append(option);
    });
    const channel = () => document.querySelector(".ch-btn.bg-surface")?.dataset.channel || "email";
    const renderProviderStatus = () => {
      const channelName = channel() === "whatsapp" ? "WhatsApp" : channel().toUpperCase();
      const setting = providers.providers[channel()];
      document.getElementById("inv-provider-status").textContent = setting.configured
        ? `${channelName} is configured. Invitations are queued; delivery is confirmed only by the provider.`
        : `${channelName} is not configured. Saving creates a draft; no message is sent. Missing: ${setting.missing.join(", ")}.`;
    };
    document.querySelectorAll(".ch-btn").forEach((button) => {
      button.addEventListener("click", renderProviderStatus);
    });
    document.getElementById("inv-msg").addEventListener("input", (event) => {
      document.getElementById("preview-msg-body").textContent =
        event.target.value.replaceAll("{{customer_name}}", "there") || "Your invitation preview will appear here.";
    });
    customerSelect.addEventListener("change", () => {
      document.getElementById("inv-contact").value = "";
    });
    const result = document.getElementById("inv-result");
    const saveDraft = async (item) => apiRequest(`${collection}/invitations`, {
      method: "POST",
      body: JSON.stringify(item),
    });
    const sendButton = document.getElementById("send-inv-btn");
    if (!sendButton.dataset.connected) {
      sendButton.dataset.connected = "true";
      sendButton.addEventListener("click", async () => {
        const selectedCustomer = (customers.customers || []).find((item) => String(item.id) === customerSelect.value);
        const channelValue = channel();
        const contact = document.getElementById("inv-contact").value.trim();
        if (!selectedCustomer && !contact && !orderSelect.value) return showToast("Choose a customer, eligible order or enter contact details.");
        if (!document.getElementById("inv-consent").checked) return showToast("Confirm the customer's explicit channel consent.");
        const schedule = document.getElementById("inv-schedule").value;
        const contactIsPhone = channelValue !== "email";
        sendButton.disabled = true;
        result.textContent = "Saving invitation…";
        try {
          const saved = await saveDraft({
            customerName: selectedCustomer?.name || "",
            customerId: selectedCustomer?.id || undefined,
            orderId: orderSelect.value || undefined,
            locationId: locationSelect.value || undefined,
            campaignId: campaignSelect.value || undefined,
            channel: channelValue,
            email: contactIsPhone ? "" : contact,
            phone: contactIsPhone ? contact : "",
            consentConfirmed: true,
            message: document.getElementById("inv-msg").value.trim(),
            scheduledAt: schedule ? new Date(schedule).toISOString() : "",
            send: providers.providers[channelValue].configured,
          });
          result.replaceChildren(document.createTextNode(
            saved.delivery === "queued" || saved.delivery === "scheduled"
              ? `Invitation ${saved.delivery}; no delivery has been confirmed yet. `
              : "Invitation saved as a draft; no message was sent. ",
          ));
          const link = document.createElement("a");
          link.href = saved.reviewUrl;
          link.textContent = "Copy secure review link";
          link.className = "underline";
          link.addEventListener("click", async (event) => {
            event.preventDefault();
            try {
              await navigator.clipboard.writeText(saved.reviewUrl);
              showToast("Review link copied.");
            } catch {
              result.textContent = `Review link: ${saved.reviewUrl}`;
            }
          });
          result.append(link);
          showToast(saved.delivery === "queued" ? "Invitation queued." : "Draft saved.");
        } catch (error) {
          result.textContent = error.message;
        } finally {
          sendButton.disabled = false;
        }
      });
    }
    const csvInput = document.getElementById("inv-csv");
    if (csvInput && !csvInput.dataset.connected) {
      csvInput.dataset.connected = "true";
      csvInput.addEventListener("change", async () => {
        const file = csvInput.files?.[0];
        if (!file) return;
        try {
          const rows = parseSimpleCsv(await file.text());
          if (rows.length < 2) throw new Error("CSV needs a header and at least one data row.");
          const headers = rows[0].map((value) => value.toLowerCase().trim());
          let created = 0;
          for (const cells of rows.slice(1)) {
            const record = Object.fromEntries(headers.map((key, index) => [key, cells[index] || ""]));
            if (!["true", "yes", "1"].includes(String(record.consent_confirmed).toLowerCase())) {
              throw new Error("Every row must confirm consent_confirmed=true.");
            }
            const channelValue = ["email", "whatsapp", "sms"].includes(record.channel)
              ? record.channel : (record.email ? "email" : channel());
            await saveDraft({
              customerName: record.customer_name || record.name || "",
              email: channelValue === "email" ? record.email || "" : "",
              phone: channelValue !== "email" ? record.phone || "" : "",
              channel: channelValue, consentConfirmed: true, send: false,
              campaignId: campaignSelect.value || undefined,
              message: document.getElementById("inv-msg").value.trim(),
            });
            created += 1;
          }
          result.textContent = `${created} consent-confirmed invitations imported as drafts.`;
        } catch (error) {
          result.textContent = `CSV import stopped: ${error.message}`;
        } finally {
          csvInput.value = "";
        }
      });
    }
    const history = document.getElementById("invitation-history");
    history.replaceChildren();
    if (!(invitations.invitations || []).length) {
      const empty = document.createElement("p");
      empty.className = "text-sm text-secondary-text";
      empty.textContent = "No invitations have been created.";
      history.append(empty);
    } else {
      (invitations.invitations || []).slice(0, 10).forEach((item) => {
        const entry = document.createElement("p");
        entry.className = "rounded border border-border px-3 py-2 text-sm text-secondary-text";
        entry.textContent = `${item.customer_name || item.email || item.phone || "Customer"} · ${item.channel} · ${item.status}${item.last_error ? ` · ${item.last_error}` : ""}`;
        history.append(entry);
      });
    }
    renderProviderStatus();
  }

  function parseSimpleCsv(text) {
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (quoted && char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = !quoted;
      else if (char === "," && !quoted) {
        row.push(cell.trim());
        cell = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && text[index + 1] === "\n") index += 1;
        row.push(cell.trim());
        if (row.some(Boolean)) rows.push(row);
        row = [];
        cell = "";
      } else cell += char;
    }
    if (quoted) throw new Error("CSV contains an unclosed quoted field.");
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  async function loadBusinessSupportRequests(workspaceId) {
    const root = document.getElementById("support-ticket-history");
    if (!root) return;
    root.replaceChildren(Object.assign(document.createElement("p"), {
      className: "text-sm text-secondary-text",
      textContent: "Loading support tickets…",
    }));

    try {
      const { tickets } = await apiRequest("/api/support-requests");
      root.replaceChildren();
      if (!Array.isArray(tickets) || !tickets.length) {
        root.append(Object.assign(document.createElement("p"), {
          className: "text-sm text-secondary-text",
          textContent: "No support tickets have been submitted by this workspace.",
        }));
        return;
      }

      for (const ticket of tickets) {
        const card = document.createElement("article");
        card.className = "border border-border rounded-lg p-4 flex flex-col gap-3";
        const heading = document.createElement("div");
        heading.className = "flex flex-wrap items-center justify-between gap-2";
        const title = document.createElement("h4");
        title.className = "font-semibold text-on-surface";
        title.textContent = `SUP-${ticket.id} · ${ticket.subject}`;
        const status = document.createElement("span");
        status.className = "px-2 py-1 rounded bg-primary-light text-primary text-xs font-medium";
        status.textContent = String(ticket.status || "open").replaceAll("_", " ");
        heading.append(title, status);
        const meta = document.createElement("p");
        meta.className = "text-xs text-secondary-text";
        meta.textContent = `${ticket.topic} · ${ticket.priority || "normal"} priority · ${new Date(ticket.created_at).toLocaleString()}`;
        card.append(heading, meta);

        const messages = Array.isArray(ticket.messages) ? ticket.messages : [];
        for (const message of messages) {
          const entry = document.createElement("div");
          entry.className = "rounded bg-surface-subtle border border-border px-3 py-2";
          const author = document.createElement("strong");
          author.className = "block text-xs text-on-surface";
          author.textContent = `${message.senderName || "Support"} · ${new Date(message.createdAt).toLocaleString()}`;
          const body = document.createElement("p");
          body.className = "mt-1 text-sm text-secondary-text whitespace-pre-wrap";
          body.textContent = String(message.body || "");
          entry.append(author, body);
          card.append(entry);
        }

        const replyForm = document.createElement("form");
        replyForm.className = "grid gap-2";
        const replyLabel = document.createElement("label");
        replyLabel.className = "grid gap-1 text-sm font-medium";
        replyLabel.textContent = "Reply or reopen this ticket";
        const replyInput = document.createElement("textarea");
        replyInput.rows = 3;
        replyInput.maxLength = 5000;
        replyInput.required = true;
        replyInput.className = "rounded border border-border px-3 py-2";
        replyInput.setAttribute("aria-label", `Reply to support ticket ${ticket.id}`);
        const send = document.createElement("button");
        send.type = "submit";
        send.className = "justify-self-start rounded bg-primary px-4 py-2 text-sm font-medium text-on-primary disabled:opacity-60";
        send.textContent = "Send reply";
        replyLabel.append(replyInput);
        replyForm.append(replyLabel, send);
        replyForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          const message = replyInput.value.trim();
          if (!message) return;
          send.disabled = true;
          try {
            await apiRequest(`/api/support-requests/${encodeURIComponent(ticket.id)}/replies`, {
              method: "POST",
              body: JSON.stringify({ message }),
            });
            await loadBusinessSupportRequests(workspaceId);
          } catch (error) {
            showWorkspaceError(error);
            send.disabled = false;
          }
        });
        card.append(replyForm);
        root.append(card);
      }
    } catch (error) {
      root.replaceChildren(Object.assign(document.createElement("p"), {
        className: "text-sm text-danger",
        role: "alert",
        textContent: error.message || "Support tickets could not be loaded.",
      }));
      showWorkspaceError(error);
    }
  }

  let publicCmsPromise;

  function loadPublicCmsData() {
    if (!publicCmsPromise) {
      publicCmsPromise = fetch("/api/public/cms?audience=business", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
      }).then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Published content could not be loaded.");
        return data;
      }).catch((error) => {
        publicCmsPromise = null;
        throw error;
      });
    }
    return publicCmsPromise;
  }

  async function loadBusinessAnnouncements() {
    try {
      const { items = [] } = await loadPublicCmsData();
      const announcements = items.filter((item) => item.content_kind === "announcement" && item.visible);
      if (!announcements.length || document.getElementById("business-cms-announcements")) return;
      const announcement = announcements[0];
      const banner = document.createElement("aside");
      banner.id = "business-cms-announcements";
      banner.className = "mx-auto my-3 flex w-full max-w-7xl items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950";
      banner.setAttribute("aria-label", "VERITY business announcement");
      const label = document.createElement("strong");
      label.textContent = "VERITY update";
      const text = document.createElement("p");
      text.className = "min-w-0 flex-1";
      text.textContent = `${announcement.title}${announcement.summary ? ` - ${announcement.summary}` : ""}`;
      banner.append(label, text);
      const main = document.querySelector("main");
      if (main) main.prepend(banner);
    } catch (error) {
      console.error("Business announcements could not be loaded:", error.message);
    }
  }

  async function loadBusinessCms(workspaceId = "") {
    const root = document.getElementById("business-cms-articles");
    if (!root) return;
    root.replaceChildren(Object.assign(document.createElement("p"), {
      className: "text-sm text-secondary-text",
      textContent: "Loading published help content…",
    }));
    try {
      const { items = [] } = await loadPublicCmsData();
      let policyAcceptances = [];
      if (workspaceId) {
        try {
          const governance = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/governance/consent`);
          policyAcceptances = governance.policyAcceptances || [];
        } catch (error) {
          console.info("Business policy acceptance status is unavailable:", error.message);
        }
      }
      const articles = items.filter((item) =>
        ["help_article", "policy"].includes(item.content_kind) && item.visible,
      );
      if (!articles.length) {
        root.replaceChildren(Object.assign(document.createElement("p"), {
          className: "text-sm text-secondary-text",
          textContent: "No published business help articles or policies are available yet.",
        }));
        return;
      }
      root.replaceChildren();
      for (const item of articles) {
        const card = document.createElement("details");
        card.className = "rounded-lg border border-border bg-white p-4";
        const title = document.createElement("summary");
        title.className = "cursor-pointer font-semibold text-on-surface";
        title.textContent = item.title;
        const summary = document.createElement("p");
        summary.className = "mt-2 text-sm text-secondary-text";
        summary.textContent = item.summary || "";
        const body = document.createElement("p");
        body.className = "mt-3 whitespace-pre-wrap text-sm leading-6 text-on-surface";
        body.textContent = item.body_markdown || "";
        card.append(title, summary, body);
        if (item.content_kind === "policy") {
          const revision = Number(item.revision_number);
          const accepted = policyAcceptances.some((record) =>
            String(record.content_id) === String(item.id) && Number(record.policy_revision) === revision,
          );
          const acceptance = document.createElement("div");
          acceptance.className = "mt-3 flex flex-wrap items-center gap-2 text-sm";
          if (accepted) {
            acceptance.append(Object.assign(document.createElement("span"), {
              role: "status",
              textContent: `Accepted for this workspace account (revision ${revision}).`,
            }));
          } else if (workspaceId) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "rounded bg-primary px-4 py-2 font-medium text-on-primary disabled:opacity-60";
            button.textContent = "Accept this policy";
            button.addEventListener("click", async () => {
              button.disabled = true;
              try {
                await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/governance/consent`, {
                  method: "POST",
                  body: JSON.stringify({ policyContentId: String(item.id), accepted: true }),
                });
                acceptance.replaceChildren(Object.assign(document.createElement("span"), {
                  role: "status",
                  textContent: `Acceptance recorded for revision ${revision}.`,
                }));
              } catch (error) {
                button.disabled = false;
                let status = acceptance.querySelector("[role=status]");
                if (!status) {
                  status = document.createElement("span");
                  status.setAttribute("role", "status");
                  acceptance.append(status);
                }
                status.textContent = error.message || "Policy acceptance could not be recorded.";
              }
            });
            acceptance.append(button);
          } else {
            acceptance.append(Object.assign(document.createElement("span"), {
              textContent: "Sign in and select a workspace to record policy acceptance.",
            }));
          }
          card.append(acceptance);
        }
        if (item.content_kind === "help_article") {
          const feedback = document.createElement("div");
          feedback.className = "mt-3 flex flex-wrap items-center gap-2 text-sm";
          const prompt = document.createElement("span");
          prompt.textContent = "Was this helpful?";
          feedback.append(prompt);
          for (const [label, helpful] of [["Yes", true], ["No", false]]) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "rounded border border-border px-3 py-1 font-medium hover:border-primary";
            button.textContent = label;
            button.addEventListener("click", async () => {
              button.disabled = true;
              try {
                const response = await fetch("/api/public/cms/feedback", {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Accept: "application/json" },
                  credentials: "same-origin",
                  body: JSON.stringify({ contentId: String(item.id), helpful }),
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Feedback could not be saved.");
                feedback.replaceChildren(Object.assign(document.createElement("span"), {
                  role: "status",
                  textContent: "Thanks for your feedback.",
                }));
              } catch (error) {
                button.disabled = false;
                let status = feedback.querySelector("[role=status]");
                if (!status) {
                  status = document.createElement("span");
                  status.setAttribute("role", "status");
                  feedback.append(status);
                }
                status.textContent = error.message || "Feedback could not be saved.";
              }
            });
            feedback.append(button);
          }
          card.append(feedback);
        }
        root.append(card);
      }
    } catch (error) {
      root.replaceChildren(Object.assign(document.createElement("p"), {
        className: "text-sm text-danger",
        role: "alert",
        textContent: error.message || "Published help content could not be loaded.",
      }));
    }
  }

  async function loadWorkspacePageData(session) {
    void loadBusinessAnnouncements();
    void loadBusinessCms(session.activeWorkspaceId || "");
    const workspaceId = session.activeWorkspaceId;
    if (!workspaceId) {
      for (const [id, columnCount] of [
        ["dashboard-reviews-tbody", 5],
        ["reviews-tbody", 7],
        ["customer-issues-tbody", 6],
      ]) {
        const tbody = document.getElementById(id);
        if (!tbody) continue;
        tbody.hidden = false;
        appendEmptyRow(tbody, columnCount, "Select a business workspace to view records.");
      }
      const actionItems = document.getElementById("dashboard-action-items");
      if (actionItems) {
        actionItems.hidden = false;
        actionItems.replaceChildren(Object.assign(document.createElement("p"), {
          className: "text-sm text-secondary-text",
          textContent: "Select a business workspace to view outstanding actions.",
        }));
      }
      const supportHistory = document.getElementById("support-ticket-history");
      if (supportHistory) {
        supportHistory.textContent = "Select a business workspace to view its support tickets.";
      }
      return;
    }
    try {
      try {
        await loadWorkspaceNavigationCounts(workspaceId);
      } catch (error) {
        showWorkspaceError(error);
      }
      if (page === "business_overview_dashboard") {
        const metrics = await loadDashboardMetrics(
          document.querySelector(".range-btn.bg-primary-light")?.dataset.range || "30d",
        );
        renderMonthlyCharts(metrics);
        await loadDashboardActionCenter(workspaceId, metrics.metrics);
        await loadDashboardReviews();
        await loadWorkspaceNotifications(workspaceId);
        document.querySelectorAll(".range-btn").forEach((button) => {
          button.addEventListener("click", async () => {
            try {
              const updated = await loadDashboardMetrics(button.dataset.range);
              renderMonthlyCharts(updated);
              await loadDashboardActionCenter(workspaceId, updated.metrics);
            } catch (error) {
              showWorkspaceError(error);
            }
          });
        });
      }
      if (page === "analytics_overview") await loadAnalyticsPageData(workspaceId);
      if (page === "sentiment_analysis") await loadAnalyticsPageData(workspaceId, true);
      if (page === "notifications_activity") {
        await Promise.all([
          loadWorkspaceNotifications(workspaceId),
          loadWorkspaceNotificationPreferences(workspaceId),
        ]);
      }
      if (page === "help_support") await loadBusinessSupportRequests(workspaceId);
      if (["business_profile_overview", "edit_business_information"].includes(page)) {
        await loadBusinessProfile(workspaceId, session.workspaces.find((item) => String(item.id) === String(workspaceId))?.name || "Business");
      }
      if (page === "business_locations_overview") await loadBusinessLocations(workspaceId);
      if (page === "catalog_management") await loadCatalogManagement(workspaceId);
      if (page === "customer_management") await loadCustomerManagement(workspaceId);
      if (page === "workspace_settings") await loadWorkspaceSettings(workspaceId, session.workspaces.find((item) => String(item.id) === String(workspaceId))?.name || "Business");
      if (page === "all_reviews") {
        const requestedStatus = new URLSearchParams(location.search).get("status");
        const statusFilter = document.getElementById("filter-status");
        if (requestedStatus && statusFilter &&
            Array.from(statusFilter.options).some((option) => option.value === requestedStatus)) {
          statusFilter.value = requestedStatus;
        }
        await loadReviews();
        await loadReviewQuestions(workspaceId);
        document.querySelectorAll("#review-search, #filter-rating, #filter-category, #filter-status").forEach((field) => {
          field.addEventListener("input", scheduleReviewReload);
          field.addEventListener("change", scheduleReviewReload);
        });
        document.querySelectorAll(".rev-tab").forEach((tab) => tab.addEventListener("click", () => {
          scheduleReviewReload();
          document.querySelectorAll(".rev-tab").forEach((item) => {
            const active = item === tab;
            item.classList.toggle("border-primary", active);
            item.classList.toggle("text-primary", active);
            item.classList.toggle("border-transparent", !active);
            item.classList.toggle("text-secondary-text", !active);
          });
        }));
        document.querySelectorAll("[data-review-sort]").forEach((header) => {
          header.addEventListener("click", () => {
            const nextSort = header.dataset.reviewSort;
            reviewDirection = reviewSort === nextSort && reviewDirection === "desc" ? "asc" : "desc";
            reviewSort = nextSort;
            scheduleReviewReload();
          });
        });
        document.getElementById("export-csv-btn")?.addEventListener("click", () => {
          const params = reviewFilterParams();
          params.delete("page");
          params.delete("pageSize");
          params.set("sort", reviewSort);
          params.set("direction", reviewDirection);
          params.set("export", "csv");
          window.location.assign(`${workspaceApiPath("reviews")}?${params}`);
        });
        document.getElementById("question-search")?.addEventListener("input", () => {
          clearTimeout(reviewLoadTimer);
          reviewLoadTimer = setTimeout(() => void loadReviewQuestions(workspaceId), 180);
        });
      }
      if (["competitor_overview", "competitor_comparison", "competitor_sentiment_benchmark"].includes(page)) {
        await loadCompetitors();
      }
      if (page === "team_management") await loadTeamMembers(workspaceId);
      if (page === "customer_feedback_issue_tracking") await loadCustomerIssues(workspaceId);
      if (page === "issue_resolution_details") await loadIssueDetail(workspaceId);
      if (page === "reputation_tools_overview") await loadReputationTools(workspaceId);
      if (page === "website_widget_customisation") await loadWidgetBuilder(workspaceId);
      if (page === "subscription_billing") await loadSubscriptionBilling(workspaceId);
      if (page === "review_collection_overview") {
        await loadCollectionOverview(workspaceId);
      }
      if (page === "send_review_invitations") await loadReviewInvitationComposer(workspaceId);
      if (page === "automation_rules") {
        const collection = `/api/workspaces/${encodeURIComponent(workspaceId)}/collection`;
        const [{ automations }, { runs }, { templates }] = await Promise.all([
          apiRequest(`${collection}/automations`),
          apiRequest(`${collection}/automation-runs`),
          apiRequest(`${collection}/templates`),
        ]);
        const main = document.querySelector("main");
        const createButton = document.getElementById("create-automation-btn");
        if (createButton && !createButton.dataset.connected) {
          createButton.dataset.connected = "true";
          createButton.addEventListener("click", () => {
            const form = document.createElement("form");
            form.className = "grid gap-3";
            const addField = (title, control) => {
              const label = document.createElement("label");
              label.className = "grid gap-1.5 text-sm font-medium";
              label.textContent = title;
              control.className = "rounded border border-border px-3 py-2";
              label.append(control);
              form.append(label);
              return control;
            };
            const name = addField("Rule name", document.createElement("input"));
            name.required = true;
            name.minLength = 2;
            name.maxLength = 160;
            const trigger = addField("Trigger", document.createElement("select"));
            [["order_fulfilled", "Order fulfilled"], ["product_delivered", "Product delivered"], ["service_completed", "Service completed"]]
              .forEach(([value, label]) => trigger.append(new Option(label, value)));
            const channel = addField("Channel", document.createElement("select"));
            [["email", "Email"], ["whatsapp", "WhatsApp"], ["sms", "SMS"]]
              .forEach(([value, label]) => channel.append(new Option(label, value)));
            const delay = addField("Invitation delay (hours)", document.createElement("input"));
            delay.type = "number"; delay.min = "0"; delay.max = "720"; delay.value = "48";
            const followUp = addField("Follow-up delay (hours, 0 disables)", document.createElement("input"));
            followUp.type = "number"; followUp.min = "0"; followUp.max = "720"; followUp.value = "0";
            const maxFollowUps = addField("Maximum follow-ups", document.createElement("select"));
            [0, 1, 2].forEach((value) => maxFollowUps.append(new Option(String(value), String(value))));
            const template = addField("Message template (optional)", document.createElement("select"));
            template.append(new Option("Default invitation", ""));
            (templates || []).filter((item) => item.status === "active").forEach((item) => {
              template.append(new Option(item.name, String(item.id)));
            });
            const save = document.createElement("button");
            save.type = "submit";
            save.className = "mt-3 rounded bg-primary px-4 py-2 text-sm text-on-primary";
            save.textContent = "Save rule";
            form.append(save);
            form.addEventListener("submit", async (event) => {
              event.preventDefault();
              if (!form.reportValidity()) return;
              save.disabled = true;
              try {
                await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/automations`, {
                  method: "POST",
                  body: JSON.stringify({
                    name: name.value.trim(),
                    triggerType: trigger.value,
                    actionType: "send_review_invitation",
                    config: {
                      channel: channel.value,
                      delayHours: Number(delay.value),
                      followUpHours: Number(followUp.value),
                      maxFollowUps: Number(maxFollowUps.value),
                      templateId: template.value ? Number(template.value) : null,
                    },
                  }),
                });
                form.closest("[role=dialog]")?.parentElement?.remove();
                await loadWorkspacePageData(session);
                showToast("Automation rule saved.");
              } catch (error) {
                showToast(error.message);
                save.disabled = false;
              }
            });
            showDialog("Create automation rule", form);
          });
        }
        if (main) {
          main.querySelectorAll("article").forEach((article) => article.remove());
          main.querySelectorAll("[data-automation-empty], [data-automation-runs]").forEach((node) => node.remove());
          if (!automations.length) {
            const empty = document.createElement("p");
            empty.className = "rounded border border-border bg-surface p-5 text-sm text-secondary-text";
            empty.textContent = "No automation rules are configured.";
            empty.dataset.automationEmpty = "true";
            main.append(empty);
          } else {
            automations.filter((item) => item.status !== "archived").forEach((automation) => {
              const card = document.createElement("article");
              card.className = "bg-surface border border-border rounded-md p-5 shadow-sm";
              const title = document.createElement("h2");
              title.className = "font-headline text-headline-sm text-on-surface";
              title.textContent = automation.name;
              const details = document.createElement("p");
              details.className = "mt-2 text-sm text-secondary-text";
              details.textContent = `${automation.trigger_type.replaceAll("_", " ")} → unbiased review invitation · ${automation.status} · ${automation.config?.channel || "email"} · ${automation.config?.delayHours || 0}h delay`;
              const enabled = document.createElement("input");
              enabled.type = "checkbox";
              enabled.checked = automation.status === "active";
              enabled.setAttribute("aria-label", `Enable ${automation.name}`);
              enabled.addEventListener("change", async () => {
                try {
                  await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/automations/${encodeURIComponent(automation.id)}`, {
                    method: "PATCH",
                    body: JSON.stringify({ status: enabled.checked ? "active" : "paused" }),
                  });
                  details.textContent = `${automation.trigger_type} → ${automation.action_type} · ${enabled.checked ? "active" : "paused"}`;
                } catch (error) {
                  enabled.checked = !enabled.checked;
                  showToast(error.message);
                }
              });
              const remove = document.createElement("button");
              remove.type = "button";
              remove.className = "mt-3 rounded border border-border px-3 py-1 text-sm text-negative-text";
              remove.textContent = "Archive rule";
              remove.addEventListener("click", async () => {
                if (!confirm(`Archive the "${automation.name}" rule? Its execution history will be retained.`)) return;
                try {
                  await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/automations/${encodeURIComponent(automation.id)}`, {
                    method: "PATCH",
                    body: JSON.stringify({ status: "archived" }),
                  });
                  await loadWorkspacePageData(session);
                } catch (error) {
                  showToast(error.message);
                }
              });
              const label = document.createElement("label");
              label.className = "mt-3 flex items-center gap-2 text-sm text-secondary-text";
              label.append(enabled, document.createTextNode("Enabled"));
              card.append(title, details, label, remove);
              main.append(card);
            });
          }
          const history = document.createElement("section");
          history.dataset.automationRuns = "true";
          history.className = "rounded border border-border bg-surface p-5";
          const heading = document.createElement("h2");
          heading.className = "font-headline text-headline-sm text-on-surface";
          heading.textContent = "Execution history";
          history.append(heading);
          if (!runs.length) {
            const empty = document.createElement("p");
            empty.className = "mt-2 text-sm text-secondary-text";
            empty.textContent = "No automation executions have been recorded.";
            history.append(empty);
          } else {
            runs.forEach((run) => {
              const entry = document.createElement("p");
              entry.className = "mt-2 rounded border border-border px-3 py-2 text-sm text-secondary-text";
              entry.textContent = `${run.status} · order ${run.order_id || "—"} · ${run.detail} · ${new Date(run.created_at).toLocaleString()}`;
              history.append(entry);
            });
          }
          main.append(history);
        }
      }
      if (page === "review_detail_response") await loadReviewDetail();
      clearWorkspaceError();
    } catch (error) {
      showWorkspaceError(error);
      if (page === "business_overview_dashboard") throw error;
    }
  }

  let currentReviewId = null;
  let currentResponseId = null;
  let currentResponseStatus = null;
  let currentQuestionId = null;
  async function loadReviewDetail() {
    currentReviewId = new URLSearchParams(location.search).get("reviewId");
    const main = document.querySelector("main");
    if (!currentReviewId) {
      if (main) {
        const empty = document.createElement("p");
        empty.className = "rounded border border-border bg-surface p-5 text-sm text-secondary-text";
        empty.textContent = "Choose a review from the Reviews page to view and respond.";
        main.prepend(empty);
      }
      return;
    }
    const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
    const result = await apiRequest(`${workspaceApiPath("reviews")}?reviewId=${encodeURIComponent(currentReviewId)}`);
    const review = result.reviews[0];
    if (!review) throw new Error("Review not found in this workspace.");
    setText("#review-number", `Review #${review.id}`);
    setText("#review-customer-name", review.customer_name || "Customer");
    setText("#review-meta", [
      new Date(review.created_at).toLocaleString(),
      review.product_name ? `Product: ${review.product_name}` : "",
      review.service_name ? `Service: ${review.service_name}` : "",
      review.category || "",
    ].filter(Boolean).join(" · "));
    setText("#review-rating", `${Number(review.rating).toFixed(1)} / 5`);
    setText("#review-title", review.title || "Customer review");
    setText("#review-body", review.body || "No review text was provided.");
    const verificationLabel = review.purchase_verification_method === "merchant_order_match"
      ? "Merchant-confirmed purchase"
      : review.purchase_verification_method === "independent"
        ? "Independently verified purchase"
        : review.is_verified ? "Verified (method not recorded)" : "Not purchase-verified";
    setText("#review-verification", verificationLabel);
    setText("#review-response-state", review.status === "pending" ? "Awaiting moderation"
      : review.has_response ? "Responded" : "Awaiting response");
    const verification = document.getElementById("review-verification");
    verification?.classList.toggle("bg-positive-light", review.is_verified);
    verification?.classList.toggle("text-on-positive-light", review.is_verified);
    const purchaseStatus = review.purchase_verification === "verified"
      ? verificationLabel
      : review.purchase_verification === "manual_review" || review.purchase_verification === "submitted"
        ? "Pending manual verification review"
        : review.purchase_verification || "Not verified";
    setText("#review-purchase-status", purchaseStatus);
    setText("#review-purchase-ref", "Reference is protected; no customer order details are exposed.");
    const textarea = document.getElementById("composer-text");
    if (textarea) textarea.placeholder = "Write a response for this review...";
    const base = `/api/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(currentReviewId)}`;
    const [responseResult, notesResult, tagsResult, mediaResult, updatesResult, disputesResult, membersResult, templatesResult] =
      await Promise.all([
        apiRequest(`${base}/responses`),
        apiRequest(`${base}/notes`),
        apiRequest(`${base}/tags`),
        apiRequest(`${base}/media`),
        apiRequest(`${base}/updates`),
        apiRequest(`${base}/disputes`),
        apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/members`),
        apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/review-response-templates`),
      ]);
    const responses = responseResult.responses || [];
    const activeResponse = responses.filter((item) => ["draft", "published"].includes(item.status)).sort((a, b) =>
      new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())[0];
    currentResponseId = activeResponse?.id || null;
    currentResponseStatus = activeResponse?.status || null;
    if (textarea) textarea.value = activeResponse?.body || "";
    setText("#char-counter", `${textarea?.value.length || 0} / 5,000 characters`);

    const assignee = document.getElementById("assign-select");
    if (assignee) {
      assignee.replaceChildren(new Option("Unassigned", ""));
      for (const member of membersResult.members || []) {
        const option = new Option(`${member.user_id} · ${member.role.replaceAll("_", " ")}`, member.user_id);
        assignee.append(option);
      }
      assignee.value = review.assigned_user_id || "";
      if (assignee.dataset.bound !== "true") {
        assignee.dataset.bound = "true";
        assignee.addEventListener("change", async () => {
          try {
            await apiRequest(`${base}/assignment`, {
              method: "PATCH",
              body: JSON.stringify({ assignedUserId: assignee.value }),
            });
            showToast("Review assignment saved.");
          } catch (error) {
            showToast(error.message);
          }
        });
      }
    }

    const templateSelect = document.getElementById("template-select");
    if (templateSelect) {
      templateSelect.replaceChildren(new Option("Insert saved template…", ""));
      for (const template of templatesResult.templates || []) {
        const option = new Option(template.name, String(template.id));
        option.dataset.templateBody = template.body;
        templateSelect.append(option);
      }
      if (templateSelect.dataset.bound !== "true") {
        templateSelect.dataset.bound = "true";
        templateSelect.addEventListener("change", () => {
          const templateBody = templateSelect.selectedOptions[0]?.dataset.templateBody;
          if (templateBody && textarea) {
            textarea.value = templateBody;
            setText("#char-counter", `${textarea.value.length} / 5,000 characters`);
          }
        });
      }
    }

    const historyList = document.getElementById("response-history");
    if (historyList) {
      const entries = [
        ...responses.map((item) => ({ ...item, recorded_at: item.updated_at })),
        ...(responseResult.history || []),
      ].sort((a, b) => new Date(b.recorded_at).getTime() - new Date(a.recorded_at).getTime());
      historyList.replaceChildren(...(entries.length ? entries.map((item) => {
        const entry = document.createElement("article");
        entry.className = "rounded border border-border p-3";
        const label = document.createElement("p");
        label.className = "text-xs uppercase text-secondary-text";
        label.textContent = `${item.status} · ${new Date(item.recorded_at).toLocaleString()}`;
        const body = document.createElement("p");
        body.className = "mt-1 whitespace-pre-wrap text-sm text-on-surface";
        body.textContent = item.body;
        entry.append(label, body);
        return entry;
      }) : [Object.assign(document.createElement("p"), { textContent: "No response history yet." })]));
    }

    const notesList = document.getElementById("review-internal-notes");
    if (notesList) {
      notesList.replaceChildren(...(notesResult.notes.length ? notesResult.notes.map((note) => {
        const entry = document.createElement("p");
        entry.className = "rounded bg-surface-subtle p-2 whitespace-pre-wrap";
        entry.textContent = `${note.author_user_id} · ${new Date(note.created_at).toLocaleString()}: ${note.body}`;
        return entry;
      }) : [Object.assign(document.createElement("p"), { textContent: "No internal notes yet." })]));
    }

    const tagsList = document.getElementById("review-tags");
    if (tagsList) {
      tagsList.replaceChildren(...(tagsResult.tags.length ? tagsResult.tags.map((tag) => {
        const chip = document.createElement("span");
        chip.className = "inline-flex items-center gap-1 rounded bg-primary-light px-2 py-1 text-on-primary-light";
        chip.textContent = tag.name;
        const remove = document.createElement("button");
        remove.type = "button";
        remove.setAttribute("aria-label", `Remove ${tag.name} tag`);
        remove.textContent = "×";
        remove.addEventListener("click", async () => {
          try {
            await apiRequest(`${base}/tags/${encodeURIComponent(tag.id)}`, { method: "DELETE" });
            await loadReviewDetail();
          } catch (error) {
            showToast(error.message);
          }
        });
        chip.append(remove);
        return chip;
      }) : [Object.assign(document.createElement("p"), { textContent: "No tags." })]));
    }

    const mediaList = document.getElementById("review-media-list");
    if (mediaList) {
      const publicMedia = (mediaResult.media || []).filter((item) => item.visibility === "public" && item.public_url);
      mediaList.replaceChildren(...(publicMedia.length ? publicMedia.map((media) => {
        const image = document.createElement("img");
        image.src = media.public_url;
        image.alt = `Customer-submitted ${media.media_type}`;
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        image.className = "max-h-40 max-w-full rounded border border-border object-contain";
        return image;
      }) : [Object.assign(document.createElement("p"), {
        textContent: "No customer media is available. Private media requires a configured secure storage service.",
      })]));
    }

    const updatesList = document.getElementById("review-updates-list");
    if (updatesList) {
      updatesList.replaceChildren(...(updatesResult.updates.length ? updatesResult.updates.map((update) => {
        const item = document.createElement("p");
        item.className = "rounded bg-surface-subtle p-2 whitespace-pre-wrap";
        item.textContent = `${new Date(update.created_at).toLocaleString()}: ${update.body}`;
        return item;
      }) : [Object.assign(document.createElement("p"), { textContent: "No customer updates." })]));
    }

    const disputesList = document.getElementById("review-disputes");
    if (disputesList) {
      disputesList.replaceChildren(...(disputesResult.disputes.length ? disputesResult.disputes.map((dispute) => {
        const item = document.createElement("article");
        item.className = "rounded bg-surface-subtle p-3";
        const status = document.createElement("p");
        status.className = "font-medium";
        status.textContent = `Report #${dispute.id}: ${dispute.status.replaceAll("_", " ")}`;
        const details = document.createElement("p");
        details.className = "mt-1 whitespace-pre-wrap";
        details.textContent = `${dispute.reason} · ${dispute.details}${dispute.moderation_decision ? ` · Decision: ${dispute.moderation_decision}` : ""}${dispute.moderation_reason ? ` — ${dispute.moderation_reason}` : ""}`;
        item.append(status, details);
        const appealStatus = String(dispute.appeal_status || "");
        if (appealStatus) {
          const appealState = document.createElement("p");
          appealState.className = "mt-2 text-sm text-secondary-text";
          appealState.textContent = `Appeal: ${appealStatus.replaceAll("_", " ")}${dispute.appeal_decision_reason ? ` · ${dispute.appeal_decision_reason}` : ""}`;
          item.append(appealState);
        }
        if (appealStatus === "awaiting_information") {
          const appeal = document.createElement("button");
          appeal.type = "button";
          appeal.className = "mt-2 rounded border border-border px-3 py-1.5 text-sm";
          appeal.textContent = "Provide additional appeal information";
          appeal.addEventListener("click", () => openReviewAppealDialog(base, dispute.id, true));
          item.append(appeal);
        } else if (["decision_upheld", "decision_removed"].includes(dispute.status) && !appealStatus) {
          const appeal = document.createElement("button");
          appeal.type = "button";
          appeal.className = "mt-2 rounded border border-border px-3 py-1.5 text-sm";
          appeal.textContent = "Submit appeal";
          appeal.addEventListener("click", () => openReviewAppealDialog(base, dispute.id));
          item.append(appeal);
        }
        return item;
      }) : [Object.assign(document.createElement("p"), { textContent: "No policy reports submitted." })]));
    }
    await apiRequest(`${base}/state`, {
      method: "PATCH",
      body: JSON.stringify({ read: true }),
    });

    const noteForm = document.getElementById("review-note-form");
    if (noteForm && noteForm.dataset.bound !== "true") {
      noteForm.dataset.bound = "true";
      noteForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = document.getElementById("review-note-input");
      if (!input.value.trim()) return;
      try {
        await apiRequest(`${base}/notes`, { method: "POST", body: JSON.stringify({ body: input.value.trim() }) });
        input.value = "";
        await loadReviewDetail();
        showToast("Internal note saved.");
      } catch (error) {
        showToast(error.message);
      }
      });
    }
    const tagForm = document.getElementById("review-tag-form");
    if (tagForm && tagForm.dataset.bound !== "true") {
      tagForm.dataset.bound = "true";
      tagForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = document.getElementById("review-tag-input");
      if (!input.value.trim()) return;
      try {
        await apiRequest(`${base}/tags`, { method: "POST", body: JSON.stringify({ name: input.value.trim() }) });
        input.value = "";
        await loadReviewDetail();
      } catch (error) {
        showToast(error.message);
      }
      });
    }
  }

  function appendDialogField(form, title, input) {
    const label = document.createElement("label");
    label.className = "mb-3 block text-sm font-medium text-on-surface";
    label.textContent = title;
    input.className = "mt-1 block w-full rounded border border-border px-3 py-2 text-sm";
    label.append(input);
    form.append(label);
  }

  function openResponseTemplateDialog(workspaceId) {
    const form = document.createElement("form");
    const name = document.createElement("input");
    name.type = "text";
    name.required = true;
    name.minLength = 2;
    name.maxLength = 120;
    name.placeholder = "Template name";
    const body = document.createElement("textarea");
    body.required = true;
    body.maxLength = 5000;
    body.rows = 5;
    body.value = document.getElementById("composer-text")?.value || "";
    appendDialogField(form, "Template name", name);
    appendDialogField(form, "Response text", body);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "rounded bg-primary px-3 py-2 text-sm text-on-primary";
    submit.textContent = "Save template";
    form.append(submit);
    showDialog("Save response template", form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const { template } = await apiRequest(
          `/api/workspaces/${encodeURIComponent(workspaceId)}/review-response-templates`,
          { method: "POST", body: JSON.stringify({ name: name.value.trim(), body: body.value.trim() }) },
        );
        const option = new Option(template.name, String(template.id));
        option.dataset.templateBody = template.body;
        document.getElementById("template-select")?.append(option);
        form.closest('[role="dialog"]')?.parentElement?.remove();
        showToast("Response template saved.");
      } catch (error) {
        showToast(error.message);
        submit.disabled = false;
      }
    });
  }

  function openReviewDisputeDialog(base) {
    const form = document.createElement("form");
    const reason = document.createElement("select");
    for (const [value, label] of [
      ["spam", "Spam or fake engagement"],
      ["conflict_of_interest", "Conflict of interest"],
      ["harassment", "Harassment or hate speech"],
      ["personal_information", "Private personal information"],
      ["other", "Other policy violation"],
    ]) reason.append(new Option(label, value));
    const details = document.createElement("textarea");
    details.required = true;
    details.minLength = 10;
    details.maxLength = 5000;
    details.rows = 5;
    details.placeholder = "Describe the specific policy violation and any supporting context.";
    appendDialogField(form, "Report reason", reason);
    appendDialogField(form, "Supporting information (10–5,000 characters)", details);
    const guidance = document.createElement("p");
    guidance.className = "mb-3 text-xs text-secondary-text";
    guidance.textContent = "Submitting a report does not remove a review or mean a moderation decision has been made.";
    form.append(guidance);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "rounded bg-primary px-3 py-2 text-sm text-on-primary";
    submit.textContent = "Submit policy report";
    form.append(submit);
    showDialog("Report review for policy moderation", form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await apiRequest(`${base}/disputes`, {
          method: "POST",
          body: JSON.stringify({ reason: reason.value, details: details.value.trim() }),
        });
        form.closest('[role="dialog"]')?.parentElement?.remove();
        await loadReviewDetail();
        showToast("Policy report submitted. No moderation decision has been made.");
      } catch (error) {
        showToast(error.message);
        submit.disabled = false;
      }
    });
  }

  function openReviewAppealDialog(base, disputeId, resubmitting = false) {
    const form = document.createElement("form");
    const details = document.createElement("textarea");
    details.required = true;
    details.minLength = 10;
    details.maxLength = 5000;
    details.rows = 5;
    details.placeholder = resubmitting
      ? "Provide the additional information requested by the reviewer."
      : "Explain why the moderation decision should be reconsidered.";
    appendDialogField(form, resubmitting ? "Additional appeal information (10–5,000 characters)" : "Appeal details (10–5,000 characters)", details);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "rounded bg-primary px-3 py-2 text-sm text-on-primary";
    submit.textContent = resubmitting ? "Resubmit information" : "Submit appeal";
    form.append(submit);
    showDialog(resubmitting ? "Provide additional appeal information" : "Appeal moderation decision", form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        await apiRequest(`${base}/disputes/${encodeURIComponent(disputeId)}/appeal`, {
          method: "PATCH",
          body: JSON.stringify({ details: details.value.trim() }),
        });
        form.closest('[role="dialog"]')?.parentElement?.remove();
        await loadReviewDetail();
        showToast(resubmitting ? "Additional appeal information submitted." : "Appeal submitted.");
      } catch (error) {
        showToast(error.message);
        submit.disabled = false;
      }
    });
  }

  async function openCreateReviewIssueDialog(workspaceId, reviewId, suggestedSummary = "", suggestedCategory = "other") {
    const { members } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/members`);
    const form = document.createElement("form");
    const summary = document.createElement("textarea");
    summary.required = true;
    summary.minLength = 3;
    summary.maxLength = 5000;
    summary.rows = 4;
    summary.placeholder = "Describe the customer issue and requested follow-up.";
    summary.value = suggestedSummary;
    const category = document.createElement("select");
    for (const value of ["delivery", "product_quality", "billing", "customer_service", "other"]) {
      category.append(new Option(value.replaceAll("_", " "), value));
    }
    if (["delivery", "product_quality", "billing", "customer_service", "other"].includes(suggestedCategory)) {
      category.value = suggestedCategory;
    }
    const priority = document.createElement("select");
    for (const value of ["low", "medium", "high", "urgent"]) {
      priority.append(new Option(value, value));
    }
    const assignee = document.createElement("select");
    assignee.append(new Option("Unassigned", ""));
    for (const member of members || []) {
      assignee.append(new Option(`${member.user_id} · ${member.role.replaceAll("_", " ")}`, member.user_id));
    }
    appendDialogField(form, "Issue summary", summary);
    appendDialogField(form, "Category", category);
    appendDialogField(form, "Priority", priority);
    appendDialogField(form, "Assigned member", assignee);
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.className = "rounded bg-primary px-3 py-2 text-sm text-on-primary";
    submit.textContent = "Create issue";
    form.append(submit);
    showDialog("Create customer issue", form);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const { issue } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues`, {
          method: "POST",
          body: JSON.stringify({
            businessReviewId: reviewId,
            summary: summary.value.trim(),
            category: category.value,
            priority: priority.value,
            assignedUserId: assignee.value,
          }),
        });
        location.assign(`/screens/issue_resolution_details.html?issueId=${encodeURIComponent(issue.id)}`);
      } catch (error) {
        showToast(error.message);
        submit.disabled = false;
      }
    });
  }

  function authRequest(path, payload) {
    return apiRequest(`/api/auth/${path}`, {
      method: payload ? "POST" : "GET",
      body: payload ? JSON.stringify(payload) : undefined,
    });
  }

  async function saveRecord(resource, data, method = "POST", id) {
    const url = id ? `/api/records/${resource}/${id}` : `/api/records?resource=${resource}`;
    return apiRequest(url, {
      method,
      body: method === "DELETE" ? undefined : JSON.stringify(data),
    });
  }

  function getFormValues(form) {
    const values = {};
    form.querySelectorAll("input, select, textarea").forEach((field) => {
      if (field.type === "password" || field.type === "checkbox" && field.closest("#login-form,#signup-form")) return;
      const key = field.name || field.id || field.labels?.[0]?.textContent?.trim();
      if (!key) return;
      values[key] = field.type === "checkbox" ? field.checked : field.value.trim();
    });
    return values;
  }

  function setAuthFeedback(form, message, isError = false) {
    const feedback = form.querySelector("#login-feedback, #signup-feedback");
    if (!feedback) {
      showToast(message);
      return;
    }
    const text = feedback.querySelector("[data-design-text-token]");
    if (text) text.textContent = message;
    feedback.hidden = false;
    feedback.classList.toggle("bg-negative-light", isError);
    feedback.classList.toggle("text-negative-text", isError);
  }

  function readPendingBusinessSignup() {
    try {
      const value = JSON.parse(sessionStorage.getItem("verity.pendingBusinessSignup") || "null");
      if (!value || typeof value.company !== "string") return null;
      return {
        company: value.company,
        category: typeof value.category === "string" ? value.category : "",
        website: typeof value.website === "string" ? value.website : "",
      };
    } catch {
      return null;
    }
  }

  function businessRedirectTarget() {
    const requested = new URLSearchParams(location.search).get("redirectTo") || "";
    return requested.startsWith("/screens/") && !requested.startsWith("//")
      ? requested
      : "/screens/business_overview_dashboard.html";
  }

  function hasActiveBusinessProfile(session) {
    const activeWorkspace = session.workspaces?.find(
      (workspace) => String(workspace.id) === String(session.activeWorkspaceId),
    ) || session.workspaces?.[0];
    return activeWorkspace?.has_business_profile === true;
  }

  function hydrateCurrentUser(user) {
    const name = typeof user?.name === "string" && user.name.trim() ? user.name.trim() : "";
    const email = typeof user?.email === "string" && user.email.trim() ? user.email.trim() : "";
    const displayName = name || email || "Business user";
    const initials = displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase();
    document.querySelectorAll("[data-current-user-name]").forEach((element) => {
      element.textContent = displayName;
    });
    document.querySelectorAll("[data-current-user-email]").forEach((element) => {
      element.textContent = email || "Signed-in account";
    });
    document.querySelectorAll("[data-current-user-initials]").forEach((element) => {
      element.textContent = initials;
    });
    const sidebarAccount = document.querySelector("#app-sidebar [data-current-user-name]")?.parentElement;
    const sidebarInitial = sidebarAccount?.previousElementSibling?.querySelector("span");
    if (sidebarInitial) sidebarInitial.textContent = initials;
    document.querySelectorAll('header button[aria-label="Account menu"] span span').forEach((element) => {
      element.textContent = initials;
    });
    document.querySelectorAll("#profile-btn").forEach((element) => element.setAttribute("aria-label", displayName));
    const greeting = document.getElementById("dashboard-greeting");
    if (greeting) greeting.textContent = `Welcome back, ${displayName}`;
  }

  function showWorkspaceInitializationError(error) {
    const status = document.getElementById("workspace-load-status");
    if (!status) {
      showToast(`Could not load your workspace: ${error.message}`);
      return;
    }
    status.setAttribute("role", "alert");
    status.replaceChildren(document.createTextNode(
      `Could not load your workspace: ${error.message}`,
    ));
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary";
    retry.textContent = "Try again";
    retry.addEventListener("click", () => location.reload());
    status.append(retry);
  }

  function markWorkspacePageReady() {
    delete document.documentElement.dataset.sessionPending;
    document.getElementById("workspace-load-status")?.remove();
  }

  async function completeBusinessSignup() {
    const pending = readPendingBusinessSignup();
    if (!pending) throw new Error("Business registration details are missing. Start signup again.");
    const session = await apiRequest("/api/session");
    if (!session.authenticated) throw new Error("Verify your email and sign in to finish business registration.");
    let workspace = session.workspaces?.find((item) => item.name === pending.company);
    if (!workspace) {
      const created = await apiRequest("/api/workspaces", {
        method: "POST",
        body: JSON.stringify({ name: pending.company }),
      });
      workspace = created.workspace;
    }
    const hasBusinessProfile = workspace.has_business_profile === true;
    await apiRequest("/api/workspaces/active", {
      method: "PUT",
      body: JSON.stringify({ workspaceId: workspace.id }),
    });
    localStorage.setItem("verity.activeWorkspaceId", String(workspace.id));
    if (!hasBusinessProfile) {
      await apiRequest(workspaceApiPath("profile"), {
        method: "PATCH",
        body: JSON.stringify({
          businessName: pending.company,
          category: pending.category || "",
          website: pending.website || "",
        }),
      });
    }
    sessionStorage.removeItem("verity.pendingBusinessSignup");
    location.assign("/screens/business_overview_dashboard.html");
  }

  function prepareAuthenticatedBusinessSetup(session) {
    window.veritySession = session;
    window.verityBusinessSetupMode = true;
    const form = document.getElementById("signup-form");
    if (!form) return;

    for (const id of ["signup-name", "signup-email", "signup-password"]) {
      const field = document.getElementById(id);
      if (!field) continue;
      const fieldGroup = field.closest("div.flex.flex-col");
      if (!fieldGroup) continue;
      fieldGroup.hidden = true;
      fieldGroup.parentElement.classList.remove("sm:grid-cols-2");
    }
    document.getElementById("google-signup-btn")?.setAttribute("hidden", "");

    const section = form.closest("section");
    const heading = section?.querySelector("h1");
    const description = section?.querySelector("h1 + p");
    if (heading) heading.textContent = "Create your business profile";
    if (description) description.textContent = "Add your business name and optional details. You can update them later.";
    const submitLabel = form.querySelector('button[type="submit"] [data-design-text-token]');
    if (submitLabel) submitLabel.textContent = "Create Business Profile";
    const company = new URLSearchParams(location.search).get("company");
    const companyInput = document.getElementById("signup-company");
    if (company && companyInput && !companyInput.value) companyInput.value = company;
  }

  async function verifyEmailCode(email, code) {
    if (!/^[0-9]{6}$/.test(code)) throw new Error("Enter the six-digit verification code.");
    const verification = await window.verityAuth.emailOtp.verifyEmail({ email, otp: code });
    if (verification.error) throw new Error(verification.error.message || "The email verification code is invalid or expired.");
    const result = await window.verityAuth.getSession();
    if (result.error) throw new Error(result.error.message || "Unable to verify the sign-in session.");
    if (!result.data?.user) throw new Error("Email verified. Sign in to continue.");
    if (readPendingBusinessSignup()) {
      await completeBusinessSignup();
      return;
    }
    location.assign(businessRedirectTarget());
  }

  async function resendEmailCode(email) {
    if (!email) throw new Error("Enter your email address first.");
    const result = await window.verityAuth.emailOtp.sendVerificationOtp({
      email,
      type: "email-verification",
    });
    if (result.error) throw new Error(result.error.message || "A verification code could not be sent.");
    showToast("A new verification code was sent.");
  }

  async function startGoogleSignIn(isSignup) {
    const signupForm = document.getElementById("signup-form");
    if (isSignup) {
      const company = document.getElementById("signup-company")?.value.trim();
      const category = document.getElementById("signup-category")?.value || "";
      const website = document.getElementById("signup-website")?.value.trim() || "";
      const accepted = signupForm?.querySelector('input[type="checkbox"]')?.checked;
      if (!company || !accepted) {
        setAuthFeedback(signupForm, "Enter your business name and confirm you are authorised to represent it.", true);
        return;
      }
      sessionStorage.setItem("verity.pendingBusinessSignup", JSON.stringify({
        company,
        category,
        website,
      }));
    }
    const result = await window.verityAuth.signIn.social({
      provider: "google",
      callbackURL: isSignup
        ? `${location.origin}/screens/business_signup.html?oauth=1`
        : location.href,
      requestSignUp: isSignup,
    });
    if (result.error) throw new Error(result.error.message || "Google sign-in could not be started.");
  }

  async function submitPasswordReset(form) {
    const password = document.getElementById("new-password").value;
    const confirmPassword = document.getElementById("confirm-password").value;
    const token = new URLSearchParams(location.search).get("token");
    if (!token) throw new Error("This reset link is invalid or missing its token.");
    if (password.length < 8) throw new Error("Use a password with at least 8 characters.");
    if (password !== confirmPassword) throw new Error("The passwords do not match.");

    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await authRequest("reset-password", { token, newPassword: password });
      showDialog(
        "Password updated",
        Object.assign(document.createElement("p"), {
          textContent: "Your password was updated. Return to the sign-in page to access your workspace.",
        }),
      );
      form.reset();
    } finally {
      submit.disabled = false;
    }
  }

  async function submitAuthForm(form) {
    const submit = form.querySelector('button[type="submit"]');
    const email = form.querySelector('input[type="email"]')?.value.trim();
    const password = form.querySelector('input[type="password"]')?.value || "";
    submit.disabled = true;
    try {
      if (form.id === "signup-form") {
        const name = document.getElementById("signup-name").value.trim();
        const company = document.getElementById("signup-company").value.trim();
        const category = document.getElementById("signup-category").value;
        const website = document.getElementById("signup-website").value.trim();
        const accepted = form.querySelector('input[type="checkbox"]')?.checked;
        if (window.verityBusinessSetupMode) {
          if (!company || !accepted) {
            throw new Error("Enter your business name and confirm you are authorised to represent it.");
          }
          sessionStorage.setItem("verity.pendingBusinessSignup", JSON.stringify({
            company,
            category,
            website,
          }));
          await completeBusinessSignup();
          return;
        }
        if (!name || !company || !accepted || !email || !password) {
          throw new Error("Enter your name and business, and accept the business terms.");
        }
        await authRequest("sign-up/email", { name, email, password });
        sessionStorage.setItem("verity.pendingBusinessSignup", JSON.stringify({ company, category, website }));
        form.hidden = true;
        const verification = document.getElementById("signup-verification");
        verification.hidden = false;
        document.getElementById("signup-verification-message").textContent =
          `Enter the six-digit verification code sent to ${email}.`;
        document.getElementById("signup-verification-code").focus();
        return;
      }

      if (!email || !password) throw new Error("Enter your work email and password.");
      const result = await window.verityAuth.signIn.email({
        email,
        password,
        rememberMe: form.querySelector('input[type="checkbox"]')?.checked ?? true,
      });
      if (result.error) {
        throw new Error(result.error.message || "Sign-in failed. Check your email and password.");
      }
      setAuthFeedback(form, "Signed in. Opening your workspace…");
      location.assign(businessRedirectTarget());
    } finally {
      submit.disabled = false;
    }
  }

  let authClientPromise;

  function loadAuthClient() {
    if (window.verityAuth) return Promise.resolve(window.verityAuth);
    if (!authClientPromise) {
      authClientPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/auth-client.js";
        script.async = true;
        script.onload = () => {
          if (window.verityAuth) {
            resolve(window.verityAuth);
          } else {
            authClientPromise = null;
            reject(new Error("Authentication client could not be initialized."));
          }
        };
        script.onerror = () => {
          authClientPromise = null;
          reject(new Error("Authentication client could not be loaded. Try again."));
        };
        document.head.append(script);
      });
    }
    return authClientPromise;
  }

  async function signOut() {
    const authClient = await loadAuthClient();
    const result = await authClient.signOut();
    if (result?.error) throw new Error(result.error.message || "Sign-out could not be completed.");
    localStorage.removeItem("verity.activeWorkspaceId");
    sessionStorage.removeItem("verity.pendingBusinessSignup");
    location.replace("/screens/business_login.html");
  }

  function wireSignOutControl(control) {
    control.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (control.dataset.signingOut === "true") return;
      control.dataset.signingOut = "true";
      control.setAttribute("aria-disabled", "true");
      showToast("Signing out…");
      void signOut().catch((error) => {
        delete control.dataset.signingOut;
        control.removeAttribute("aria-disabled");
        showToast(error.message || "Sign-out could not be completed.");
      });
    });
  }

  document.querySelectorAll("[data-sign-out]").forEach(wireSignOutControl);

  document.addEventListener("click", (event) => {
    const button = event.target.closest("#google-signin-btn, #google-signup-btn, #show-login-verification-btn, #verify-signup-email-btn, #resend-signup-verification-btn, #verify-login-email-btn, #resend-login-verification-btn");
    if (!button) return;
    event.preventDefault();
    button.disabled = true;
    void (async () => {
      try {
        if (button.id === "google-signin-btn" || button.id === "google-signup-btn") {
          await startGoogleSignIn(button.id === "google-signup-btn");
          return;
        }
        if (button.id === "show-login-verification-btn") {
          document.getElementById("login-verification").hidden = false;
          await resendEmailCode(document.getElementById("login-email").value.trim());
          return;
        }
        if (button.id === "resend-signup-verification-btn") {
          const pending = readPendingBusinessSignup();
          const email = document.getElementById("signup-email")?.value.trim();
          await resendEmailCode(email || pending?.email || "");
          return;
        }
        if (button.id === "verify-signup-email-btn") {
          const pending = readPendingBusinessSignup();
          const email = document.getElementById("signup-email")?.value.trim();
          if (!pending) throw new Error("Business registration details are missing. Start signup again.");
          await verifyEmailCode(email || pending.email, document.getElementById("signup-verification-code").value.trim());
          return;
        }
        const email = document.getElementById("login-email").value.trim();
        if (button.id === "resend-login-verification-btn") {
          await resendEmailCode(email);
          return;
        }
        await verifyEmailCode(email, document.getElementById("login-verification-code").value.trim());
      } catch (error) {
        showToast(error.message || "Authentication could not be completed.");
      } finally {
        button.disabled = false;
      }
    })();
  });

  function createRecordEditor(resource, initial = {}, onSave) {
    const form = document.createElement("form");
    const fields = Object.keys(initial).length ? initial : {
      name: "",
      status: "Active",
      notes: "",
    };
    const inputs = new Map();
    for (const [key, value] of Object.entries(fields)) {
      const label = document.createElement("label");
      label.textContent = key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
      label.style.cssText = "display:grid;gap:5px;margin:12px 0;font-weight:500";
      const input = document.createElement(typeof value === "boolean" ? "input" : "textarea");
      if (typeof value === "boolean") {
        input.type = "checkbox";
        input.checked = value;
      } else {
        input.value = typeof value === "string" ? value : JSON.stringify(value);
        input.rows = 2;
        input.style.cssText = "box-sizing:border-box;width:100%;padding:8px;border:1px solid #CBD5E6;border-radius:4px;font:14px Inter,sans-serif";
      }
      inputs.set(key, input);
      label.append(input);
      form.append(label);
    }
    const submit = document.createElement("button");
    submit.type = "submit";
    submit.textContent = "Save";
    Object.assign(submit.style, {
      marginTop: "12px", padding: "9px 14px", border: "0", borderRadius: "5px",
      background: "#2457D6", color: "#fff", font: "500 13px Inter,sans-serif",
    });
    form.append(submit);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      try {
        const data = {};
        for (const [key, input] of inputs) {
          data[key] = input.type === "checkbox" ? input.checked : input.value.trim();
        }
        await onSave(resource, data);
        form.closest("[role=dialog]")?.parentElement?.remove();
        await renderSavedRecords(resource);
        showToast("Workspace record saved.");
      } catch (error) {
        showToast(error.message);
        submit.disabled = false;
      }
    });
    return form;
  }

  function openCreateRecord(resource, initial, title) {
    showDialog(title || `Add ${resource.replaceAll("_", " ")}`, createRecordEditor(resource, initial, saveRecord));
  }

  async function renderSavedRecords(resource) {
    const main = document.querySelector("main");
    if (!main) return;
    let panel = document.getElementById("saved-workspace-records");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "saved-workspace-records";
      panel.className = "mx-4 mb-5 rounded-md border border-border bg-surface p-4 sm:mx-6 lg:mx-8";
      main.prepend(panel);
    }

    try {
      const result = await apiRequest(`/api/records?resource=${resource}`);
      if (!result.records.length) {
        panel.remove();
        return;
      }
      panel.replaceChildren();
      const heading = document.createElement("h2");
      heading.className = "mb-3 text-base font-semibold text-on-surface";
      heading.textContent = "Saved workspace records";
      panel.append(heading);
      const list = document.createElement("div");
      list.className = "grid gap-2";
      for (const record of result.records) {
        const row = document.createElement("div");
        row.className = "flex flex-wrap items-center justify-between gap-2 rounded border border-border p-3";
        const text = document.createElement("p");
        text.className = "min-w-0 flex-1 text-sm text-secondary-text";
        text.textContent = Object.entries(record.data)
          .filter(([, value]) => value !== "" && value !== null && value !== undefined)
          .map(([key, value]) => `${key.replace(/([A-Z])/g, " $1")}: ${String(value)}`)
          .join(" · ");
        const actions = document.createElement("div");
        actions.className = "flex gap-2";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "rounded border border-border px-2.5 py-1 text-xs text-primary";
        edit.textContent = "Edit";
        edit.addEventListener("click", () => {
          showDialog("Edit saved record", createRecordEditor(resource, record.data, async (_resource, data) => {
            await saveRecord(resource, data, "PATCH", record.id);
          }));
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "rounded border border-border px-2.5 py-1 text-xs text-negative-text";
        remove.textContent = "Delete";
        remove.addEventListener("click", async () => {
          if (!confirm("Delete this saved workspace record?")) return;
          try {
            await saveRecord(resource, {}, "DELETE", record.id);
            await renderSavedRecords(resource);
            showToast("Workspace record deleted.");
          } catch (error) {
            showToast(error.message);
          }
        });
        actions.append(edit, remove);
        row.append(text, actions);
        list.append(row);
      }
      panel.append(list);
    } catch (error) {
      if (error.message.includes("Sign in")) return;
      showToast(error.message);
    }
  }

  function initializeQrCode() {
    if (page !== "qr_code_generator") return;
    const branch = document.getElementById("qr-branch");
    const headline = document.getElementById("qr-headline");
    const destination = document.getElementById("qr-url");
    const image = document.getElementById("qr-code-image");
    const status = document.getElementById("qr-code-status");
    const targetType = document.getElementById("qr-target-type");
    const targetId = document.getElementById("qr-target-id");
    const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
    let activeSvg = "";
    let activeId = "";

    async function generate() {
      status.textContent = "Creating a secure review link…";
      status.hidden = false;
      image.classList.add("hidden");
      try {
        const result = await apiRequest("/api/qr-codes", {
          method: "POST",
          body: JSON.stringify({
            targetType: targetType.value,
            targetId: targetId.value || undefined,
            branchName: branch.value,
            headline: headline.value.trim(),
            dark: document.getElementById("qr-dark").value,
            light: document.getElementById("qr-light").value,
            formId: document.getElementById("qr-form").value || undefined,
          }),
        });
        activeId = String(result.id);
        activeSvg = result.svg;
        destination.value = result.shareUrl;
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSvg)}`;
        image.classList.remove("hidden");
        status.hidden = true;
        document.getElementById("preview-branch-name").textContent = result.branchName;
        document.getElementById("preview-headline").textContent = headline.value.trim();
        await loadCodes();
        showToast("QR code saved.");
      } catch (error) {
        activeSvg = "";
        status.textContent = error.message;
        status.hidden = false;
      }
    }

    async function loadCodes() {
      const { qrCodes } = await apiRequest(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/collection/qr-codes`,
      );
      const list = document.getElementById("saved-qr-list");
      list.replaceChildren();
      if (!qrCodes.length) {
        const empty = document.createElement("p");
        empty.textContent = "No QR codes have been created for this workspace.";
        list.append(empty);
        return;
      }
      qrCodes.forEach((code) => {
        const row = document.createElement("div");
        row.className = "flex flex-wrap items-center justify-between gap-2 rounded border border-border p-3";
        const details = document.createElement("span");
        details.textContent = `${code.label} · ${Number(code.scan_count).toLocaleString()} scans · ${code.status}`;
        const actions = document.createElement("div");
        actions.className = "flex gap-2";
        const preview = document.createElement("button");
        preview.type = "button";
        preview.className = "rounded border border-border px-3 py-1 text-on-surface";
        preview.textContent = "Use";
        preview.addEventListener("click", () => {
          activeId = String(code.id);
          activeSvg = code.svg;
          destination.value = code.public_url;
          image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSvg)}`;
          image.classList.remove("hidden");
          status.hidden = true;
          headline.value = code.headline;
          document.getElementById("preview-branch-name").textContent = code.label;
          document.getElementById("preview-headline").textContent = code.headline;
        });
        actions.append(preview);
        if (code.status === "active") {
          const archive = document.createElement("button");
          archive.type = "button";
          archive.className = "rounded border border-border px-3 py-1 text-negative-text";
          archive.textContent = "Archive";
          archive.addEventListener("click", async () => {
            if (!confirm(`Archive the "${code.label}" QR code? Existing links will stop accepting reviews.`)) return;
            try {
              await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/qr-codes/${encodeURIComponent(code.id)}`, {
                method: "PATCH",
                body: JSON.stringify({ status: "archived" }),
              });
              await loadCodes();
            } catch (error) {
              showToast(error.message);
            }
          });
          actions.append(archive);
        }
        row.append(details, actions);
        list.append(row);
      });
    }

    targetType.addEventListener("change", () => {
      const type = targetType.value;
      branch.parentElement.hidden = type !== "location";
      targetId.hidden = !["product", "service"].includes(type);
      targetId.replaceChildren();
      const options = type === "product" ? window.verityProducts || [] : window.verityServices || [];
      options.forEach((item) => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name;
        targetId.append(option);
      });
    });
    headline.addEventListener("input", () => {
      document.getElementById("preview-headline").textContent = headline.value.trim() || "Share your honest experience";
    });
    targetId.addEventListener("change", () => {
      const items = targetType.value === "product" ? window.verityProducts || [] : window.verityServices || [];
      const chosen = items.find((item) => String(item.id) === targetId.value);
      if (chosen) document.getElementById("preview-branch-name").textContent = chosen.name;
    });
    document.getElementById("generate-qr-btn").addEventListener("click", () => void generate());
    document.getElementById("copy-url-btn").addEventListener("click", async () => {
      if (!destination.value) return showToast("Generate a review link first.");
      try {
        await navigator.clipboard.writeText(destination.value);
        showToast("Review link copied.");
      } catch {
        showToast("Could not copy the link. Select and copy it instead.");
      }
    });
    document.getElementById("download-svg-btn").addEventListener("click", () => {
      if (!activeSvg) return showToast("Generate a QR code first.");
      const link = document.createElement("a");
      const objectUrl = URL.createObjectURL(new Blob([activeSvg], { type: "image/svg+xml" }));
      link.href = objectUrl;
      link.download = `verity-review-qr-${activeId || "code"}.svg`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    });
    document.getElementById("download-png-btn").addEventListener("click", () => {
      if (!activeSvg) return showToast("Generate a QR code first.");
      const objectUrl = URL.createObjectURL(new Blob([activeSvg], { type: "image/svg+xml" }));
      const qrImage = new Image();
      qrImage.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1024;
        const context = canvas.getContext("2d");
        context.drawImage(qrImage, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          URL.revokeObjectURL(objectUrl);
          if (!blob) return showToast("The QR image could not be exported.");
          const downloadUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = downloadUrl;
          link.download = `verity-review-qr-${activeId || "code"}.png`;
          link.click();
          setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
        }, "image/png");
      };
      qrImage.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        showToast("The QR image could not be exported.");
      };
      qrImage.src = objectUrl;
    });
    document.getElementById("print-qr-btn").addEventListener("click", () => {
      if (!activeSvg) return showToast("Select or create a QR code first.");
      window.print();
    });
    void (async () => {
      try {
        const [locationResult, productsResult, servicesResult, formResult] = await Promise.all([
          apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/locations?status=active&pageSize=100`),
          apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/products?status=active&pageSize=100`),
          apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/services?status=active&pageSize=100`),
          apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/collection/forms`),
        ]);
        const locations = locationResult.locations || [];
        window.verityProducts = productsResult.products || [];
        window.verityServices = servicesResult.services || [];
        const locationNames = locations
          .map((location) => location.name)
          .filter((name) => typeof name === "string" && name.trim());
        if (locationNames.length) {
          branch.replaceChildren(...locationNames.map((name) => {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            return option;
          }));
        }
        const formSelect = document.getElementById("qr-form");
        (formResult.forms || []).filter((form) => form.status === "published").forEach((form) => {
          const option = document.createElement("option");
          option.value = form.id;
          option.textContent = form.name;
          formSelect.append(option);
        });
        targetType.dispatchEvent(new Event("change"));
        await loadCodes();
      } catch (error) {
        status.textContent = `Saved QR codes could not be loaded: ${error.message}`;
        status.hidden = false;
      }
    })();
  }

  function collectFields(ids) {
    return Object.fromEntries(ids.map((id) => {
      const field = document.getElementById(id);
      return [id, field?.type === "checkbox" ? field.checked : field?.value?.trim() || ""];
    }));
  }

  async function saveWithToast(resource, data, message) {
    if (resource === "business_profile") {
      const profile = {
        businessName: data["biz-name"] || data.businessName || data.name || "",
        website: data["biz-website"] || data.website || "",
        category: data["biz-industry"] || data.category || "",
        description: data["biz-desc"] || data.description || "",
        brandMark: data["biz-brand-mark"] || "",
        publicEmail: data["biz-email"] || data.publicEmail || "",
        publicPhone: data["biz-phone"] || data.publicPhone || "",
        address: { street: data["biz-addr"] || data.address || "" },
      };
      const saved = await apiRequest(workspaceApiPath("profile"), {
        method: "PATCH",
        body: JSON.stringify(profile),
      });
      if (saved.profile) {
        setText("#business-profile-name", saved.profile.business_name);
        setText("#business-profile-category", saved.profile.category || "Business category not set");
        setText("#business-profile-description", saved.profile.description || "Add a business description to complete your public profile.");
        setText("#business-profile-website", saved.profile.website || "Not provided");
        setText("#business-profile-email", saved.profile.public_email || "Not provided");
        setText("#business-profile-phone", saved.profile.public_phone || "Not provided");
        setText("#business-profile-address", saved.profile.address?.street || "Not provided");
        const brandMark = saved.profile.brand_mark || String(saved.profile.business_name || "")
          .trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] || "").join("").toUpperCase();
        setText("#business-profile-mark", saved.publicListing?.mark || brandMark || "B");
        const activeWorkspace = window.veritySession?.workspaces?.find(
          (item) => String(item.id) === String(window.veritySession.activeWorkspaceId),
        );
        if (activeWorkspace) activeWorkspace.name = saved.profile.business_name;
        document.querySelectorAll("[data-current-workspace-name]").forEach((element) => {
          element.textContent = saved.profile.business_name;
        });
      }
      showToast(saved.publicListing?.status === "published"
        ? `${message} The public Verity profile API is updated.`
        : `${message} The Verity listing is currently ${saved.publicListing?.status || "unavailable"}.`);
      return;
    }
    if (resource === "workspace_settings") {
      const settings = {
        workspaceName: document.getElementById("ws-name")?.value.trim() || "",
        timezone: document.getElementById("ws-tz")?.value || "",
        language: document.getElementById("ws-lang")?.value || "",
      };
      await apiRequest(workspaceApiPath("settings"), {
        method: "PATCH",
        body: JSON.stringify(settings),
      });
      showToast(message);
      return;
    }
    if (resource === "competitors") {
      const name = typeof data.name === "string" ? data.name : "";
      await apiRequest(workspaceApiPath("competitors"), {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      await loadCompetitors();
      showToast(message);
      return;
    }
    if (resource === "business_locations") {
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/locations`, {
        method: "POST",
        body: JSON.stringify({ name: data.name, address: { street: data.address } }),
      });
      showToast(message);
      return;
    }
    await saveRecord(resource, data);
    await renderSavedRecords(resource);
    showToast(message);
  }

  async function loadPublicReviewForm() {
    const form = document.getElementById("write-review-form");
    const error = document.getElementById("review-link-error");
    if (!form) return;
    const token = new URLSearchParams(location.search).get("token") || "";
    if (!token) {
      error.textContent = "This review link is missing or invalid.";
      error.hidden = false;
      form.hidden = true;
      return;
    }
    try {
      const { businessName, targetName, form: configuration } = await apiRequest(
        `/api/public/review-form?token=${encodeURIComponent(token)}`,
      );
      if (businessName) document.getElementById("review-page-heading").textContent = `Review ${businessName}`;
      if (targetName) {
        const target = document.getElementById("review-target-name");
        target.textContent = `Review target: ${targetName}`;
        target.hidden = false;
      }
      const container = document.getElementById("review-custom-fields");
      for (const [index, dimension] of (configuration.dimensions || []).entries()) {
        const key = dimension.id || `dimension-${index + 1}`;
        const fieldset = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.className = "mb-2 text-sm font-medium";
        legend.textContent = dimension.label;
        const choices = document.createElement("div");
        choices.className = "flex flex-wrap gap-3";
        for (let rating = 1; rating <= 5; rating += 1) {
          const label = document.createElement("label");
          label.className = "flex items-center gap-1 text-sm";
          const input = document.createElement("input");
          input.type = "radio";
          input.name = `review-dimension-${key}`;
          input.value = String(rating);
          input.dataset.reviewAnswer = key;
          input.required = dimension.required === true;
          label.append(input, document.createTextNode(String(rating)));
          choices.append(label);
        }
        fieldset.append(legend, choices);
        container.append(fieldset);
      }
      for (const [index, question] of (configuration.questions || []).entries()) {
        const key = question.id || `question-${index + 1}`;
        const label = document.createElement("label");
        label.className = "grid gap-1.5 text-sm font-medium";
        label.textContent = question.label;
        let input;
        if (question.type === "choice") {
          input = document.createElement("select");
          input.className = "rounded border border-border-strong px-3 py-2 font-normal";
          const empty = document.createElement("option");
          empty.value = "";
          empty.textContent = "Choose an option";
          input.append(empty);
          for (const choice of question.options || []) {
            const option = document.createElement("option");
            option.value = choice;
            option.textContent = choice;
            input.append(option);
          }
        } else {
          input = document.createElement("textarea");
          input.rows = 2;
          input.maxLength = 1000;
          input.className = "rounded border border-border-strong px-3 py-2 font-normal";
        }
        input.dataset.reviewAnswer = key;
        input.required = question.required === true;
        label.append(input);
        container.append(label);
      }
      if (error) error.hidden = true;
    } catch (loadError) {
      if (error) {
        error.textContent = loadError.message;
        error.hidden = false;
      }
      form.hidden = true;
    }
  }

  if (page === "write_a_review") void loadPublicReviewForm();

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    if (form.id === "reset-password-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      void submitPasswordReset(form).catch((error) => showToast(error.message));
      return;
    }
    if (form.id === "write-review-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      const error = document.getElementById("review-submission-error");
      const success = document.getElementById("review-submission-success");
      const submit = form.querySelector('button[type="submit"]');
      error.hidden = true;
      success.hidden = true;
      submit.disabled = true;
      const feedbackAnswers = {};
      document.querySelectorAll("[data-review-answer]").forEach((field) => {
        if (field.type === "radio" && !field.checked) return;
        feedbackAnswers[field.dataset.reviewAnswer] = field.value;
      });
      void apiRequest("/api/public/reviews", {
        method: "POST",
        body: JSON.stringify({
          token: new URLSearchParams(location.search).get("token"),
          customerName: document.getElementById("review-customer-name").value.trim(),
          email: document.getElementById("review-customer-email")?.value.trim() || "",
          phone: document.getElementById("review-customer-phone")?.value.trim() || "",
          orderReference: document.getElementById("review-order-reference")?.value.trim() || "",
          rating: Number(form.querySelector('[name="review-rating"]:checked')?.value),
          reviewText: document.getElementById("review-text").value.trim(),
          feedbackAnswers,
        }),
      }).then(() => {
        success.hidden = false;
        form.querySelectorAll("input, textarea, button").forEach((field) => { field.disabled = true; });
      }).catch((submitError) => {
        error.textContent = submitError.message;
        error.hidden = false;
        submit.disabled = false;
      });
      return;
    }
    if (form.id === "login-form" || form.id === "signup-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      void submitAuthForm(form).catch((error) => {
        setAuthFeedback(form, error.message, true);
      });
      return;
    }
    if (form.id === "support-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      void (async () => {
        const subject = document.getElementById("support-subject").value.trim();
        const details = document.getElementById("support-details").value.trim();
        const confirmation = document.getElementById("support-confirmation");
        const message = document.getElementById("support-confirmation-message");
        const button = form.querySelector('button[type="submit"]');
        confirmation.hidden = true;
        if (subject.length < 3 || details.length < 10) {
          showToast("Enter a subject and at least 10 characters of detail.");
          return;
        }
        button.disabled = true;
        try {
          const result = await apiRequest("/api/support-requests", {
            method: "POST",
            body: JSON.stringify({
              topic: document.getElementById("support-topic").value,
              subject,
              details,
            }),
          });
          message.textContent = `Ticket #SUP-${result.id} saved to the support queue.`;
          confirmation.hidden = false;
          form.reset();
          await loadBusinessSupportRequests(localStorage.getItem("verity.activeWorkspaceId"));
        } catch (error) {
          showToast(error.message);
        } finally {
          button.disabled = false;
        }
      })();
    }
    if (form.id === "note-form") {
      event.preventDefault();
      event.stopImmediatePropagation();
      const note = document.getElementById("internal-note").value.trim();
      if (!note) return showToast("Write a note before saving.");
      if (!currentIssueId) return showToast("Select a customer issue before adding a note.");
      void apiRequest(
        `/api/workspaces/${encodeURIComponent(localStorage.getItem("verity.activeWorkspaceId"))}/issues/${encodeURIComponent(currentIssueId)}/events`,
        {
          method: "POST",
          body: JSON.stringify({ eventType: "internal_note", message: note }),
        },
      ).then(() => {
        form.reset();
        return loadIssueDetail(localStorage.getItem("verity.activeWorkspaceId"));
      }).then(() => {
        showToast("Internal note saved.");
      }).catch((error) => showToast(error.message));
    }
  }, true);

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (link?.dataset.notificationId) {
      event.preventDefault();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      void (async () => {
        try {
          await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/notifications/${encodeURIComponent(link.dataset.notificationId)}/read`, {
            method: "PATCH",
          });
          location.assign(link.href);
        } catch (error) {
          showToast(error.message);
        }
      })();
      return;
    }

    const button = event.target.closest("button");
    if (!button) return;

    const id = button.id;
    if (id === "dashboard-generate-report-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void generateDashboardReport(button).catch((error) => showToast(error.message));
    } else if (id === "save-info-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const form = document.getElementById("business-info-form");
      if (!form?.reportValidity()) return;
      void saveWithToast("business_profile", getFormValues(form), "Business profile saved.");
    } else if (id === "save-settings-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const main = document.querySelector("main");
      void saveWithToast("workspace_settings", getFormValues(main), "Workspace settings saved.");
    } else if (id === "privacy-export-btn" || id === "privacy-delete-btn" || id === "workspace-close-btn" || id === "privacy-retention-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      if (!workspaceId) return showToast("Select a business workspace first.");
      void (async () => {
        try {
          if (id === "privacy-retention-btn") {
            await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/privacy/retention`, {
              method: "POST",
              body: JSON.stringify({
                retentionDays: Number(document.getElementById("privacy-retention-days").value),
                legalHold: document.getElementById("privacy-legal-hold").checked,
              }),
            });
            showToast("Retention policy saved.");
            return;
          }
          if (id === "workspace-close-btn") {
            if (!window.confirm("Submit a workspace closure request? The workspace will remain active until authorized completion.")) return;
            const details = document.getElementById("privacy-request-details").value.trim();
            await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/privacy/close`, {
              method: "POST",
              body: JSON.stringify({ reason: details }),
            });
            showToast("Workspace closure request submitted.");
            return;
          }
          const resource = id === "privacy-export-btn" ? "export" : "deletion";
          const details = document.getElementById("privacy-request-details").value.trim();
          await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/privacy/${resource}`, {
            method: "POST",
            body: JSON.stringify({ details }),
          });
          showToast(resource === "export"
            ? "Personal data export request submitted for review."
            : "Deletion request submitted for review.");
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "save-loc-modal") {
      event.preventDefault(); event.stopImmediatePropagation();
      const name = document.getElementById("new-loc-name").value.trim();
      const address = document.getElementById("new-loc-addr").value.trim();
      if (!name || !address) return showToast("Enter a branch name and street address.");
      let operatingHours;
      try {
        operatingHours = JSON.parse(document.getElementById("new-loc-hours").value || "{}");
      } catch {
        return showToast("Operating hours must be valid JSON.");
      }
      if (!operatingHours || Array.isArray(operatingHours) || typeof operatingHours !== "object") {
        return showToast("Operating hours must be a JSON object.");
      }
      void (async () => {
        const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
        try {
          await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/catalog/locations`, {
            method: "POST",
            body: JSON.stringify({
              name,
              address: { street: address },
              phone: document.getElementById("new-loc-phone").value.trim(),
              email: document.getElementById("new-loc-email").value.trim(),
              timezone: document.getElementById("new-loc-timezone").value.trim() || "UTC",
              operatingHours,
            }),
          });
          document.getElementById("add-loc-modal")?.classList.add("hidden");
          for (const field of ["new-loc-name", "new-loc-addr", "new-loc-phone", "new-loc-email", "new-loc-hours"]) {
            document.getElementById(field).value = "";
          }
          document.getElementById("new-loc-timezone").value = "UTC";
          await loadBusinessLocations(workspaceId);
          showToast("Location saved.");
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "send-inv-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const contact = document.getElementById("inv-contact").value.trim();
      const message = document.getElementById("inv-msg").value.trim();
      if (!contact) return showToast("Enter a customer email address or phone number.");
      const isEmail = contact.includes("@");
      void (async () => {
        await apiRequest(`/api/workspaces/${encodeURIComponent(localStorage.getItem("verity.activeWorkspaceId"))}/collection/invitations`, {
          method: "POST",
          body: JSON.stringify({
            customerName: document.getElementById("inv-name")?.value.trim() || "",
            email: isEmail ? contact : "",
            phone: isEmail ? "" : contact,
            scheduledAt: "",
          }),
        });
        showToast("Invitation saved as a draft. Email/SMS delivery credentials are not configured.");
      })().catch((error) => showToast(error.message));
    } else if (["publish-btn", "save-draft-btn", "publish-reply-btn"].includes(id)) {
      event.preventDefault(); event.stopImmediatePropagation();
      const text = document.getElementById("composer-text")?.value.trim() || document.getElementById("reply-textarea")?.value.trim();
      if (!text) return showToast("Write a reply before saving.");
      if (!currentReviewId) return showToast("Select a real review before saving a response.");
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      const status = id === "publish-btn" || id === "publish-reply-btn" ? "published" : "draft";
      const endpoint = `/api/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(currentReviewId)}/responses`;
      void (async () => {
        try {
          const updateExisting = Boolean(currentResponseId && (status === "published" || currentResponseStatus === "draft"));
          const result = await apiRequest(updateExisting ? `${endpoint}/${encodeURIComponent(currentResponseId)}` : endpoint, {
            method: updateExisting ? "PATCH" : "POST",
            body: JSON.stringify({ body: text, status }),
          });
          currentResponseId = result.response?.id || currentResponseId;
          currentResponseStatus = status;
          await loadReviewDetail();
          showToast(status === "published"
            ? "Response published to the public profile API. External consumer-site sync requires that site to consume the API."
            : "Response draft saved.");
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "archive-response-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!currentReviewId || !currentResponseId) return showToast("There is no saved response to archive.");
      if (!window.confirm("Archive this response? It will no longer be published.")) return;
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      void (async () => {
        try {
          await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/reviews/${encodeURIComponent(currentReviewId)}/responses/${encodeURIComponent(currentResponseId)}`, {
            method: "DELETE",
          });
          currentResponseId = null;
          currentResponseStatus = null;
          await loadReviewDetail();
          showToast("Response archived.");
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "moderation-btn" || id === "report-review-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!currentReviewId) return showToast("Select a real review before submitting a report.");
      openReviewDisputeDialog(`/api/workspaces/${encodeURIComponent(localStorage.getItem("verity.activeWorkspaceId"))}/reviews/${encodeURIComponent(currentReviewId)}`);
    } else if (id === "publish-reply-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
    } else if (id === "save-response-template-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      openResponseTemplateDialog(workspaceId);
    } else if (id === "create-review-issue-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      if (!currentReviewId) return showToast("Select a real review before creating an issue.");
      void openCreateReviewIssueDialog(workspaceId, currentReviewId).catch((error) => showToast(error.message));
    } else if (id === "confirm-add-comp") {
      event.preventDefault(); event.stopImmediatePropagation();
      const field = document.querySelector("#add-competitor-panel input");
      if (!field?.value.trim()) return showToast("Enter a competitor name or domain.");
      void saveWithToast("competitors", { name: field.value.trim() }, "Competitor added.")
        .then(() => {
          field.value = "";
          document.getElementById("add-competitor-panel")?.classList.add("hidden");
        })
        .catch((error) => showToast(error.message));
    } else if (id === "mark-all-read-btn" || id === "mark-read-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void (async () => {
        try {
          const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
          const { read } = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/notifications/read-all`, {
            method: "PATCH",
          });
          await loadWorkspaceNotifications(workspaceId);
          showToast(`${read} notification${read === 1 ? "" : "s"} marked as read.`);
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "mark-resolved-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!currentIssueId) return showToast("Select a customer issue before resolving it.");
      if (!window.confirm("Mark this issue resolved by the business? This does not mark it as customer-confirmed.")) return;
      void saveIssueStatus("resolved");
    } else if (id === "save-issue-status-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const status = document.getElementById("issue-status-select")?.value;
      if (status === "resolved" && !window.confirm("Mark this issue resolved by the business? This does not mark it as customer-confirmed.")) return;
      void saveIssueStatus(status);
    } else if (id === "save-issue-assignment-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!currentIssueId) return showToast("Select a customer issue before assigning it.");
      void (async () => {
        const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
        try {
          await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/issues/${encodeURIComponent(currentIssueId)}`, {
            method: "PATCH",
            body: JSON.stringify({ assignedUserId: document.getElementById("issue-assignment-select")?.value || "" }),
          });
          await loadIssueDetail(workspaceId);
          showToast("Issue assignment saved.");
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "confirm-verify-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void saveWithToast("verification", { type: "business-ownership", status: "Submitted for manual review" }, "Verification request saved for review.");
    } else if (["save-widget-btn", "publish-widget-btn", "duplicate-widget-btn", "disable-widget-btn", "archive-widget-btn", "copy-embed-btn", "register-widget-domain-btn"].includes(id)) {
      event.preventDefault(); event.stopImmediatePropagation();
      const actions = {
        "save-widget-btn": "save",
        "publish-widget-btn": "publish",
        "duplicate-widget-btn": "duplicate",
        "disable-widget-btn": "disable",
        "archive-widget-btn": "archive",
        "copy-embed-btn": "copy",
        "register-widget-domain-btn": "register",
      };
      void handleWidgetAction(actions[id], button);
    } else if (button.dataset.widgetAction) {
      event.preventDefault(); event.stopImmediatePropagation();
      void handleWidgetAction(button.dataset.widgetAction, button);
    } else if (id === "billing-save-profile-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      void apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/billing/billing-profile`, {
        method: "POST",
        body: JSON.stringify({
          billingName: document.getElementById("billing-name").value.trim(),
          billingEmail: document.getElementById("billing-email").value.trim(),
          billingPhone: document.getElementById("billing-phone").value.trim(),
          gstin: document.getElementById("billing-gstin").value.trim(),
          taxExempt: document.getElementById("billing-tax-exempt").checked,
          address: {
            formatted: document.getElementById("billing-address").value.trim(),
          },
        }),
      }).then(() => {
        showToast("Billing information saved.");
      }).catch((error) => showToast(error.message));
    } else if (id === "billing-cancel-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      if (!window.confirm("Schedule cancellation at the end of the current billing period? Existing data will remain available during the period.")) return;
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      void apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/billing/subscription`, {
        method: "PATCH",
        body: JSON.stringify({ action: "cancel" }),
      }).then((result) => {
        showToast(result.message);
        return loadSubscriptionBilling(workspaceId);
      }).catch((error) => showToast(error.message));
    } else if (id === "billing-reactivate-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      void apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/billing/subscription`, {
        method: "PATCH",
        body: JSON.stringify({ action: "reactivate" }),
      }).then((result) => {
        showToast(result.message);
        return loadSubscriptionBilling(workspaceId);
      }).catch((error) => showToast(error.message));
    } else if (id === "billing-change-plan-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const workspaceId = localStorage.getItem("verity.activeWorkspaceId");
      const planCode = document.getElementById("billing-plan-select").value;
      const billingCycle = document.getElementById("billing-cycle").value;
      if (!planCode) return showToast("Select a subscription plan.");
      void apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/billing/subscription`, {
        method: "POST",
        body: JSON.stringify({ planCode, billingCycle, scheduleAtPeriodEnd: true }),
      }).then(async (result) => {
        if (result.scheduled) {
          showToast(result.message);
          await loadSubscriptionBilling(workspaceId);
        } else if (result.provider) {
          showToast(result.message);
          if (planCode !== "free") {
            const checkout = await apiRequest(`/api/workspaces/${encodeURIComponent(workspaceId)}/billing/checkout`, {
              method: "POST",
              body: JSON.stringify({ planCode, billingCycle }),
            });
            showDialog("Razorpay checkout prepared", document.createTextNode(
              `${checkout.message} Subscription reference: ${checkout.subscriptionId}. No paid status has been activated.`,
            ));
          }
        } else {
          showToast(result.message);
        }
      }).catch((error) => showToast(error.message));
    } else if (button.textContent.toLowerCase().includes("update card")) {
      event.preventDefault(); event.stopImmediatePropagation();
      showDialog("Razorpay payment method", document.createTextNode("Card and mandate updates are handled only through a configured Razorpay checkout. No card details are stored by VERITY and no payment has been attempted."));
    } else if (button.textContent.toLowerCase().includes("sso") || button.textContent.toLowerCase().includes("passkey")) {
      event.preventDefault(); event.stopImmediatePropagation();
      showDialog("Sign-in method unavailable", document.createTextNode("This workspace currently supports email and password sign-in. An SSO or passkey provider has not been configured."));
    }
  }, true);

  function makeClaimElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function setClaimStatus(target, text, error = false) {
    target.replaceChildren();
    target.className = error
      ? "rounded border border-negative/30 bg-negative-light px-4 py-3 text-sm text-negative-text"
      : "rounded border border-border bg-surface-subtle px-4 py-3 text-sm text-secondary-text";
    target.setAttribute("role", error ? "alert" : "status");
    target.textContent = text;
    target.hidden = false;
  }

  async function uploadBusinessEvidence(workspaceId, kind, recordId, file) {
    const reservation = await apiRequest(
      `/api/business/evidence/upload-url?workspaceId=${encodeURIComponent(workspaceId)}`,
      {
        method: "POST",
        body: JSON.stringify({
          kind,
          recordId,
          fileName: file.name,
          mediaType: file.type,
          byteSize: file.size,
        }),
      },
    );
    const upload = await fetch(reservation.uploadUrl, {
      method: "PUT",
      credentials: "omit",
      headers: reservation.requiredHeaders,
      body: file,
    });
    if (!upload.ok) throw new Error("The secure document upload did not complete.");
    await apiRequest(`/api/business/evidence/${encodeURIComponent(reservation.evidenceId)}/complete`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  }

  async function initializeBusinessClaimWorkflows() {
    const searchInput = document.getElementById("company-search-input");
    const searchButton = document.getElementById("company-search-btn");
    const resultContainer = document.getElementById("company-results");
    const searchCount = document.getElementById("search-count");
    if (searchInput && searchButton && resultContainer && searchCount) {
      resultContainer.replaceChildren();
      resultContainer.hidden = false;
      const search = async () => {
        const term = searchInput.value.trim();
        if (term.length < 2) {
          resultContainer.replaceChildren();
          searchCount.textContent = "Enter at least two characters to search the live directory.";
          return;
        }
        searchButton.setAttribute("aria-busy", "true");
        searchCount.textContent = "Searching live business listings…";
        resultContainer.replaceChildren();
        try {
          const result = await apiRequest(`/api/public/business-listings?q=${encodeURIComponent(term)}`);
          const businesses = Array.isArray(result.businesses) ? result.businesses : [];
          searchCount.textContent = `${businesses.length} live listing${businesses.length === 1 ? "" : "s"} found.`;
          if (!businesses.length) {
            const emptyState = makeClaimElement("div", "grid gap-3 rounded border border-border bg-surface px-4 py-6 text-center");
            emptyState.append(makeClaimElement("p", "text-sm text-secondary-text", "No published businesses match this search."));
            const createLink = makeClaimElement("a", "mx-auto rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary", "Create a new business profile");
            createLink.href = `/screens/business_signup.html?setup=1&company=${encodeURIComponent(term)}`;
            emptyState.append(createLink);
            resultContainer.append(emptyState);
            return;
          }
          businesses.forEach((business) => {
            const card = makeClaimElement("article", "rounded-lg border border-border bg-surface p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between");
            const details = makeClaimElement("div", "min-w-0");
            details.append(
              makeClaimElement("h2", "font-headline text-headline-sm text-on-surface", business.name),
              makeClaimElement(
                "p",
                "mt-1 text-sm text-secondary-text",
                [business.domain, business.category, business.city || business.location].filter(Boolean).join(" · ") || "No public details listed",
              ),
              makeClaimElement(
                "p",
                "mt-1 text-xs text-secondary-text",
                `${Number(business.rating || 0).toFixed(1)} rating · ${Number(business.review_count || 0).toLocaleString()} customer reviews`,
              ),
            );
            card.append(details);
            if (business.claimed) {
              card.append(makeClaimElement("span", "rounded-full bg-positive-light px-3 py-1 text-xs font-semibold text-on-positive-light", "Already claimed"));
            } else {
              const claimLink = makeClaimElement("a", "inline-flex shrink-0 items-center justify-center rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary", "Claim profile");
              claimLink.href = `/screens/business_ownership_verification.html?companyId=${encodeURIComponent(business.id)}&slug=${encodeURIComponent(business.slug)}`;
              card.append(claimLink);
            }
            resultContainer.append(card);
          });
        } catch (error) {
          searchCount.textContent = "Business directory is unavailable.";
          resultContainer.append(makeClaimElement("p", "rounded border border-negative/30 bg-negative-light px-4 py-3 text-sm text-negative-text", error.message));
        } finally {
          searchButton.removeAttribute("aria-busy");
        }
      };
      searchButton.addEventListener("click", () => void search());
      searchInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          void search();
        }
      });
    }

    const ownershipMain = document.getElementById("ownership-main");
    if (!ownershipMain) return;
    ownershipMain.hidden = false;
    ownershipMain.replaceChildren();
    const session = window.veritySession;
    const params = new URLSearchParams(location.search);
    const companyId = params.get("companyId") || "";
    const status = makeClaimElement("div", "", "");
    status.hidden = true;
    if (!/^\d+$/.test(companyId)) {
      ownershipMain.replaceChildren();
      const wrapper = makeClaimElement("div", "mx-auto flex max-w-[780px] flex-col gap-5");
      wrapper.append(
        makeClaimElement("p", "text-xs font-semibold uppercase text-primary", "Business account access"),
        makeClaimElement("h1", "font-headline text-headline-lg text-on-surface", "Ownership and account requests"),
        makeClaimElement("p", "text-sm text-secondary-text", "Claims, identity verification and account reinstatement are separate review processes."),
      );
      if (session?.authenticated) {
        try {
          const result = await apiRequest("/api/business/account-appeals");
          const appeals = Array.isArray(result.appeals) ? result.appeals : [];
          for (const appeal of appeals) {
            const card = makeClaimElement("section", "grid gap-3 rounded-lg border border-border bg-surface p-5");
            card.append(
              makeClaimElement("h2", "font-semibold text-on-surface", String(appeal.workspace_name || "Business account")),
              makeClaimElement("p", "text-sm text-secondary-text", `Account status: ${String(appeal.account_status)}${appeal.appeal_status ? ` · Latest appeal: ${String(appeal.appeal_status)}` : ""}`),
            );
            if (appeal.decision_reason) card.append(makeClaimElement("p", "text-sm text-secondary-text", `Decision: ${String(appeal.decision_reason)}`));
            const appealStatus = String(appeal.appeal_status || "");
            const appealOpen = ["submitted", "under_review", "awaiting_information", "escalated"].includes(appealStatus);
            if (appealOpen && appealStatus !== "awaiting_information") {
              card.append(makeClaimElement("p", "text-sm text-secondary-text", `Your appeal is ${appealStatus.replaceAll("_", " ")}.`));
            } else if (["suspended", "archived"].includes(String(appeal.account_status))) {
              const canResubmit = appealStatus === "awaiting_information";
              const form = makeClaimElement("form", "grid gap-3");
              const label = makeClaimElement(
                "label",
                "grid gap-1 text-sm font-medium text-secondary-text",
                canResubmit ? "Provide the requested information" : "Why should the account be reinstated?",
              );
              const reason = makeClaimElement("textarea", "min-h-24 rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
              reason.required = true;
              reason.minLength = 10;
              reason.maxLength = 2000;
              label.append(reason);
              if (canResubmit) card.append(makeClaimElement("p", "text-sm text-secondary-text", "Additional information was requested for this appeal."));
              const submit = makeClaimElement(
                "button",
                "w-fit rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary",
                canResubmit ? "Resubmit appeal information" : "Submit reinstatement appeal",
              );
              submit.type = "submit";
              form.append(label, submit);
              form.addEventListener("submit", async (event) => {
                event.preventDefault();
                submit.disabled = true;
                try {
                  await apiRequest(canResubmit
                    ? `/api/business/account-appeals/${encodeURIComponent(appeal.appeal_id)}`
                    : "/api/business/account-appeals", {
                    method: canResubmit ? "PATCH" : "POST",
                    body: JSON.stringify({ workspaceId: appeal.workspace_id, reason: reason.value.trim() }),
                  });
                  setClaimStatus(status, canResubmit
                    ? "Additional appeal information submitted for review."
                    : "Reinstatement appeal submitted. Your public listing and customer reviews remain separate from account access.");
                  form.reset();
                } catch (error) {
                  setClaimStatus(status, error.message || "The appeal could not be submitted.", true);
                } finally {
                  submit.disabled = false;
                }
              });
              card.append(form);
            } else if (appealStatus === "approved") {
              card.append(makeClaimElement("p", "text-sm text-secondary-text", "Your account appeal was approved. Account access is active."));
            } else if (appealStatus === "rejected") {
              card.append(makeClaimElement("p", "text-sm text-secondary-text", "Your account appeal was rejected."));
            }
            wrapper.append(card);
          }
          if (!appeals.length) {
            wrapper.append(makeClaimElement("p", "rounded border border-border bg-surface px-4 py-3 text-sm text-secondary-text", "No suspended or archived business accounts are available for an appeal."));
          }
        } catch (error) {
          wrapper.append(makeClaimElement("p", "rounded border border-negative/30 bg-negative-light px-4 py-3 text-sm text-negative-text", error.message || "Account appeal data could not be loaded."));
        }
      } else {
        wrapper.append(makeClaimElement("p", "rounded border border-border bg-surface px-4 py-3 text-sm text-secondary-text", "Sign in to review account appeals or submit a business ownership claim."));
      }
      wrapper.append(status);
      const link = makeClaimElement("a", "w-fit rounded border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-on-surface", "Search business directory");
      link.href = "/screens/find_claim_business.html";
      wrapper.append(link);
      ownershipMain.append(wrapper);
      return;
    }
    if (!session?.authenticated || !session.activeWorkspaceId) {
      setClaimStatus(
        ownershipMain.appendChild(makeClaimElement("div", "", "")),
        "Sign in and select an active business workspace before submitting a claim.",
        true,
      );
      return;
    }
    let business;
    try {
      const result = await apiRequest(`/api/public/business-listings?q=${encodeURIComponent(companyId)}`);
      business = result.businesses?.find((item) => String(item.id) === companyId);
    } catch (error) {
      setClaimStatus(
        ownershipMain.appendChild(makeClaimElement("div", "", "")),
        error.message || "Business details could not be loaded.",
        true,
      );
      return;
    }
    if (!business || business.claimed) {
      setClaimStatus(
        ownershipMain.appendChild(makeClaimElement("div", "", "")),
        business ? "This business listing has already been claimed." : "This published business listing was not found.",
        true,
      );
      return;
    }
    let existingClaim;
    try {
      const currentClaim = await apiRequest(`/api/business/claims?companyId=${encodeURIComponent(companyId)}`);
      existingClaim = currentClaim.claim;
    } catch (error) {
      setClaimStatus(
        ownershipMain.appendChild(makeClaimElement("div", "", "")),
        error.message || "The ownership claim status could not be loaded.",
        true,
      );
      return;
    }

    const content = makeClaimElement("div", "mx-auto flex max-w-[780px] flex-col gap-5");
    content.append(
      makeClaimElement("p", "text-xs font-semibold uppercase text-primary", "Business ownership claim"),
      makeClaimElement("h1", "font-headline text-headline-lg text-on-surface", `Claim ${business.name}`),
      makeClaimElement("p", "text-sm text-secondary-text", `${business.domain || "Website not listed"} · ${business.category || "Category not listed"} · ${business.city || business.location || "Location not listed"}`),
      makeClaimElement("p", "rounded border border-border bg-surface px-4 py-3 text-sm text-secondary-text", "Submitting a claim does not verify business identity or automatically grant account access. A staff member must review the request."),
    );
    const claimForm = makeClaimElement("form", "grid gap-3 rounded-lg border border-border bg-surface p-5");
    const canResubmit = existingClaim?.status === "information_requested";
    const claimAlreadyActive = existingClaim && !["information_requested", "rejected", "withdrawn"].includes(existingClaim.status);
    claimForm.append(makeClaimElement("h2", "font-semibold text-on-surface", canResubmit ? "Provide requested claim information" : "Ownership claim"));
    if (canResubmit) {
      claimForm.append(makeClaimElement("p", "text-sm text-secondary-text", `Additional information requested: ${existingClaim.information_requested || existingClaim.decision_reason || "See your claim status."}`));
    }
    const relationshipLabel = makeClaimElement("label", "grid gap-1 text-sm font-medium text-secondary-text", "Your relationship to this business");
    const relationshipInput = makeClaimElement("textarea", "min-h-24 rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
    relationshipInput.required = true;
    relationshipInput.maxLength = 300;
    relationshipLabel.append(relationshipInput);
    const claimEvidenceLabel = makeClaimElement("label", "grid gap-1 text-sm font-medium text-secondary-text", "Supporting ownership evidence (optional)");
    const claimEvidenceInput = makeClaimElement("input", "rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
    claimEvidenceInput.type = "file";
    claimEvidenceInput.accept = "application/pdf,image/jpeg,image/png";
    claimEvidenceLabel.append(claimEvidenceInput);
    claimForm.append(
      makeClaimElement("p", "text-xs text-secondary-text", "Private PDF, JPEG, or PNG · 10 MB maximum · scanned before secure storage. Do not upload unrelated personal documents."),
    );
    const claimButton = makeClaimElement("button", "w-fit rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary", canResubmit ? "Resubmit claim" : "Submit ownership claim");
    claimButton.type = "submit";
    claimForm.append(relationshipLabel, claimEvidenceLabel, claimButton);
    if (claimAlreadyActive) {
      claimForm.replaceChildren(
        makeClaimElement("h2", "font-semibold text-on-surface", "Ownership claim in progress"),
        makeClaimElement("p", "text-sm text-secondary-text", `Current claim status: ${String(existingClaim.status).replaceAll("_", " ")}. No additional claim can be submitted while this request is open.`),
      );
    }
    claimForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (claimAlreadyActive) return;
      claimButton.disabled = true;
      try {
        const response = await apiRequest(
          canResubmit ? `/api/business/claims/${encodeURIComponent(existingClaim.id)}` : "/api/business/claims",
          {
          method: canResubmit ? "PATCH" : "POST",
          body: JSON.stringify({
            companyId: business.id,
            workspaceId: session.activeWorkspaceId,
            businessRelationship: relationshipInput.value.trim(),
          }),
        });
        let message = `Claim request ${response.claim.id} submitted for review. Your business is not yet claimed or verified.`;
        let uploadFailed = false;
        const file = claimEvidenceInput.files?.[0];
        if (file) {
          try {
            await uploadBusinessEvidence(session.activeWorkspaceId, "business_claim", response.claim.id, file);
            message += " Supporting evidence was securely stored and scanned.";
          } catch (uploadError) {
            uploadFailed = true;
            message += ` The claim was submitted, but its evidence was not stored: ${uploadError instanceof Error ? uploadError.message : "upload failed"}`;
          }
        }
        setClaimStatus(status, message, uploadFailed);
        claimForm.reset();
      } catch (error) {
        setClaimStatus(status, error.message || "The ownership claim could not be submitted.", true);
      } finally {
        claimButton.disabled = false;
      }
    });

    const verificationForm = makeClaimElement("form", "grid gap-3 rounded-lg border border-border bg-surface p-5");
    verificationForm.append(
      makeClaimElement("h2", "font-semibold text-on-surface", "Business identity verification"),
      makeClaimElement("p", "text-sm text-secondary-text", "Identity verification is separate from ownership claims, purchase verification and reputation. Requests remain pending until evidence is independently reviewed."),
    );
    const methodLabel = makeClaimElement("label", "grid gap-1 text-sm font-medium text-secondary-text", "Request type");
    const methodSelect = makeClaimElement("select", "rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
    [["email", "Business email review"], ["domain", "Website domain review"],
      ["document", "Business registration document"], ["gstin", "GSTIN with supporting document"]]
      .forEach(([value, label]) => {
      const option = makeClaimElement("option", "", label);
      option.value = value;
      methodSelect.append(option);
    });
    methodLabel.append(methodSelect);
    const referenceLabel = makeClaimElement("label", "grid gap-1 text-sm font-medium text-secondary-text", "Email, website domain, GSTIN, or registration reference");
    const referenceInput = makeClaimElement("input", "rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
    referenceInput.required = true;
    referenceInput.maxLength = 254;
    referenceLabel.append(referenceInput);
    const verificationEvidenceLabel = makeClaimElement("label", "grid gap-1 text-sm font-medium text-secondary-text", "Supporting business evidence (optional)");
    const verificationEvidenceInput = makeClaimElement("input", "rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
    verificationEvidenceInput.type = "file";
    verificationEvidenceInput.accept = "application/pdf,image/jpeg,image/png";
    verificationEvidenceLabel.append(verificationEvidenceInput);
    const verificationButton = makeClaimElement("button", "w-fit rounded border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-on-surface", "Submit verification request");
    verificationButton.type = "submit";
    verificationForm.append(
      makeClaimElement("p", "text-xs text-secondary-text", "Private PDF, JPEG, or PNG · 10 MB maximum · scanned before secure storage."),
      methodLabel,
      referenceLabel,
      verificationEvidenceLabel,
      verificationButton,
    );
    verificationForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (["document", "gstin"].includes(methodSelect.value) && !verificationEvidenceInput.files?.length) {
        setClaimStatus(status, "Attach the requested business document before submitting this verification request.", true);
        return;
      }
      verificationButton.disabled = true;
      try {
        const response = await apiRequest(`/api/workspaces/${encodeURIComponent(session.activeWorkspaceId)}/business-verifications`, {
          method: "POST",
          body: JSON.stringify({ method: methodSelect.value, reference: referenceInput.value.trim() }),
        });
        let message = "Verification request submitted. No verification code was sent and no verification result has been recorded.";
        let uploadFailed = false;
        const file = verificationEvidenceInput.files?.[0];
        if (file) {
          try {
            await uploadBusinessEvidence(
              session.activeWorkspaceId,
              "business_verification",
              response.verification.id,
              file,
            );
            message += " Supporting evidence was securely stored and scanned; identity status remains pending review.";
          } catch (uploadError) {
            uploadFailed = true;
            message += ` The verification request was submitted, but its evidence was not stored: ${uploadError instanceof Error ? uploadError.message : "upload failed"}`;
          }
        }
        setClaimStatus(status, message, uploadFailed);
        verificationForm.reset();
      } catch (error) {
        setClaimStatus(status, error.message || "The verification request could not be submitted.", true);
      } finally {
        verificationButton.disabled = false;
      }
    });
    content.append(status, claimForm, verificationForm);
    try {
      const currentVerifications = await apiRequest(
        `/api/workspaces/${encodeURIComponent(session.activeWorkspaceId)}/business-verifications`,
      );
      (Array.isArray(currentVerifications.verifications) ? currentVerifications.verifications : []).forEach((verification) => {
        const card = makeClaimElement("section", "grid gap-3 rounded-lg border border-border bg-surface p-4");
        card.append(makeClaimElement(
          "h3",
          "font-semibold text-on-surface",
          `${verification.method} verification · ${String(verification.status).replaceAll("_", " ")}`,
        ));
        if (verification.information_requested) {
          card.append(makeClaimElement(
            "p",
            "text-sm text-secondary-text",
            `Additional information requested: ${verification.information_requested}`,
          ));
          const form = makeClaimElement("form", "grid gap-3");
          const label = makeClaimElement("label", "grid gap-1 text-sm font-medium text-secondary-text", "Updated business email or domain");
          const reference = makeClaimElement("input", "rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
          reference.required = true;
          reference.maxLength = 254;
          label.append(reference);
          const submit = makeClaimElement("button", "w-fit rounded border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-on-surface", "Resubmit details");
          submit.type = "submit";
          form.append(label, submit);
          form.addEventListener("submit", async (event) => {
            event.preventDefault();
            submit.disabled = true;
            try {
              await apiRequest(
                `/api/workspaces/${encodeURIComponent(session.activeWorkspaceId)}/business-verifications/${encodeURIComponent(verification.id)}`,
                { method: "PATCH", body: JSON.stringify({ reference: reference.value.trim() }) },
              );
              setClaimStatus(status, "Updated verification details submitted. No verification result has been recorded.");
              form.reset();
            } catch (error) {
              setClaimStatus(status, error.message || "Verification details could not be updated.", true);
            } finally {
              submit.disabled = false;
            }
          });
          card.append(form);
        }
        const appealStatus = String(verification.appeal_status || "");
        const appealOpen = ["submitted", "under_review", "awaiting_information", "escalated"].includes(appealStatus);
        const appealNotice = makeClaimElement(
          "p",
          "text-sm text-secondary-text",
          appealStatus
            ? `Latest appeal: ${appealStatus.replaceAll("_", " ")}.`
            : "",
        );
        if (verification.appeal_decision_reason) {
          appealNotice.textContent += ` Decision: ${verification.appeal_decision_reason}`;
        }
        if (appealStatus) card.append(appealNotice);
        if (verification.status === "rejected" && (!appealOpen || appealStatus === "awaiting_information")) {
          const canResubmitAppeal = appealStatus === "awaiting_information";
          const appealForm = makeClaimElement("form", "grid gap-3");
          const appealLabel = makeClaimElement(
            "label",
            "grid gap-1 text-sm font-medium text-secondary-text",
            canResubmitAppeal ? "Provide the requested appeal information" : "Why should this verification decision be reconsidered?",
          );
          const appealReason = makeClaimElement("textarea", "min-h-24 rounded border border-border-strong bg-surface px-3 py-2 text-sm text-on-surface");
          appealReason.required = true;
          appealReason.minLength = 10;
          appealReason.maxLength = 2000;
          appealLabel.append(appealReason);
          const appealSubmit = makeClaimElement(
            "button",
            "w-fit rounded border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-on-surface",
            canResubmitAppeal ? "Resubmit appeal information" : "Submit verification appeal",
          );
          appealSubmit.type = "submit";
          appealForm.append(appealLabel, appealSubmit);
          appealForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            appealSubmit.disabled = true;
            try {
              await apiRequest(
                `/api/workspaces/${encodeURIComponent(session.activeWorkspaceId)}/business-verifications/${encodeURIComponent(verification.id)}/appeal`,
                {
                  method: canResubmitAppeal ? "PATCH" : "POST",
                  body: JSON.stringify({ reason: appealReason.value.trim() }),
                },
              );
              appealNotice.textContent = "Verification appeal submitted. No verification result or badge has been granted.";
              if (!appealNotice.isConnected) card.append(appealNotice);
              appealForm.remove();
              setClaimStatus(status, "Verification appeal submitted for independent review. The business remains unverified.");
            } catch (error) {
              setClaimStatus(status, error.message || "The verification appeal could not be submitted.", true);
            } finally {
              appealSubmit.disabled = false;
            }
          });
          card.append(appealForm);
        }
        content.append(card);
      });
    } catch (error) {
      verificationForm.append(makeClaimElement(
        "p",
        "text-sm text-secondary-text",
        error.message || "Existing verification requests could not be loaded.",
      ));
    }
    ownershipMain.append(content);
  }

  function replaceWorkspaceSampleLabels(workspaceName) {
    document.querySelectorAll("[data-demo-data]").forEach((element) => element.remove());
    document.querySelectorAll("[data-workspace-name]").forEach((element) => {
      element.textContent = workspaceName;
    });
  }

  function initializeSharedControls() {
    const sidebar = document.getElementById("app-sidebar");
    const backdrop = document.getElementById("mobile-backdrop");
    const openNav = () => {
      sidebar?.classList.remove("-translate-x-full");
      backdrop?.classList.remove("hidden");
    };
    const closeNav = () => {
      sidebar?.classList.add("-translate-x-full");
      backdrop?.classList.add("hidden");
    };
    document.getElementById("mobile-menu-btn")?.addEventListener("click", openNav);
    document.getElementById("mobile-close-btn")?.addEventListener("click", closeNav);
    backdrop?.addEventListener("click", closeNav);
    const workspaceButton = document.getElementById("workspace-btn");
    const workspaceMenu = document.getElementById("workspace-menu");
    if (workspaceButton && workspaceMenu && page !== "business_overview_dashboard") {
      workspaceButton.addEventListener("click", () => {
        const isExpanded = workspaceButton.getAttribute("aria-expanded") === "true";
        workspaceButton.setAttribute("aria-expanded", String(!isExpanded));
        workspaceMenu.classList.toggle("hidden", isExpanded);
      });
      document.addEventListener("click", (event) => {
        if (event.target instanceof Node &&
            !workspaceButton.contains(event.target) &&
            !workspaceMenu.contains(event.target)) {
          workspaceButton.setAttribute("aria-expanded", "false");
          workspaceMenu.classList.add("hidden");
        }
      });
    }
    const collapse = document.getElementById("sidebar-collapse-btn");
    collapse?.addEventListener("click", () => {
      if (!sidebar) return;
      const collapsed = sidebar.classList.toggle("w-[68px]");
      sidebar.classList.toggle("w-[252px]", !collapsed);
      document.querySelectorAll("[data-sidebar-label]").forEach((label) => label.classList.toggle("hidden", collapsed));
    });

    const locationButton = document.getElementById("add-loc-btn");
    const locationModal = document.getElementById("add-loc-modal");
    if (locationButton && locationModal) {
      locationButton.addEventListener("click", () => locationModal.classList.remove("hidden"));
      document.getElementById("close-loc-modal")?.addEventListener("click", () => locationModal.classList.add("hidden"));
      document.getElementById("cancel-loc-modal")?.addEventListener("click", () => locationModal.classList.add("hidden"));
    }
  }

  function initializeBusinessProfileTabs() {
    if (page !== "edit_business_information") return;
    const tabs = Array.from(document.querySelectorAll(
      'nav[aria-label="Business Profile sections"] a[href^="#"]',
    ));
    const updateCurrentTab = () => {
      const currentHash = location.hash || "#business-info";
      for (const tab of tabs) {
        const selected = tab.getAttribute("href") === currentHash;
        if (selected) tab.setAttribute("aria-current", "page");
        else tab.removeAttribute("aria-current");
        tab.classList.toggle("border-primary", selected);
        tab.classList.toggle("text-primary", selected);
        tab.classList.toggle("border-transparent", !selected);
        tab.classList.toggle("text-secondary-text", !selected);
      }
    };
    window.addEventListener("hashchange", updateCurrentTab);
    updateCurrentTab();
  }

  function ensurePageSignOutControl() {
    if (publicPages.has(page) || document.getElementById("profile-btn")) return;
    const header = document.querySelector("header");
    if (!header || document.getElementById("verity-sign-out-button")) return;
    let actions = header.lastElementChild;
    if (!(actions instanceof HTMLElement)) {
      actions = document.createElement("div");
      header.append(actions);
    }
    actions.classList.add("flex", "items-center", "gap-2");
    const button = document.createElement("button");
    button.id = "verity-sign-out-button";
    button.type = "button";
    button.className = "rounded border border-border px-3 py-1.5 text-sm text-secondary-text hover:bg-surface-hover hover:text-on-surface";
    button.textContent = "Sign out";
    button.dataset.signOut = "";
    wireSignOutControl(button);
    actions.append(button);
  }

  async function initializeSession() {
    ensurePageSignOutControl();
    try {
      if (authPages.has(page)) {
        const authResult = await window.verityAuth.getSession();
        if (authResult.error) throw new Error(authResult.error.message || "Neon Auth session could not be restored.");
      }
      const result = await apiRequest("/api/session");
      const authenticated = result.authenticated === true;
      if (!authenticated && !publicPages.has(page)) {
        location.replace(`/screens/business_login.html?redirectTo=${encodeURIComponent(location.pathname + location.search)}`);
        return false;
      }
      if (authenticated && authPages.has(page)) {
        if (["business_login", "business_signup"].includes(page) && readPendingBusinessSignup()) {
          await completeBusinessSignup();
          return false;
        }
        if (page === "business_signup") {
          prepareAuthenticatedBusinessSetup(result);
          return false;
        }
        if (page === "business_login" && !hasActiveBusinessProfile(result)) {
          location.replace("/screens/business_signup.html?setup=1");
          return false;
        }
        location.replace(businessRedirectTarget());
        return false;
      }
      if (authenticated) window.veritySession = result;
      if (authenticated && !publicPages.has(page) && !hasActiveBusinessProfile(result)) {
        location.replace("/screens/business_signup.html?setup=1");
        return false;
      }
      if (authenticated) hydrateCurrentUser(result.user);
      if (authenticated) {
        if (result.activeWorkspaceId) {
          localStorage.setItem("verity.activeWorkspaceId", String(result.activeWorkspaceId));
        } else {
          localStorage.removeItem("verity.activeWorkspaceId");
        }
        document.querySelectorAll("[data-workspace]").forEach((element) => element.remove());
        document.querySelector("[data-workspace-loading]")?.remove();
        if (Array.isArray(result.workspaces) && result.workspaces.length) {
          const workspaceMenu = document.getElementById("workspace-menu");
          result.workspaces.forEach((workspace) => {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.workspace = `${workspace.name}|${workspace.role}`;
            button.textContent = workspace.name;
            button.addEventListener("click", async () => {
              try {
                await apiRequest("/api/workspaces/active", {
                  method: "PUT",
                  body: JSON.stringify({ workspaceId: workspace.id }),
                });
                localStorage.setItem("verity.activeWorkspaceId", String(workspace.id));
                location.reload();
              } catch (error) {
                showToast(error.message);
              }
            });
            workspaceMenu?.append(button);
          });
        }
        const activeWorkspace = result.workspaces?.find((workspace) =>
          String(workspace.id) === String(result.activeWorkspaceId));
        if (activeWorkspace) {
          replaceWorkspaceSampleLabels(activeWorkspace.name);
          const workspaceInitials = activeWorkspace.name.trim().split(/\s+/).slice(0, 2)
            .map((part) => part[0] || "").join("").toUpperCase();
          document.querySelectorAll("[data-current-workspace-initials]").forEach((element) => {
            element.textContent = workspaceInitials;
          });
          document.querySelectorAll("[data-current-workspace-name]").forEach((element) => {
            element.textContent = activeWorkspace.name;
          });
          document.querySelectorAll("[data-current-workspace-role]").forEach((element) => {
            element.textContent = activeWorkspace.role.replaceAll("_", " ");
          });
        }
        if (activeWorkspace) {
          const workspaceLabel = document.querySelector("#workspace-btn p:first-of-type");
          if (workspaceLabel) workspaceLabel.textContent = activeWorkspace.name;
          const workspaceDetail = document.querySelector("#workspace-btn p:nth-of-type(2)");
          if (workspaceDetail) workspaceDetail.textContent = activeWorkspace.role.replaceAll("_", " ");
        }
        await loadWorkspacePageData(result);
        initializeQrCode();
        if (page === "business_overview_dashboard") {
          document.querySelector("main")?.removeAttribute("hidden");
        }
      }
      return true;
    } catch (error) {
      if (publicPages.has(page)) {
        if (authPages.has(page)) showToast(`Could not verify sign-in: ${error.message}`);
        return true;
      }
      showWorkspaceInitializationError(error);
      return false;
    }
  }

  initializeSharedControls();
  initializeBusinessProfileTabs();
  void initializeSession().then(async (initialized) => {
    if (!initialized) return;
    try {
      await initializeBusinessClaimWorkflows();
      if (!publicPages.has(page)) markWorkspacePageReady();
    } catch (error) {
      if (publicPages.has(page)) showToast(error.message || "Workspace controls could not be initialized.");
      else showWorkspaceInitializationError(error);
    }
  });
})();
