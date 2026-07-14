(() => {
  if (customElements.get("assembly-configurator")) return;
  const categories = { cpu: "CPU", gpu: "GPU", motherboard: "Motherboard", memory: "Memory", storage: "Storage", psu: "Power supply", case: "Case", cooler: "CPU cooler" };
  function element(tag, text) {
    const result = document.createElement(tag);
    if (text != null) result.textContent = text;
    return result;
  }
  function disclosure(title, lines) {
    const details = element("details");
    details.append(element("summary", title));
    const list = element("ul");
    for (const line of lines) list.append(element("li", line));
    details.append(list);
    return details;
  }
  function partRow(part, money) {
    const row = element("div");
    row.className = "assembly-part";
    const { offer } = part;
    if (offer.image_url && /^https:\/\//i.test(offer.image_url)) {
      const img = element("img");
      img.src = offer.image_url;
      img.alt = offer.image_alt || "";
      img.loading = "lazy";
      row.append(img);
    }
    const lines = Object.entries(part.spec)
      .filter(([key, value]) => key !== "kind" && ["string", "number", "boolean"].includes(typeof value))
      .map(([key, value]) => key.replaceAll("_", " ") + ": " + value);
    row.append(disclosure(categories[part.category] + " · " + (offer.title || part.model), lines), element("strong", money(offer.price_minor)));
    return row;
  }
  class Configurator extends HTMLElement {
    connectedCallback() {
      if (this.brief) return;
      this.brief = this.querySelector("[data-brief]");
      this.intent = this.querySelector("[data-intent]");
      this.status = this.querySelector("[data-status]");
      this.results = this.querySelector("[data-results]");
      this.intent.addEventListener("submit", event => {
        event.preventDefault();
        this.run("Reading your requirements…", () => this.interpret());
      });
      this.brief.addEventListener("input", () => {
        if (this.results.childElementCount) {
          this.results.replaceChildren();
          this.status.textContent = "Requirements changed. Generate new configurations.";
        }
      });
      this.brief.addEventListener("submit", event => {
        event.preventDefault();
        this.run("Checking available parts and verifying compatibility…", () => this.configure());
      });
    }
    async run(message, action) {
      if (this.busy) return;
      this.busy = true;
      // Freeze the reviewed input while its response is in flight.
      const controls = this.querySelectorAll("input,textarea,select,button");
      for (const field of controls) field.disabled = true;
      this.results.replaceChildren();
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
          signal: AbortSignal.timeout(22000),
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
      this.querySelector("[data-notes]").replaceChildren(...notes.map(note => element("p", note)));
      this.status.textContent = "Review your shopping brief, then generate configurations.";
    }
    async configure() {
      const fields = this.brief.elements;
      const budget = Math.round(Number(fields.budget.value) * 100);
      const brands = value => value.split(",").map(v => v.trim()).filter(Boolean);
      const result = await this.post("configure", {
        profile: "desktop-air-v1", budget_minor: budget,
        min_memory_gb: fields.memory.value ? Number(fields.memory.value) : null,
        min_storage_gb: fields.storage.value ? Number(fields.storage.value) : null,
        require_wifi: fields.wifi.checked, prefer_color: fields.color.value || null,
        preferred_manufacturers: brands(fields.preferred.value), excluded_manufacturers: brands(fields.excluded.value),
        limit: 3,
      });
      if (result.currency !== this.dataset.currency) throw new Error("Store currency changed. Reload before confirming your budget.");
      if (!result.solutions.length) {
        this.status.textContent = result.status === "infeasible"
          ? "No verified build meets this brief. Adjust the budget or requirements."
          : "A verified build could not be established. " + (result.termination === "time_limit" ? "The search reached its time limit." : "Compatibility evidence may be incomplete.");
        return;
      }
      const format = new Intl.NumberFormat(undefined, { style: "currency", currency: result.currency, currencyDisplay: "code" });
      const money = cents => format.format(cents / 100);
      for (const [index, solution] of result.solutions.entries()) {
        const card = element("article");
        const total = solution.verification.total_minor;
        card.append(element("h3", "Build " + (index + 1) + " · " + money(total)),
          element("p", money(budget - total) + " remaining in your parts budget."));
        if (solution.parts.some(part => part.evidence_classification === "synthetic")) {
          card.append(element("p", "Synthetic demonstration inventory"));
        }
        for (const part of solution.parts) card.append(partRow(part, money));
        const explanation = solution.explanation;
        card.append(disclosure(explanation.passed_checks.length + " compatibility checks passed", [
          explanation.bios_detail, ...explanation.scope_disclosures, ...explanation.evidence_disclosures,
          ...explanation.attention_checks, ...explanation.passed_checks,
        ]));
        this.results.append(card);
      }
      this.status.textContent = result.solutions.length + " verified configurations. Prices exclude tax and shipping.";
    }
  }
  customElements.define("assembly-configurator", Configurator);
})();
