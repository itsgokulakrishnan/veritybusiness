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

  const page = location.pathname.split("/").pop().replace(/\.html$/, "");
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
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      form.replaceChildren(
        Object.assign(document.createElement("p"), {
          textContent: "Password reset is a preview only; no email was sent.",
        }),
      );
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
        const info = {
          privacy: "Privacy information is not included in the supplied Stitch screens.",
          terms: "Terms of service are not included in the supplied Stitch screens.",
          status: "Service status is not included in the supplied Stitch screens.",
        };
        showDialog(link.textContent.trim() || "Verity information", document.createTextNode(info[key]));
        return;
      }
    }

  });

  document.addEventListener("submit", (event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    showToast("Form validated in preview; no backend request was made.");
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
})();
