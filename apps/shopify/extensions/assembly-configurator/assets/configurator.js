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

  function partRow(part, money, onLock, onUnlock, lockedParts) {
    const row = element("div");
    row.className = "assembly-part";
    row.dataset.category = part.category;
    row.dataset.variantGid = part.offer?.variant_gid || "";

    const { offer, spec } = part;
    const isLocked = lockedParts.has(part.category);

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

    if (!isLocked) {
      const lockBtn = element("button", "Lock", { type: "button", "aria-label": "Lock " + categories[part.category] });
      lockBtn.className = "assembly-btn assembly-btn--ghost";
      lockBtn.addEventListener("click", () => onLock(part.category, part.id));
      actions.append(lockBtn);
    } else {
      const unlockBtn = element("button", "Unlock", { type: "button", "aria-label": "Unlock " + categories[part.category] });
      unlockBtn.className = "assembly-btn assembly-btn--ghost assembly-btn--unlock";
      unlockBtn.addEventListener("click", () => onUnlock(part.category));
      actions.append(unlockBtn);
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
      this.selectedSolutionIndex = -1;
      this.brief = null;
      this.intent = null;
      this.status = null;
      this.results = null;
      this.notes = null;
      this.comparison = null;
      this.steps = null;
    }

    connectedCallback() {
      if (this.brief) return;
      this.brief = this.querySelector("[data-brief]");
      this.intent = this.querySelector("[data-intent]");
      this.status = this.querySelector("[data-status]");
      this.results = this.querySelector("[data-results]");
      this.notes = this.querySelector("[data-notes]");
      this.comparison = this.querySelector("[data-comparison]");
      this.steps = this.querySelector("[data-steps]");

      this.intent.addEventListener("submit", event => {
        event.preventDefault();
        this.run("Reading your requirements…", () => this.interpret());
      });

      this.brief.addEventListener("input", () => {
        if (this.results.childElementCount) {
          this.results.replaceChildren();
          this.comparison?.replaceChildren();
          this.status.textContent = "Requirements changed. Generate new configurations.";
          this.updateStepVisibility(2);
        }
      });

      this.brief.addEventListener("submit", event => {
        event.preventDefault();
        this.run("Checking available parts and verifying compatibility…", () => this.configure());
      });

      this.addEventListener("assembly:select", event => {
        this.selectSolution(event.detail.index);
      });

      this.updateStepVisibility(1);
    }
    updateStepVisibility(step) {
      if (!this.steps) return;
      for (const stepEl of this.steps.querySelectorAll("[data-step]")) {
        const stepNum = parseInt(stepEl.dataset.step, 10);
        stepEl.hidden = stepNum > step;
        if (stepNum === step) {
          stepEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
    }

    async run(message, action) {
      if (this.busy) return;
      this.busy = true;
      const controls = this.querySelectorAll("input,textarea,select,button");
      for (const field of controls) field.disabled = true;
      this.status.textContent = message;
      try {
        await action();
      } catch (error) {
        this.status.textContent = error.message || "Try again in a moment.";
      } finally {
        for (const field of controls) field.disabled = false;
        this.busy = false;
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
      const budget = Math.round(Number(fields.budget.value) * 100);
      const brands = value => value.split(",").map(v => v.trim()).filter(Boolean);

      const locked = {};
      for (const [category, partId] of this.lockedParts) {
        locked[category] = partId;
      }

      const result = await this.post("configure", {
        profile: "desktop-air-v1",
        budget_minor: budget,
        min_memory_gb: fields.memory.value ? Number(fields.memory.value) : null,
        min_storage_gb: fields.storage.value ? Number(fields.storage.value) : null,
        require_wifi: fields.wifi.checked,
        prefer_color: fields.color.value || null,
        preferred_manufacturers: brands(fields.preferred.value),
        excluded_manufacturers: brands(fields.excluded.value),
        locked,
        limit: 3,
      });

      if (result.currency !== this.dataset.currency) throw new Error("Store currency changed. Reload before confirming your budget.");

      this.currentSolutions = result.solutions;
      this.results.replaceChildren();
      this.comparison?.replaceChildren();

      if (!this.currentSolutions.length) {
        this.status.textContent = result.status === "infeasible"
          ? "No verified build meets this brief. Adjust the budget or requirements."
          : "A verified build could not be established. " + (result.termination === "time_limit" ? "The search reached its time limit." : "Compatibility evidence may be incomplete.");
        return;
      }

      const money = cents => formatMoney(cents, result.currency);

      for (const [index, solution] of this.currentSolutions.entries()) {
        this.results.append(this.createSolutionCard(solution, index, money, budget));
      }

      this.comparison.append(this.buildComparisonTable(this.currentSolutions, money));

      this.status.textContent = this.currentSolutions.length + " verified configurations. Prices exclude tax and shipping.";
      this.updateStepVisibility(3);
    }

    buildComparisonTable(solutions, money) {
      const table = element("table");
      table.className = "assembly-comparison";
      const thead = element("thead");
      const headerRow = element("tr");
      headerRow.append(element("th", "Component"));
      solutions.forEach((_, i) => headerRow.append(element("th", "Build " + (i + 1))));
      thead.append(headerRow);
      table.append(thead);

      const tbody = element("tbody");
      for (const category of categoryOrder) {
        const row = element("tr");
        row.append(element("td", categories[category]));
        let hasAny = false;
        for (const solution of solutions) {
          const part = solution.parts.find(p => p.category === category);
          const cell = element("td");
          if (part) {
            hasAny = true;
            const isLocked = this.lockedParts.has(category);
            const lockedElsewhere = [...this.lockedParts.entries()].some(([cat, id]) => cat !== category && id === part.id);
            const variant = lockedElsewhere ? "locked-elsewhere" : (isLocked ? "locked" : "");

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

            if (variant) {
              cell.classList.add("assembly-comparison__cell--" + variant);
              const label = element("span", variant === "locked" ? "🔒 Locked" : "🔒 Locked in another build", { class: "assembly-lock-label" });
              cell.append(element("br"), label);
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

    createSolutionCard(solution, index, money, budget) {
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
      header.append(priceRow);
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
        partsList.append(partRow(part, money,
          (cat, id) => this.lockPart(cat, id),
          (cat) => this.unlockPart(cat),
          this.lockedParts
        ));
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
      selectBtn.addEventListener("click", () => {
        this.dispatchEvent(new CustomEvent("assembly:select", { detail: { solution, index }, bubbles: true }));
      });
      actions.append(selectBtn);
      card.append(actions);

      return card;
    }

    lockPart(category, partId) {
      this.lockedParts.set(category, partId);
      this.refreshSolutions();
    }

    unlockPart(category) {
      this.lockedParts.delete(category);
      this.refreshSolutions();
    }

    async refreshSolutions() {
      const fields = this.brief.elements;
      const budget = Math.round(Number(fields.budget.value) * 100);
      const brands = value => value.split(",").map(v => v.trim()).filter(Boolean);

      const locked = {};
      for (const [category, partId] of this.lockedParts) {
        locked[category] = partId;
      }

      this.run("Re-optimizing with locked components…", async () => {
        const result = await this.post("configure", {
          profile: "desktop-air-v1",
          budget_minor: budget,
          min_memory_gb: fields.memory.value ? Number(fields.memory.value) : null,
          min_storage_gb: fields.storage.value ? Number(fields.storage.value) : null,
          require_wifi: fields.wifi.checked,
          prefer_color: fields.color.value || null,
          preferred_manufacturers: brands(fields.preferred.value),
          excluded_manufacturers: brands(fields.excluded.value),
          locked,
          limit: 3,
        });

        if (result.currency !== this.dataset.currency) throw new Error("Store currency changed. Reload before confirming your budget.");

        this.currentSolutions = result.solutions;
        this.results.replaceChildren();
        this.comparison?.replaceChildren();

        if (!this.currentSolutions.length) {
          this.status.textContent = result.status === "infeasible"
            ? "No verified build meets this brief with the locked components. Adjust locks or requirements."
            : "A verified build could not be established. " + (result.termination === "time_limit" ? "The search reached its time limit." : "Compatibility evidence may be incomplete.");
          return;
        }

        const money = cents => formatMoney(cents, result.currency);

        for (const [index, solution] of this.currentSolutions.entries()) {
          this.results.append(this.createSolutionCard(solution, index, money, budget));
        }

        this.comparison.append(this.buildComparisonTable(this.currentSolutions, money));
        this.status.textContent = this.currentSolutions.length + " verified configurations. Prices exclude tax and shipping.";
      });
    }

    selectSolution(index) {
      this.selectedSolutionIndex = index;
      const solution = this.currentSolutions[index];
      if (!solution) return;

      this.dispatchEvent(new CustomEvent("assembly:cart-ready", {
        detail: { solution, currency: this.dataset.currency },
        bubbles: true
      }));
    }
  }
  customElements.define("assembly-configurator", Configurator);
})();
