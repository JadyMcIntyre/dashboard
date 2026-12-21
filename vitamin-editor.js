const defaultVitaminMenu = structuredClone(vitaminMenu);

function createVitaminEditor(client) {
  const dialog = document.querySelector("#vitamin-editor");
  const form = dialog.querySelector("form");
  const fields = form.querySelector("fieldset");
  const preview = dialog.querySelector("#vitamin-editor-preview");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-vitamin]");
  const status = form.querySelector("[role=status]");
  const columns = "item_id,name,price,summary,ingredients,benefits,revision";
  const editableFields = ["name", "price", "summary", "ingredients", "benefits"];
  let catalog = null;
  let role = null;
  let selected;

  function refresh() {
    vitaminEditingEnabled = Boolean(catalog && ["manager", "owner"].includes(role));
    if (!vitaminEditingEnabled && dialog.open) dialog.close();
    renderVitaminMenu();
  }

  function draft() {
    const { name, price, summary, ingredients, benefits } = form.elements;
    const lines = input => input.value.split("\n").map(line => line.trim()).filter(Boolean);
    return {
      name: name.value.trim(), price: price.valueAsNumber || 0, summary: summary.value.trim(),
      ingredients: lines(ingredients), benefits: lines(benefits)
    };
  }

  function renderPreview() {
    preview.innerHTML = renderVitaminCard({ ...selected, ...draft() }, "menu-item-preview", true);
  }

  vitaminGrid.addEventListener("click", event => {
    const edit = event.target.closest("[data-edit-vitamin]");
    if (!edit || !vitaminEditingEnabled || save.disabled) return;
    selected = vitaminMenu.find(item => item.id === edit.dataset.editVitamin);
    for (const key of editableFields) {
      form.elements[key].value = Array.isArray(selected[key]) ? selected[key].join("\n") : selected[key];
    }
    dialog.querySelector("h3").textContent = "Edit " + selected.name;
    form.querySelector(":scope > details").open = false;
    status.textContent = "";
    renderPreview();
    dialog.showModal();
  });

  form.addEventListener("input", renderPreview);
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (save.disabled) event.preventDefault(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!vitaminEditingEnabled || !selected || save.disabled) return;
    const changes = draft();
    if (!changes.name || !changes.summary || !changes.price) {
      status.textContent = "Enter a name, price, and summary.";
      return;
    }

    const current = catalog;
    const item = selected;
    const original = catalog.get(item.id);
    save.disabled = cancel.disabled = fields.disabled = true;
    status.textContent = "Saving…";
    try {
      const table = client.from("dashboard_vitamin_menu");
      const query = original
        ? table.update({ ...changes, revision: original.revision + 1 })
          .eq("item_id", item.id).eq("revision", original.revision)
        : table.insert({ item_id: item.id, ...changes });
      const { data, error } = await query.select(columns).maybeSingle();
      if (catalog !== current) return;
      if (error || !data) {
        status.textContent = error && error.code !== "23505"
          ? "Could not save the item. Try again." : "This item changed. Reload the dashboard and try again.";
        return;
      }
      catalog.set(item.id, data);
      Object.assign(item, changes);
      dialog.close();
      renderVitaminMenu();
      (vitaminGrid.querySelector(`[data-edit-vitamin="${CSS.escape(item.id)}"]`) || menuSearch).focus();
      showToast("Menu item saved.");
    } catch {
      if (catalog === current) status.textContent = "Could not save the item. Try again.";
    } finally {
      save.disabled = cancel.disabled = fields.disabled = false;
    }
  });

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await client.from("dashboard_vitamin_menu").select(columns);
        return error ? null : data;
      } catch {
        return null;
      }
    },
    setCatalog(rows) {
      catalog = rows && new Map(rows.map(row => [row.item_id, row]));
      vitaminMenu.forEach((item, index) => {
        Object.assign(item, defaultVitaminMenu[index]);
        const saved = catalog?.get(item.id);
        if (saved) {
          const { name, price, summary, ingredients, benefits } = saved;
          Object.assign(item, { name, price: Number(price), summary, ingredients, benefits });
        }
      });
      refresh();
    },
    setRole(nextRole) {
      role = nextRole;
      refresh();
    }
  };
}
