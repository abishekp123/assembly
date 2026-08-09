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

  function partRow(part, money, isLocked, changed, onToggleLock, onReplace) {
    const row = element("div");
    row.className = "assembly-part";
    row.dataset.category = part.category;
    row.dataset.variantGid = part.offer?.variant_gid || "";

    const { offer, spec } = part;

    if (offer?.image_url && /^https:\/\//i.test(offer.image_url)) {
      const img = element("img");
      img.src = offer.image_url;
      img.alt = offer.image_alt || "";
      img.loading = "lazy";
      row.append(img);
    }

    const specLines = Object.entries(spec)
      .filter(([key, value]) => key !== "kind" && ["string", "number", "boolean"].includes(typeof value))
      .map(([key, value]) => key.replaceAll("_", " ") + ": " + value);

    const title = categories[part.category] + " · " + (offer?.title || part.model);
    const content = element("div");
    content.className = "assembly-part__content";
    content.append(disclosure(title, specLines));
    row.append(content);

    const actions = element("div");
    actions.className = "assembly-part__actions";

    if (offer?.price_minor != null) {
      actions.append(element("strong", money(offer.price_minor)));
    }

    if (changed) content.append(element("small", "Changed from previous build"));
    const lock = element("button", isLocked ? "Unlock" : "Lock", {
      type: "button",
      class: "assembly-btn assembly-btn--ghost",
      "aria-label": (isLocked ? "Unlock " : "Lock ") + categories[part.category],
    });
    lock.addEventListener("click", onToggleLock);
    actions.append(lock);
    if (!isLocked) {
      const replace = element("button", "Replace", {
        type: "button",
        class: "assembly-btn assembly-btn--ghost",
        "aria-label": "Replace " + categories[part.category],
      });
      replace.addEventListener("click", onReplace);
      actions.append(replace);
    }

    row.append(actions);
    return row;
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
        section.hidden = Number(section.dataset.step) > step;
      }
    }

    clearBuilds() {
      this.requirements = null;
      this.lockedParts.clear();
      this.currentSolutions = [];
      this.results.replaceChildren();
      this.comparison.replaceChildren();
      this.cartSummary.replaceChildren();
      this.cartActions.replaceChildren();
    }

    async run(message, action) {
      if (this.busy) return;
      this.busy = true;
      const controls = this.querySelectorAll("input:enabled,textarea:enabled,select:enabled,button:enabled");
      for (const field of controls) field.disabled = true;
      this.setAttribute("aria-busy", "true");
      this.status.textContent = message;
      try {
        await action();
      } catch (error) {
        this.status.textContent = error.message || "Try again in a moment.";
      } finally {
        for (const field of controls) field.disabled = false;
        this.busy = false;
        this.removeAttribute("aria-busy");
        this.status.focus();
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
      this.comparison.replaceChildren(this.buildComparisonTable(result.solutions, money));
      this.status.textContent = result.solutions.length + " verified configurations. Prices exclude tax and shipping." + qualification;
      this.updateStepVisibility(3);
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
            name.textContent = part.offer?.title || part.model;
            if (part.evidence_classification === "synthetic") {
              const badge = element("span", "Synthetic", { class: "assembly-badge" });
              name.append(element("br"), badge);
            }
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
      const card = element("article");
      card.className = "assembly-solution";
      card.dataset.solutionIndex = index;

      const total = solution.verification.total_minor;
      const remaining = budget - total;

      const header = element("header");
      header.className = "assembly-solution__header";

      const title = element("h3");
      title.className = "assembly-solution__title";
      title.textContent = "Build " + (index + 1);
      header.append(title);

      const priceRow = element("div");
      priceRow.className = "assembly-solution__pricing";
      priceRow.append(
        element("span", money(total), { class: "assembly-solution__total" }),
        element("span", money(Math.max(0, remaining)) + " remaining", { class: "assembly-solution__remaining" })
      );
      header.append(priceRow, element("p", solution.status === "optimal" ? "Optimal for the selected criteria" : "Feasible build"));
      card.append(header);

      if (solution.parts.some(part => part.evidence_classification === "synthetic")) {
        const notice = element("p");
        notice.className = "assembly-solution__notice";
        notice.textContent = "Contains synthetic demonstration inventory";
        card.append(notice);
      }

      const partsList = element("div");
      partsList.className = "assembly-solution__parts";
      for (const part of solution.parts) {
        const isLocked = this.lockedParts.get(part.category) === part.id;
        const changed = Boolean(previous && previous.parts.find(old => old.category === part.category)?.id !== part.id);
        partsList.append(partRow(part, money, isLocked, changed,
          () => this.refine(solution, part, isLocked ? "unlock" : "lock"),
          () => this.refine(solution, part, "replace")));
      }
      card.append(partsList);

      const explanation = solution.explanation;
      const checksPassed = explanation.passed_checks.length;
      const details = disclosure(
        checksPassed + " compatibility checks passed",
        [
          explanation.bios_detail,
          ...explanation.scope_disclosures,
          ...explanation.evidence_disclosures,
          ...explanation.attention_checks,
          ...explanation.passed_checks,
        ]
      );
      details.className = "assembly-solution__explanation";
      card.append(details);

      const actions = element("footer");
      actions.className = "assembly-solution__actions";
      const selectBtn = element("button", "Select this build", { type: "button" });
      selectBtn.className = "assembly-btn assembly-btn--primary";
      selectBtn.addEventListener("click", () => this.selectSolution(solution));
      actions.append(selectBtn);
      card.append(actions);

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
      this.run("Re-optimizing and checking compatibility…", () => this.solve(requirements, locks, solution));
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
      const total = element("strong");
      const remaining = element("p", null, { class: "assembly-cart-remaining" });
      const renderPrices = (current, subtotal) => {
        lines.replaceChildren();
        for (const part of solution.parts) {
          const row = element("tr");
          row.append(element("th", categories[part.category], { scope: "row" }),
            element("td", part.offer.title || part.model),
            element("td", formatMoney(current[part.offer.variant_gid], currency)));
          lines.append(row);
        }
        total.textContent = "Parts subtotal: " + formatMoney(subtotal, currency);
        remaining.textContent = formatMoney(this.requirements.budget_minor - subtotal, currency) + " remaining in budget";
      };
      renderPrices(prices, solution.verification.total_minor);
      table.append(head, lines);
      const summary = element("div", null, { class: "assembly-cart-summary" });
      summary.append(element("h3", "Review your build"), table, total, remaining);
      this.cartSummary.replaceChildren(summary);
      if (solution.parts.some(part => part.evidence_classification === "synthetic")) {
        summary.append(element("p", "Contains synthetic demonstration inventory", { class: "assembly-cart-notice" }));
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
