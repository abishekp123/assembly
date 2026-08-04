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
    const button = event.target.closest("[data-structured]");
    load(event, button, () => button.click());
  });

  document.addEventListener("submit", event => {
    const form = event.target.closest("[data-intent]");
    load(event, form, () => form.requestSubmit(event.submitter));
  });
})();
