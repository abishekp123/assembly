/* Selected Lucide icons, 0.468.0.
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
*/
(() => {
  if (customElements.get("assembly-configurator")) return;

  const categories = {
    cpu: "CPU",
    gpu: "GPU",
    motherboard: "Motherboard",
    memory: "Memory",
    storage: "Storage",
    psu: "Power supply",
    case: "Case",
    cooler: "CPU cooler",
  };

  const categoryOrder = ["cpu", "gpu", "motherboard", "memory", "storage", "psu", "case", "cooler"];

  function element(tag, text, attributes = {}) {
    const result = document.createElement(tag);
    if (text != null) result.textContent = text;
    for (const [key, value] of Object.entries(attributes)) {
      result.setAttribute(key, value);
    }
    return result;
  }

  function disclosure(title, lines, open = false) {
    const details = element("details");
    if (open) details.open = true;
    details.append(element("summary", title));
    const list = element("ul");
    for (const line of lines) list.append(element("li", line));
    details.append(list);
    return details;
  }

  function formatMoney(cents, currency, locale = undefined) {
    return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" }).format(cents / 100);
  }

  const drawings = {
    cpu: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
    gpu: "M3 6h18v12H3zM1 4v16m5-2v3h10v-3M11 12a2 2 0 1 0-4 0 2 2 0 1 0 4 0m7 0a2 2 0 1 0-4 0 2 2 0 1 0 4 0",
    motherboard: "M4 3h16v18H4zM7 7h6v6H7zM16 6v8M7 16h10m-10 3h6",
    memory: "M2 7h20v10H2zm3 10v2m4-2v2m6-2v2m4-2v2M6 10v4m4-4v4m4-4v4m4-4v4",
    storage: "M2 8h20v8H2zM6 10h4v4H6zm7 0h3v4h-3zm6 0v4",
    psu: "M3 5h18v14H3zM14 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0m-6 0h4m-2-2v4m7-5h2m-2 4h2",
    case: "M6 2h12v20H6zM9 5h6v10H9zm0 13h1m4 0h1",
    cooler: "M5 4h14v13H5zm2 3h10M7 10h10M7 13h10m-8 4v3m6-3v3m-8 0h10",
    // Selected Lucide paths, 0.468.0. See docs/licenses/lucide.txt.
    check: "m20 6-11 11-5-5",
    arrow: "M5 12h14m-7-7 7 7-7 7",
    lock: "M3 11h18v11H3zM7 11V7a5 5 0 1 1 10 0v4",
  };

  function icon(name) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", drawings[name]);
    svg.append(path);
    return svg;
  }

  function partName(part) {
    const name = part.offer?.title || part.model;
    return part.evidence_classification === "synthetic" ? name.replace(/^\[Synthetic Test\]\s*/, "") : name;
  }

  function partImage(part) {
    const { offer } = part;
    if (!offer?.image_url || !/^https:\/\//i.test(offer.image_url)) return null;
    const img = element("img");
    img.src = offer.image_url;
    img.alt = offer.image_alt || "";
    img.loading = "lazy";
    return img;
  }

  function partHighlights(part) {
    const spec = part.spec;
    const gb = value => value != null ? value + " GB" : null;
    const mm = (value, label) => value != null ? value + " mm " + label : null;
    const watts = value => value != null ? value + " W" : null;
    const highlights = {
      cpu: [spec.socket, spec.family, watts(spec.design_load_w)],
      motherboard: [spec.chipset, spec.form_factor, spec.wifi === true ? "Wi-Fi" : null],
      memory: [spec.modules && spec.gb_per_module ? gb(spec.modules * spec.gb_per_module) : null, spec.memory_type],
      gpu: [mm(spec.length_mm, "length"), watts(spec.design_load_w)],
      storage: [gb(spec.capacity_gb), spec.form_factor, spec.interface],
      psu: [watts(spec.continuous_w), spec.form_factor],
      case: [mm(spec.gpu_length_mm, "GPU clearance"), mm(spec.cooler_height_mm, "cooler clearance")],
      cooler: [mm(spec.height_mm, "height"), spec.cooling === "air" ? "Air cooling" : null],
    };
    return highlights[part.category].filter(Boolean).join(" · ");
  }

  function partRow(part, money, isLocked, changed, onToggleLock, onReplace) {
    const row = element("div", null, { class: "assembly-part" });
    row.dataset.category = part.category;
    row.dataset.variantGid = part.offer?.variant_gid || "";
    if (changed) row.dataset.changed = "";
    const image = partImage(part);
    const figure = element("span", null, { class: "assembly-part__figure" });
    if (!image) {
      figure.setAttribute("role", "img");
      figure.setAttribute("aria-label", categories[part.category] + " category illustration");
      figure.title = "Category illustration";
    }
    figure.append(image || icon(part.category));

    const content = element("div", null, { class: "assembly-part__content" });
    const category = element("p", categories[part.category], { class: "assembly-kicker" });
    if (isLocked) category.append(element("span", "Locked", { class: "assembly-marker" }));
    if (changed) category.append(element("span", "Updated", { class: "assembly-marker assembly-marker--change", title: "Changed from previous build" }));
    const summary = partHighlights(part);
    content.append(category, element("h4", partName(part)));
    if (summary) content.append(element("p", summary, { class: "assembly-technical" }));

    const specLines = Object.entries(part.spec)
      .filter(([key, value]) => key !== "kind" && ["string", "number", "boolean"].includes(typeof value))
      .map(([key, value]) => key.replaceAll("_", " ") + ": " + (typeof value === "boolean" ? (value ? "Yes" : "No") : value));
    if (specLines.length) content.append(disclosure("Specifications", specLines));

    if (changed) content.append(element("span", "Changed from previous build", { class: "assembly-sr-only" }));
    const actions = element("div", null, { class: "assembly-part__actions" });
    if (part.offer?.price_minor != null) actions.append(element("strong", money(part.offer.price_minor)));
    const controls = element("div", null, { class: "assembly-part__controls" });
    const lock = element("button", isLocked ? "Unlock" : "Lock", {
      type: "button",
      "aria-label": (isLocked ? "Unlock " : "Lock ") + categories[part.category],
      "data-lock": "",
    });
    lock.prepend(icon("lock"));
    lock.addEventListener("click", onToggleLock);
    controls.append(lock);
    if (!isLocked) {
      const replace = element("button", "Replace", {
        type: "button",
        "aria-label": "Replace " + categories[part.category],
        "data-replace": "",
      });
      replace.addEventListener("click", onReplace);
      controls.append(replace);
    }
    actions.append(controls);
    row.append(figure, content, actions);
    return row;
  }

  function compatibilityDetails(solution) {
    const { explanation } = solution;
    const details = element("details", null, { class: "assembly-evidence" });
    details.append(element("summary", explanation.passed_checks.length + " compatibility checks passed"));
    const evidence = element("div", null, { class: "assembly-evidence__body" });
    for (const line of [explanation.bios_detail, ...explanation.scope_disclosures, ...explanation.evidence_disclosures, ...explanation.attention_checks]) {
      if (line) evidence.append(element("p", line));
    }
    const groups = new Map();
    for (const check of explanation.passed_checks) {
      const code = check.split(":", 1)[0];
      const label = /firmware|socket|chipset|^cpu|^board|^memory/i.test(code) ? "Platform and memory"
        : /power|psu|connector/i.test(code) ? "Power and connectors"
          : /case|fit|cooler|gpu|storage/i.test(code) ? "Fit, cooling and storage"
            : "Build and shopping requirements";
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(check);
    }
    for (const [label, checks] of groups) evidence.append(disclosure(label + " · " + checks.length, checks));
    details.append(evidence);
    return details;
  }

  class Configurator extends HTMLElement {
    constructor() {
      super();
      this.busy = false;
      this.currentSolutions = [];
      this.lockedParts = new Map();
      this.requirements = null;
      this.brief = null;
      this.intent = null;
      this.status = null;
      this.results = null;
      this.notes = null;
      this.comparison = null;
    }

    connectedCallback() {
      if (this.brief) return;
      this.brief = this.querySelector("[data-brief]");
      this.intent = this.querySelector("[data-intent]");
      this.status = this.querySelector("[data-status]");
      this.results = this.querySelector("[data-results]");
      this.choices = this.querySelector("[data-choices]");
      this.cartTotal = this.querySelector("[data-cart-total]");
      this.notes = this.querySelector("[data-notes]");
      this.comparison = this.querySelector("[data-comparison]");
      this.cartSummary = this.querySelector("[data-cart-summary]");
      this.cartActions = this.querySelector("[data-cart-actions]");

      this.querySelector("[data-structured]").addEventListener("click", () => {
        this.updateStepVisibility(Math.max(2, this.step));
        this.brief.elements.budget.focus();
      });

      this.intent.addEventListener("submit", event => {
        event.preventDefault();
        this.run("Reading your requirements…", () => this.interpret());
      });

      this.brief.addEventListener("input", () => {
        if (this.requirements) {
          this.clearBuilds();
          this.status.textContent = "Requirements changed. Generate new configurations.";
          this.updateStepVisibility(2);
        }
      });

      this.brief.addEventListener("submit", event => {
        event.preventDefault();
        this.run("Checking available parts and verifying compatibility…", () => this.configure());
      });

      this.updateStepVisibility(1);
    }

    updateStepVisibility(step) {
      this.step = step;
      for (const section of this.querySelectorAll(":scope > [data-step]")) {
        const current = Number(section.dataset.step);
        section.hidden = current > step;
        if (current === step) section.after(this.status);
      }
    }

    clearBuilds() {
      this.requirements = null;
      this.lockedParts.clear();
      this.currentSolutions = [];
      this.results.replaceChildren();
      this.choices.replaceChildren();
      this.comparison.replaceChildren();
      this.cartSummary.replaceChildren();
      this.cartActions.replaceChildren();
    }

    async run(message, action) {
      if (this.busy) return;
      this.busy = true;
      const source = this.querySelector(":focus");
      source?.setAttribute("data-pending", "");
      this.focusAfter = null;
      const controls = this.querySelectorAll("input:enabled,textarea:enabled,select:enabled,button:enabled");
      for (const field of controls) field.disabled = true;
      this.setAttribute("data-busy", "");
      this.status.textContent = message;
      try {
        await action();
      } catch (error) {
        this.status.textContent = error.message || "Try again in a moment.";
      } finally {
        for (const field of controls) field.disabled = false;
        this.busy = false;
        this.removeAttribute("data-busy");
        source?.removeAttribute("data-pending");
        const target = this.focusAfter || (source?.isConnected && !source.disabled ? source : this.status);
        target.focus({ preventScroll: !this.focusAfter && target !== this.status });
      }
    }

    async post(route, body) {
      let response;
      try {
        response = await fetch(this.dataset.proxy + route, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(30000),
        });
      } catch {
        throw new Error("The request was interrupted. Your brief is saved on this page. Try again.");
      }
      if (response.status === 409) throw new Error("The shop needs to refresh its inventory. Please try again later.");
      if (response.status === 422) throw new Error("Check the quantities and budget in your brief and try again.");
      if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
        throw new Error("The configuration service is unavailable. Try again in a moment.");
      }
      return response.json();
    }

    async interpret() {
      const { draft } = await this.post("intent", { text: this.intent.elements.text.value });
      this.clearBuilds();
      const fields = this.brief.elements;
      const sameCurrency = draft.currency === this.dataset.currency;
      fields.budget.value = sameCurrency && draft.budget_minor != null ? (draft.budget_minor / 100).toFixed(2) : "";
      fields.memory.value = draft.min_memory_gb ?? "";
      fields.storage.value = draft.min_storage_gb ?? "";
      fields.wifi.checked = draft.wifi === true;
      fields.purpose.value = draft.intended_use.join(", ");
      fields.preferred.value = draft.preferred_manufacturers.join(", ");
      fields.excluded.value = draft.excluded_manufacturers.join(", ");
      fields.color.value = draft.aesthetic_preferences.length === 1
        ? draft.aesthetic_preferences[0].replace(/^./, letter => letter.toUpperCase()) : "";

      const notes = [...draft.clarifications, ...draft.unsupported];
      if (!sameCurrency) notes.push("Enter a new budget in " + this.dataset.currency + ". Currency conversion is unavailable.");
      if (draft.owned_components.length) notes.push("This build includes all eight new parts. Owned hardware cannot be reused here yet.");
      if (draft.mandatory_phrases.length) notes.push("Check that mandatory requests appear in the fields below. Only those fields constrain the search.");

      this.notes.replaceChildren(...notes.map(note => element("p", note)));
      this.status.textContent = "Review your shopping brief, then generate configurations.";
      this.updateStepVisibility(2);
      this.focusAfter = this.querySelector("[data-brief-heading]");
    }
    async configure() {
      const fields = this.brief.elements;
      const [whole, fraction = ""] = fields.budget.value.split(".");
      const budget = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
      if (!/^\d*(?:\.\d{1,2})?$/.test(fields.budget.value) || !fields.budget.value ||
          !Number.isSafeInteger(budget) || budget < 0 || budget > 1_000_000_000_000) {
        throw new Error("Enter a budget in " + this.dataset.currency + " with up to two decimal places.");
      }
      const brands = value => value.split(",").map(brand => brand.trim()).filter(Boolean);
      await this.solve({
        profile: "desktop-air-v1",
        budget_minor: budget,
        min_memory_gb: fields.memory.value ? Number(fields.memory.value) : null,
        min_storage_gb: fields.storage.value ? Number(fields.storage.value) : null,
        require_wifi: fields.wifi.checked,
        prefer_color: fields.color.value || null,
        preferred_manufacturers: brands(fields.preferred.value),
        excluded_manufacturers: brands(fields.excluded.value),
        locked: Object.fromEntries(this.lockedParts),
      }, this.lockedParts);
    }

    async solve(requirements, locks, previous) {
      const result = await this.post("configure", { ...requirements, limit: 3 });
      if (result.currency !== this.dataset.currency) throw new Error("The catalog currency differs from this storefront. Confirm the shop currency before continuing.");

      const qualification = result.termination === "time_limit" ? " The search reached its time limit." : "";
      if (!result.solutions.length) {
        const message = result.status === "infeasible"
          ? "No verified build meets these requirements. Adjust the budget or constraints."
          : "The solver could not establish a verified build." + qualification;
        const gaps = (result.verification_gaps || []).map(check => check.reason).filter(Boolean);
        if (!previous) {
          this.clearBuilds();
          this.updateStepVisibility(2);
        }
        this.status.textContent = [message, ...gaps, previous ? "Your previous builds and locks are still available." : ""].filter(Boolean).join(" ");
        return;
      }

      for (const solution of result.solutions) {
        if (solution.verification.status !== "compatible" || [...locks].some(([category, id]) =>
          !solution.parts.some(part => part.category === category && part.id === id && part.offer?.variant_gid === id))) {
          throw new Error("The configuration could not be verified against your locks.");
        }
      }
      this.requirements = requirements;
      this.catalogUpdatedAt = result.updated_at;
      this.lockedParts = new Map(locks);
      this.currentSolutions = result.solutions;
      this.cartSummary.replaceChildren();
      this.cartActions.replaceChildren();

      const money = cents => formatMoney(cents, result.currency);
      this.results.replaceChildren(...result.solutions.map((solution, index) =>
        this.createSolutionCard(solution, index, money, requirements.budget_minor, previous)));
      this.choices.replaceChildren(...result.solutions.map((solution, index) => {
        const total = solution.verification.total_minor;
        const choice = element("button", null, { type: "button", "aria-pressed": "false" });
        const differences = solution.parts.filter(part =>
          part.id !== result.solutions[0].parts.find(base => base.category === part.category)?.id);
        const comparison = index === 0 ? "Starting configuration" : differences.map(part => categories[part.category]).join(", ") + " differ";
        choice.append(element("span", "Build " + (index + 1)), element("strong", money(total)),
          element("small", money(requirements.budget_minor - total) + " remaining"), element("small", comparison));
        choice.addEventListener("click", () => this.showBuild(index));
        return choice;
      }));
      this.showBuild(0);
      this.comparison.replaceChildren(this.buildComparisonTable(result.solutions, money));
      this.status.textContent = result.solutions.length + " verified configurations. Prices exclude tax and shipping." + qualification;
      this.updateStepVisibility(3);
      if (!previous) this.focusAfter = this.querySelector("[data-results-heading]");
    }

    showBuild(index) {
      for (const [i, build] of Array.from(this.results.children).entries()) build.hidden = i !== index;
      for (const [i, button] of Array.from(this.choices.children).entries()) {
        button.setAttribute("aria-pressed", String(i === index));
      }
      if (this.step === 4) this.updateStepVisibility(3);
    }

    buildComparisonTable(solutions, money) {
      const table = element("table");
      table.className = "assembly-comparison";
      table.append(element("caption", "Compare components"));
      const thead = element("thead");
      const headerRow = element("tr");
      headerRow.append(element("th", "Component", { scope: "col" }));
      solutions.forEach((_, i) => headerRow.append(element("th", "Build " + (i + 1), { scope: "col" })));
      thead.append(headerRow);
      table.append(thead);

      const tbody = element("tbody");
      for (const category of categoryOrder) {
        const row = element("tr");
        row.append(element("th", categories[category], { scope: "row" }));
        let hasAny = false;
        for (const solution of solutions) {
          const part = solution.parts.find(p => p.category === category);
          const cell = element("td");
          if (part) {
            hasAny = true;
            const isLocked = this.lockedParts.get(category) === part.id;

            if (part.offer?.image_url && /^https:\/\//i.test(part.offer.image_url)) {
              const img = element("img");
              img.src = part.offer.image_url;
              img.alt = "";
              img.loading = "lazy";
              img.className = "assembly-comparison__img";
              cell.append(img);
            }

            const name = element("div");
            name.className = "assembly-comparison__name";
            name.textContent = partName(part);
            if (part.evidence_classification === "synthetic") name.append(element("small", "Synthetic"));
            cell.append(name);

            const price = element("div");
            price.className = "assembly-comparison__price";
            if (part.offer?.price_minor != null) {
              price.textContent = money(part.offer.price_minor);
            }
            cell.append(price);

            if (isLocked) {
              cell.classList.add("assembly-comparison__cell--locked");
              cell.append(element("br"), element("span", "Locked", { class: "assembly-lock-label" }));
            }
          } else {
            cell.textContent = "—";
          }
          row.append(cell);
        }
        if (hasAny) tbody.append(row);
      }
      table.append(tbody);
      return table;
    }

    createSolutionCard(solution, index, money, budget, previous) {
      const card = element("article", null, { class: "assembly-solution" });
      card.dataset.solutionIndex = index;
      const workspace = element("div", null, { class: "assembly-workspace" });
      const heading = element("header", null, { class: "assembly-workspace__heading" });
      heading.append(element("h4", "Build " + (index + 1)), element("p", "Components"));
      workspace.append(heading);
      const partsList = element("div", null, { class: "assembly-solution__parts" });
      for (const part of solution.parts) {
        const isLocked = this.lockedParts.get(part.category) === part.id;
        const changed = Boolean(previous && previous.parts.find(old => old.category === part.category)?.id !== part.id);
        partsList.append(partRow(part, money, isLocked, changed,
          () => this.refine(solution, part, isLocked ? "unlock" : "lock"),
          () => this.refine(solution, part, "replace")));
      }
      workspace.append(partsList);

      const purchase = element("aside", null, { class: "assembly-purchase" });
      const total = solution.verification.total_minor;
      const verified = element("p", "Compatibility verified", { class: "assembly-verified" });
      verified.prepend(icon("check"));
      purchase.append(element("h4", "Build estimate"), element("strong", money(total), { class: "assembly-total" }),
        element("p", money(budget - total) + " remaining", { class: "assembly-technical" }),
        verified, compatibilityDetails(solution));
      if (solution.parts.some(part => part.evidence_classification === "synthetic")) {
        purchase.append(element("p", "Contains synthetic demonstration inventory", { class: "assembly-notice" }));
      }
      const select = element("button", "Select this build", { type: "button", class: "assembly-btn--primary" });
      select.append(icon("arrow"));
      select.addEventListener("click", () => this.selectSolution(solution));
      purchase.append(select);
      card.append(workspace, purchase);
      return card;
    }

    refine(solution, part, action) {
      const locks = new Map(this.lockedParts);
      if (action === "lock") locks.set(part.category, part.id);
      if (action === "unlock") locks.delete(part.category);
      const requirements = {
        ...this.requirements,
        locked: Object.fromEntries(locks),
        excluded_ids: action === "replace" ? [part.id] : [],
      };
      this.run("Re-optimizing and checking compatibility…", async () => {
        await this.solve(requirements, locks, solution);
        this.focusAfter = this.results.querySelector(
          `article:not([hidden]) [data-category="${part.category}"] [data-${action === "replace" ? "replace" : "lock"}]`
        );
      });
    }

    renderCart(solution) {
      const currency = this.dataset.currency;
      const prices = Object.fromEntries(solution.parts.map(part => [part.offer.variant_gid, part.offer.price_minor]));
      const table = element("table", null, { class: "assembly-cart-table" });
      const heading = element("tr");
      for (const title of ["Component", "Product", "Price"]) heading.append(element("th", title, { scope: "col" }));
      const head = element("thead");
      head.append(heading);
      const lines = element("tbody");
      const total = element("strong", null, { class: "assembly-total" });
      const remaining = element("p", null, { class: "assembly-technical" });
      this.cartAvailability = element("p", "Current price and stock are checked before adding.", { class: "assembly-availability" });
      const renderPrices = (current, subtotal) => {
        lines.replaceChildren();
        for (const part of solution.parts) {
          const row = element("tr");
          row.append(element("th", categories[part.category], { scope: "row" }),
            element("td", partName(part)),
            element("td", formatMoney(current[part.offer.variant_gid], currency)));
          lines.append(row);
        }
        total.textContent = formatMoney(subtotal, currency);
        remaining.textContent = formatMoney(this.requirements.budget_minor - subtotal, currency) + " remaining in budget";
      };
      renderPrices(prices, solution.verification.total_minor);
      table.append(head, lines);
      const summary = element("div", null, { class: "assembly-cart-summary" });
      summary.append(element("h3", "Review your build"), table);
      this.cartTotal.replaceChildren(element("h4", "Parts subtotal"), total, remaining, this.cartAvailability);
      this.cartSummary.replaceChildren(summary);
      if (solution.parts.some(part => part.evidence_classification === "synthetic")) {
        summary.append(element("p", "Contains synthetic demonstration inventory", { class: "assembly-notice" }));
      }

      const button = element("button", "Add to cart", { type: "button", class: "assembly-btn assembly-btn--primary" });
      const cartLink = element("a", "View cart", { href: this.cartUrl("cart") });
      button.addEventListener("click", () => this.run("Checking current prices, availability and compatibility…", async () => {
        await this.addToCart(solution, prices, button, renderPrices);
      }));
      this.cartActions.replaceChildren(button, cartLink);
    }

    cartUrl(path) {
      const root = window.Shopify?.routes?.root || this.dataset.root;
      return root.replace(/\/?$/, "/") + path;
    }

    async readCart() {
      const response = await fetch(this.cartUrl("cart.js"), {
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error("Shopify cart verification failed. Open your cart or try checking again.");
      const cart = await response.json();
      if (!Array.isArray(cart.items) || cart.currency !== this.dataset.currency) {
        throw new Error("The Shopify cart currency or contents could not be verified. Open your cart to review it.");
      }
      return cart;
    }

    async addToCart(solution, prices, button, renderPrices) {
      const variantGids = solution.parts.map(part => part.offer?.variant_gid);
      if (solution.parts.length !== categoryOrder.length ||
          !categoryOrder.every(category => solution.parts.some(part => part.category === category)) ||
          new Set(variantGids).size !== categoryOrder.length ||
          variantGids.some(gid => !/^gid:\/\/shopify\/ProductVariant\/[1-9]\d*$/.test(gid) ||
            !Number.isSafeInteger(Number(gid.split("/").at(-1))))) {
        throw new Error("Generate a complete build with eight Shopify variants before adding it.");
      }

      const { profile, budget_minor, min_memory_gb, min_storage_gb, require_wifi, locked,
        excluded_ids, excluded_manufacturers } = this.requirements;
      const validated = await this.post("cart-validate", {
        profile, budget_minor, min_memory_gb, min_storage_gb, require_wifi, locked,
        excluded_ids, excluded_manufacturers, variant_gids: variantGids,
        expected_catalog_updated_at: this.catalogUpdatedAt, expected_prices: prices,
      });
      if (validated.currency !== this.dataset.currency || !validated.valid || validated.catalog_stale ||
          validated.availability_changed || validated.report?.status !== "compatible") {
        const details = [...(validated.changes || []), ...(validated.explanation?.attention_checks || [])];
        throw new Error(["This build could not be added. Generate a new configuration or check your cart.", ...details].join(" "));
      }

      const live = new Map(validated.lines.map(line => [line.variant_gid, line]));
      if (live.size !== variantGids.length || validated.lines.length !== variantGids.length ||
          solution.parts.some(part => {
            const gid = part.offer.variant_gid;
            const line = live.get(gid);
            return !line?.available || line.category !== part.category ||
              line.quantity !== 1 || String(line.variant_id) !== gid.split("/").at(-1) ||
              !Number.isSafeInteger(line.price_minor) || line.price_minor < 0;
          }) || validated.lines.reduce((sum, line) => sum + line.price_minor, 0) !== validated.total_minor) {
        throw new Error("The live variants or subtotal did not match this configuration.");
      }

      this.cartAvailability.textContent = "Price, availability and compatibility verified at last check.";
      if (variantGids.some(gid => live.get(gid).price_minor !== prices[gid])) {
        for (const [gid, line] of live) prices[gid] = line.price_minor;
        renderPrices(prices, validated.total_minor);
        button.textContent = "Confirm prices and add to cart";
        this.status.textContent = "Prices changed. Review the updated subtotal before confirming.";
        return;
      }

      // A private line property distinguishes this build from existing items,
      // including unrelated copies of the same variant.
      const key = "assembly:cart:" + variantGids.slice().sort().join(",");
      let operation = sessionStorage.getItem(key);
      if (!operation) {
        operation = crypto.randomUUID();
        sessionStorage.setItem(key, operation);
      }
      const buildQuantities = cart => {
        const quantities = new Map();
        for (const item of cart.items) {
          if (item.properties?._assembly_build !== operation) continue;
          quantities.set(item.variant_id, (quantities.get(item.variant_id) || 0) + item.quantity);
        }
        return quantities;
      };

      const before = await this.readCart();
      const added = buildQuantities(before);
      const ids = new Set(validated.lines.map(line => line.variant_id));
      if ([...added].some(([id, quantity]) => !ids.has(id) || quantity !== 1)) {
        throw new Error("This build already has unexpected quantities. Review the Shopify cart before continuing.");
      }
      const missing = validated.lines.filter(line => !added.has(line.variant_id));
      let cart = before;
      if (missing.length) {
        // A failed or interrupted POST can still change the cart. Always read it
        // before deciding what a later retry needs to add.
        try {
          await fetch(this.cartUrl("cart/add.js"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ items: missing.map(line => ({
              id: line.variant_id, quantity: 1, properties: { _assembly_build: operation },
            })) }),
            signal: AbortSignal.timeout(15000),
          });
        } catch {
          // Cart readback determines the result even if Shopify's response was lost.
        }
        button.textContent = "Check cart and retry missing parts";
        cart = await this.readCart();
      }

      const actual = buildQuantities(cart);
      const count = [...ids].filter(id => actual.get(id) === 1).length;
      if (count !== ids.size || actual.size !== ids.size) {
        throw new Error(count + " of " + ids.size + " build parts are in the cart at the expected quantity. Open your cart or retry the missing parts.");
      }

      const cartLines = cart.items.filter(item => item.properties?._assembly_build === operation);
      const pricesMatch = validated.lines.every(line => {
        const item = cartLines.find(item => item.variant_id === line.variant_id);
        return item?.original_price === line.price_minor;
      });
      const unrelatedMatch = before.items.filter(item => item.properties?._assembly_build !== operation)
        .every(item => cart.items.some(current => current.key === item.key && current.quantity === item.quantity));
      button.textContent = "Build added";
      // Keep it disabled when run() restores controls after this action.
      const completed = element("button", button.textContent, { type: "button", disabled: "", class: "assembly-btn assembly-btn--ghost" });
      button.replaceWith(completed);
      this.status.textContent = pricesMatch && unrelatedMatch
        ? "All eight components are in your cart, one of each."
        : "All eight components are in your cart, one of each. Review the cart for changes to prices or other items.";
    }

    selectSolution(solution) {
      if (this.busy) return;
      this.renderCart(solution);
      this.updateStepVisibility(4);
      this.cartActions.querySelector("button").focus();
    }
  }
  customElements.define("assembly-configurator", Configurator);
})();
