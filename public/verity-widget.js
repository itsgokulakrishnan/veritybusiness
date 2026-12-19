(function () {
  "use strict";

  const scripts = document.querySelectorAll("script[data-widget-id][data-installation-id]");

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function track(baseUrl, credentials, eventType) {
    const url = new URL(`/api/public/widgets/${credentials.widgetId}/events`, baseUrl);
    url.search = new URLSearchParams({
      signature: credentials.signature,
      installationId: credentials.installationId,
      token: credentials.token,
    });
    const body = new URLSearchParams({ eventType });
    void fetch(url, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
      body,
      keepalive: true,
    }).catch(() => {});
  }

  function addStyle(shadow, config) {
    const style = element("style");
    const font = config.font === "serif"
      ? "Georgia, serif"
      : config.font === "inter"
        ? "Inter, Arial, sans-serif"
        : "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    style.textContent = `
      :host { display:block; width:100%; max-width:${config.width}px; color:${config.textColor}; font-family:${font}; }
      * { box-sizing:border-box; }
      .widget { background:${config.backgroundColor}; border-radius:${config.borderRadius}px; padding:${config.spacing}px; border:1px solid ${config.theme === "dark" ? "#46516a" : "#e4e7ec"}; }
      .header { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; }
      .business { font-size:16px; font-weight:650; }
      .rating { display:flex; align-items:center; gap:8px; font-size:14px; }
      .stars { color:${config.accentColor}; letter-spacing:1px; white-space:nowrap; }
      .muted { opacity:.72; font-size:12px; }
      .selection { margin:0 0 12px; padding:7px 10px; border-radius:6px; background:${config.theme === "dark" ? "#30394c" : "#f2f4f7"}; font-size:12px; }
      .reviews { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr)); gap:12px; }
      .reviews.carousel { display:flex; overflow-x:auto; scroll-snap-type:x mandatory; padding-bottom:4px; }
      .reviews.carousel .review { flex:0 0 min(82%,340px); scroll-snap-align:start; }
      .reviews.compact { display:block; }
      .review { min-width:0; border:1px solid ${config.theme === "dark" ? "#46516a" : "#e4e7ec"}; border-radius:${Math.max(4, config.borderRadius - 4)}px; padding:${Math.max(10, config.spacing - 4)}px; }
      .review-meta { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12px; margin-bottom:8px; }
      .verified { color:${config.accentColor}; font-weight:600; }
      .body { margin:8px 0; font-size:14px; line-height:1.55; white-space:pre-wrap; overflow-wrap:anywhere; }
      .title { margin:0; font-size:14px; font-weight:650; overflow-wrap:anywhere; }
      .response { margin:10px 0 0; padding:8px 10px; border-left:3px solid ${config.accentColor}; font-size:12px; opacity:.82; white-space:pre-wrap; overflow-wrap:anywhere; }
      .media { display:flex; flex-wrap:wrap; gap:8px; margin-top:10px; }
      .media img, .media video { display:block; width:84px; height:72px; border-radius:6px; object-fit:cover; background:#eee; }
      a { color:${config.accentColor}; text-decoration:underline; text-underline-offset:2px; }
      .footer { margin-top:14px; font-size:12px; text-align:right; }
      .button { display:inline-flex; align-items:center; justify-content:center; border-radius:${config.borderRadius}px; padding:10px 14px; background:${config.accentColor}; color:#fff; font-weight:650; text-decoration:none; }
      .qa, .dimension { padding:10px 0; border-top:1px solid ${config.theme === "dark" ? "#46516a" : "#e4e7ec"}; }
      .qa p { margin:4px 0 0; white-space:pre-wrap; }
      .floating { position:fixed; z-index:2147483000; right:16px; bottom:16px; width:max-content; max-width:calc(100vw - 32px); box-shadow:0 8px 28px rgba(0,0,0,.2); }
      .fallback { padding:12px; border:1px solid #e4e7ec; border-radius:8px; font:13px system-ui,sans-serif; color:#525866; }
      @media (max-width:480px) { .widget { padding:12px; } .header { align-items:flex-start; } }
    `;
    shadow.append(style);
  }

  function renderWidget(shadow, data, config, baseUrl, credentials) {
    shadow.replaceChildren();
    addStyle(shadow, config);
    const widget = element("section", `widget${config.theme === "dark" ? " dark" : ""}`);
    widget.setAttribute("aria-label", `${data.businessName} customer reviews`);
    if (config.layout === "floating" || data.widget.type === "floating_review_badge") widget.classList.add("floating");
    const isRatingOnly = ["rating_badge", "compact_rating", "floating_review_badge"].includes(data.widget.type);

    if (data.widget.type === "write_review_button") {
      const link = element("a", "button", "Write a Review");
      link.href = data.reviewUrl;
      link.rel = "noopener noreferrer";
      link.target = "_blank";
      link.addEventListener("click", () => track(baseUrl, credentials, "write_review_click"));
      widget.append(link);
      const source = element("a", "", "Powered by VERITY");
      source.href = data.profileUrl;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      source.addEventListener("click", () => track(baseUrl, credentials, "profile_click"));
      widget.append(element("footer", "footer"));
      widget.lastChild.append(source);
      shadow.append(widget);
      return;
    }

    if (data.widget.type === "experience_summary") {
      const heading = element("h2", "business", `${data.businessName} · Customer experience`);
      widget.append(heading);
      data.experienceDimensions.forEach((dimension) => {
        const row = element("div", "dimension");
        row.append(
          element("strong", "", dimension.name),
          element("span", "muted", ` ${dimension.average}/5 · ${dimension.sample_size} responses`),
        );
        widget.append(row);
      });
    } else if (data.widget.type === "customer_qa") {
      widget.append(element("h2", "business", `${data.businessName} · Customer questions`));
      data.questions.forEach((item) => {
        const row = element("article", "qa");
        row.append(element("strong", "", item.question), element("p", "", item.answer));
        widget.append(row);
      });
    } else {
      const header = element("header", "header");
      header.append(element("strong", "business", data.businessName));
      if (data.averageRating !== null) {
        const score = element("div", "rating");
        const rating = Number(data.averageRating);
        const stars = element("span", "stars", `${"★".repeat(Math.max(0, Math.min(5, Math.round(rating))))}${"☆".repeat(5 - Math.max(0, Math.min(5, Math.round(rating))))}`);
        stars.setAttribute("role", "img");
        stars.setAttribute("aria-label", `${rating} out of 5 stars`);
        score.append(
          stars,
          element("strong", "", `${rating.toFixed(1)} / 5`),
          element("span", "muted", `${data.reviewCount} reviews`),
        );
        header.append(score);
      } else {
        header.append(element("span", "muted", "No published reviews yet."));
      }
      widget.append(header);
      if (data.displayLabel) widget.append(element("p", "selection", data.displayLabel));

      if (!isRatingOnly && data.reviews.length) {
        const reviews = element("div", `reviews ${config.layout}`);
        data.reviews.forEach((review) => {
          const card = element("article", "review");
          const meta = element("div", "review-meta");
          meta.append(
            element("span", "stars", `${"★".repeat(Math.max(0, Math.min(5, Math.round(review.rating))))}${"☆".repeat(5 - Math.max(0, Math.min(5, Math.round(review.rating))))}`),
          );
          if (config.showVerified && review.verifiedPurchase) {
            const verificationLabel = review.verificationMethod === "independent"
              ? "Independently verified purchase"
              : review.verificationMethod === "merchant_order_match"
                ? "Merchant-confirmed purchase"
                : "Verified purchase";
            meta.append(element("span", "verified", verificationLabel));
          }
          card.append(meta);
          if (review.title) card.append(element("h3", "title", review.title));
          if (review.body) card.append(element("p", "body", review.body));
          if (config.showDate && review.createdAt) {
            const date = new Date(review.createdAt);
            if (!Number.isNaN(date.valueOf())) card.append(element("span", "muted", date.toLocaleDateString()));
          }
          if (config.showMedia && Array.isArray(review.media)) {
            const media = element("div", "media");
            review.media.forEach((item) => {
              let mediaUrl;
              try {
                mediaUrl = new URL(item.url);
              } catch {
                return;
              }
              if (mediaUrl.protocol !== "https:") return;
              const link = element("a");
              link.href = mediaUrl.href;
              link.target = "_blank";
              link.rel = "noopener noreferrer";
              if (item.type === "video") {
                const video = element("video");
                video.src = mediaUrl.href;
                video.controls = true;
                video.preload = "none";
                video.setAttribute("aria-label", "Customer review video");
                link.append(video);
              } else {
                const image = element("img");
                image.src = mediaUrl.href;
                image.alt = "Customer review photo";
                image.loading = "lazy";
                link.append(image);
              }
              media.append(link);
            });
            if (media.childElementCount) card.append(media);
          }
          if (config.showResponses && review.businessResponse) {
            card.append(element("blockquote", "response", `Business response: ${review.businessResponse}`));
          }
          const source = element("a", "muted", "View original review");
          source.href = review.sourceUrl;
          source.target = "_blank";
          source.rel = "noopener noreferrer";
          source.addEventListener("click", () => track(baseUrl, credentials, "review_interaction"));
          card.append(source);
          reviews.append(card);
        });
        widget.append(reviews);
      }
    }
    const profile = element("a", "", "View VERITY review source · Powered by VERITY");
    profile.href = data.profileUrl;
    profile.target = "_blank";
    profile.rel = "noopener noreferrer";
    profile.addEventListener("click", () => track(baseUrl, credentials, "profile_click"));
    widget.append(element("footer", "footer"));
    widget.lastChild.append(profile);
    shadow.append(widget);
  }

  function attach(script) {
    if (script.dataset.verityInitialized === "true") return;
    script.dataset.verityInitialized = "true";
    const credentials = {
      widgetId: script.dataset.widgetId || "",
      signature: script.dataset.signature || "",
      installationId: script.dataset.installationId || "",
      token: script.dataset.installationToken || "",
    };
    if (!/^\d+$/.test(credentials.widgetId) || !/^\d+$/.test(credentials.installationId) ||
        !/^[A-Za-z0-9_-]{20,}$/.test(credentials.signature) ||
        !/^[A-Za-z0-9_-]{30,}$/.test(credentials.token)) return;

    const baseUrl = new URL(script.src).origin;
    const container = document.createElement("div");
    container.setAttribute("data-verity-widget-root", credentials.widgetId);
    const mount = () => {
      if (container.isConnected) return;
      if (script.parentElement && script.parentElement !== document.head) {
        script.insertAdjacentElement("afterend", container);
      } else {
        document.body.append(container);
      }
      const shadow = container.attachShadow({ mode: "open" });
      shadow.append(element("p", "fallback", "Loading authentic VERITY reviews…"));
      const query = new URLSearchParams({
        signature: credentials.signature,
        installationId: credentials.installationId,
        token: credentials.token,
      });
      fetch(`${baseUrl}/api/public/widgets/${credentials.widgetId}?${query}`, {
        mode: "cors",
        credentials: "omit",
      })
        .then((response) => {
          if (!response.ok) throw new Error("Widget data unavailable");
          return response.json();
        })
        .then((data) => {
          renderWidget(shadow, data, data.widget.configuration, baseUrl, credentials);
          if ("IntersectionObserver" in window) {
            const observer = new IntersectionObserver((entries) => {
              if (entries.some((entry) => entry.isIntersecting)) {
                track(baseUrl, credentials, "impression");
                observer.disconnect();
              }
            });
            observer.observe(container);
          } else {
            track(baseUrl, credentials, "impression");
          }
        })
        .catch(() => {
          shadow.replaceChildren(element("p", "fallback", "VERITY reviews are temporarily unavailable."));
        });
    };
    if (document.body) mount();
    else document.addEventListener("DOMContentLoaded", mount, { once: true });
  }

  scripts.forEach(attach);
})();
