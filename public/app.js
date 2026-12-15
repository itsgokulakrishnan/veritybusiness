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

  const resourcesByPage = {
    business_overview_dashboard: "reviews",
    business_profile_overview: "business_profile",
    edit_business_information: "business_profile",
    business_locations_overview: "business_locations",
    all_reviews: "reviews",
    analytics_overview: "reviews",
    sentiment_analysis: "reviews",
    review_detail_response: "review_responses",
    review_collection_overview: "review_invitations",
    send_review_invitations: "review_invitations",
    qr_code_generator: "qr_codes",
    customer_feedback_issue_tracking: "feedback",
    issue_resolution_details: "issues",
    competitor_overview: "competitors",
    competitor_comparison: "competitors",
    competitor_sentiment_benchmark: "competitors",
    reputation_tools_overview: "reputation_tools",
    website_widget_customisation: "widgets",
    automation_rules: "automations",
    team_management: "team_members",
    subscription_billing: "billing_records",
    notifications_activity: "notifications",
    workspace_settings: "workspace_settings",
    business_ownership_verification: "verification",
    initial_business_setup_checklist: "onboarding",
  };
  const publicPages = new Set(["business_login", "business_signup", "reset_password", "write_a_review"]);
  const authPages = new Set(["business_login", "business_signup", "reset_password"]);

  async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers,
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
    if (!email || !password) throw new Error("Enter your work email and password.");
    submit.disabled = true;
    try {
      if (form.id === "signup-form") {
        const name = document.getElementById("signup-name").value.trim();
        const company = document.getElementById("signup-company").value.trim();
        const accepted = form.querySelector('input[type="checkbox"]')?.checked;
        if (!name || !company || !accepted) {
          throw new Error("Enter your name and business, and accept the business terms.");
        }
        await authRequest("sign-up/email", { name, email, password });
        await saveRecord("business_profile", {
          businessName: company,
          ownerName: name,
          ownerEmail: email,
          role: document.getElementById("signup-role").value,
        });
        setAuthFeedback(form, "Your account is ready. Continue to claim or create your business profile.");
        location.assign("/screens/find_claim_business.html");
        return;
      }

      await authRequest("sign-in/email", { email, password, rememberMe: true });
      setAuthFeedback(form, "Signed in. Opening your workspace…");
      location.assign(new URLSearchParams(location.search).get("redirectTo") || "/screens/business_overview_dashboard.html");
    } finally {
      submit.disabled = false;
    }
  }

  function signOut() {
    return authRequest("sign-out", {}).then(() => location.assign("/screens/business_login.html"));
  }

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

  function showManagedActions() {
    if (publicPages.has(page)) return;
    const resource = resourcesByPage[page];
    if (!resource) return;
    const title = document.querySelector("main h1, main h2")?.textContent?.trim() || "record";
    const action = document.createElement("button");
    action.type = "button";
    action.className = "mx-4 mb-4 rounded border border-border bg-surface px-3 py-2 text-sm font-medium text-primary hover:bg-surface-hover sm:mx-6 lg:mx-8";
    action.textContent = `Add saved ${resource.replaceAll("_", " ").replace(/s$/, "")}`;
    action.addEventListener("click", () => {
      openCreateRecord(resource, { name: "", status: "Active", notes: "" }, `Add ${title} record`);
    });
    const main = document.querySelector("main");
    if (main) main.prepend(action);
    void renderSavedRecords(resource);
  }

  function initializeQrCode() {
    if (page !== "qr_code_generator") return;
    const branch = document.getElementById("qr-branch");
    const headline = document.getElementById("qr-headline");
    const destination = document.getElementById("qr-url");
    const image = document.getElementById("qr-code-image");
    const status = document.getElementById("qr-code-status");
    let activeSvg = "";
    let updateTimer;

    async function generate() {
      status.textContent = "Generating a secure review link…";
      status.hidden = false;
      image.classList.add("hidden");
      try {
        const result = await apiRequest("/api/qr-codes", {
          method: "POST",
          body: JSON.stringify({
            branchName: branch.value,
            headline: headline.value.trim(),
          }),
        });
        activeSvg = result.svg;
        destination.value = result.shareUrl;
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSvg)}`;
        image.classList.remove("hidden");
        status.hidden = true;
      } catch (error) {
        activeSvg = "";
        status.textContent = error.message;
      }
    }

    function scheduleGenerate() {
      clearTimeout(updateTimer);
      updateTimer = setTimeout(() => void generate(), 350);
    }

    branch.addEventListener("change", scheduleGenerate);
    headline.addEventListener("input", scheduleGenerate);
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
      link.href = URL.createObjectURL(new Blob([activeSvg], { type: "image/svg+xml" }));
      link.download = "verity-review-qr.svg";
      link.click();
      URL.revokeObjectURL(link.href);
    });
    document.getElementById("download-png-btn").addEventListener("click", () => {
      if (!activeSvg) return showToast("Generate a QR code first.");
      window.print();
    });
    void (async () => {
      try {
        const { records } = await apiRequest("/api/records?resource=business_locations");
        const locationNames = records
          .map(({ data }) => data.name || data.locationName || data.branchName)
          .filter((name) => typeof name === "string" && name.trim());
        if (locationNames.length) {
          branch.replaceChildren(...locationNames.map((name) => {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            return option;
          }));
          document.getElementById("preview-branch-name").textContent = branch.value;
        }
      } catch (error) {
        showToast(`Could not load saved locations: ${error.message}`);
      }
      await generate();
    })();
  }

  function collectFields(ids) {
    return Object.fromEntries(ids.map((id) => {
      const field = document.getElementById(id);
      return [id, field?.type === "checkbox" ? field.checked : field?.value?.trim() || ""];
    }));
  }

  async function saveWithToast(resource, data, message) {
    await saveRecord(resource, data);
    await renderSavedRecords(resource);
    showToast(message);
  }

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
      void apiRequest("/api/public/reviews", {
        method: "POST",
        body: JSON.stringify({
          token: new URLSearchParams(location.search).get("token"),
          customerName: document.getElementById("review-customer-name").value.trim(),
          rating: Number(form.querySelector('[name="review-rating"]:checked')?.value),
          reviewText: document.getElementById("review-text").value.trim(),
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
      void saveWithToast("issues", { caseId: page, type: "internal-note", note }, "Internal note saved.");
    }
  }, true);

  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (link && (link.textContent.trim().toLowerCase().includes("sign out") || link.textContent.trim().toLowerCase() === "sign out")) {
      event.preventDefault();
      void signOut().catch((error) => showToast(error.message));
      return;
    }

    const button = event.target.closest("button");
    if (!button) return;

    const id = button.id;
    if (id === "save-info-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const form = document.getElementById("business-info-form");
      void saveWithToast("business_profile", getFormValues(form), "Business profile saved.");
    } else if (id === "save-settings-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const main = document.querySelector("main");
      void saveWithToast("workspace_settings", getFormValues(main), "Workspace settings saved.");
    } else if (id === "save-loc-modal") {
      event.preventDefault(); event.stopImmediatePropagation();
      const name = document.getElementById("new-loc-name").value.trim();
      const address = document.getElementById("new-loc-addr").value.trim();
      if (!name || !address) return showToast("Enter a branch name and street address.");
      void saveWithToast("business_locations", { name, address, status: "Active" }, "Location saved.");
      document.getElementById("add-loc-modal")?.classList.add("hidden");
    } else if (id === "send-inv-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      const contact = document.getElementById("inv-contact").value.trim();
      const message = document.getElementById("inv-msg").value.trim();
      if (!contact) return showToast("Enter a customer email address or phone number.");
      void saveWithToast("review_invitations", {
        campaign: document.getElementById("inv-campaign")?.value || "Customer invitation",
        contact,
        message,
        channel: document.querySelector(".ch-btn.bg-primary")?.textContent.trim() || "Email",
        status: "Queued locally — delivery provider not configured",
      }, "Invitation saved to the queue. Connect an email/SMS provider to deliver it.");
    } else if (["publish-btn", "save-draft-btn", "publish-reply-btn"].includes(id)) {
      event.preventDefault(); event.stopImmediatePropagation();
      const text = document.getElementById("composer-text")?.value.trim() || document.getElementById("reply-textarea")?.value.trim();
      if (!text) return showToast("Write a reply before saving.");
      const state = id === "save-draft-btn" ? "Draft" : "Awaiting platform connection";
      void saveWithToast("review_responses", { reviewId: "VR-2026-4912", response: text, status: state }, `Reply saved: ${state}.`);
    } else if (id === "moderation-btn" || id === "report-review-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void saveWithToast("review_responses", {
        reviewId: "VR-2026-4912",
        type: "moderation-request",
        status: "Saved locally — platform moderation is not connected",
      }, "Moderation request saved locally. No platform request was sent.");
    } else if (id === "publish-reply-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
    } else if (id === "confirm-add-comp") {
      event.preventDefault(); event.stopImmediatePropagation();
      const field = document.querySelector("#add-competitor-panel input");
      if (!field?.value.trim()) return showToast("Enter a competitor name or domain.");
      void saveWithToast("competitors", { name: field.value.trim(), status: "Tracked" }, "Competitor added.");
      field.value = "";
      document.getElementById("add-competitor-panel")?.classList.add("hidden");
    } else if (id === "mark-all-read-btn" || id === "mark-read-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void (async () => {
        try {
          const { records } = await apiRequest("/api/records?resource=notifications");
          if (!records.length) {
            showToast("There are no saved notifications to mark as read.");
            return;
          }
          const readAt = new Date().toISOString();
          await Promise.all(records.map((record) =>
            saveRecord("notifications", { ...record.data, status: "Read", readAt }, "PATCH", record.id),
          ));
          await renderSavedRecords("notifications");
          showToast(`${records.length} saved notification${records.length === 1 ? "" : "s"} marked as read.`);
        } catch (error) {
          showToast(error.message);
        }
      })();
    } else if (id === "mark-resolved-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void saveWithToast("issues", { caseId: "ISS-409", status: "Resolved", resolvedAt: new Date().toISOString() }, "Issue resolution saved.");
    } else if (id === "confirm-verify-btn") {
      event.preventDefault(); event.stopImmediatePropagation();
      void saveWithToast("verification", { type: "business-ownership", status: "Submitted for manual review" }, "Verification request saved for review.");
    } else if (id === "copy-embed-btn") {
      void saveWithToast("widgets", {
        layout: document.getElementById("widget-layout")?.value,
        theme: document.getElementById("widget-theme")?.value,
        verifiedBadge: document.getElementById("toggle-verified-badge")?.checked,
      }, "Widget configuration saved.");
    } else if (button.textContent.toLowerCase().includes("update card")) {
      event.preventDefault(); event.stopImmediatePropagation();
      showDialog("Payment provider not configured", document.createTextNode("Card updates and subscription payments require a configured billing provider, such as Stripe. No payment has been attempted."));
    } else if (button.textContent.toLowerCase().includes("sso") || button.textContent.toLowerCase().includes("passkey")) {
      event.preventDefault(); event.stopImmediatePropagation();
      showDialog("Sign-in method unavailable", document.createTextNode("This workspace currently supports email and password sign-in. An SSO or passkey provider has not been configured."));
    }
  }, true);

  async function initializeSession() {
    try {
      const result = await apiRequest("/api/session");
      const authenticated = result.authenticated === true;
      if (!authenticated && !publicPages.has(page)) {
        location.replace(`/screens/business_login.html?redirectTo=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      if (authenticated && authPages.has(page)) {
        location.replace("/screens/business_overview_dashboard.html");
        return;
      }
      if (authenticated && result.user?.name) {
        document.querySelectorAll("#profile-btn, [data-current-user-name]").forEach((element) => {
          if (element.id === "profile-btn") element.setAttribute("aria-label", result.user.name);
          else element.textContent = result.user.name;
        });
      }
      if (authenticated) {
        showManagedActions();
        initializeQrCode();
      }
    } catch (error) {
      if (publicPages.has(page)) return;
      showToast(`Could not verify sign-in: ${error.message}`);
    }
  }

  void initializeSession();
})();
