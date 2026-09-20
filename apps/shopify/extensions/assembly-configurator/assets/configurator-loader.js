(() => {
  const loading = new WeakSet();

  async function load(event, control, activate) {
    const root = control?.closest("assembly-configurator");
    if (!root || customElements.get("assembly-configurator")) return;
    event.preventDefault();
    if (loading.has(root)) return;
    loading.add(root);
    const status = root.querySelector("[data-status]");
    status.textContent = "Loading the configurator…";
    try {
      await import(root.dataset.script);
      status.textContent = "";
      if (root.isConnected) activate();
    } catch {
      status.textContent = "The configurator could not load. Try again in a moment.";
    } finally {
      loading.delete(root);
    }
  }

  document.addEventListener("click", event => {
    const example = event.target.closest("[data-example]");
    const form = example?.closest("assembly-configurator")?.querySelector("[data-intent]");
    if (form) {
      form.elements.text.value = example.dataset.example;
      form.elements.text.focus();
      return;
    }
    const button = event.target.closest("[data-structured]");
    load(event, button, () => button.click());
  });

  document.addEventListener("submit", event => {
    const form = event.target.closest("[data-intent]");
    load(event, form, () => form.requestSubmit(event.submitter));
  });
})();
