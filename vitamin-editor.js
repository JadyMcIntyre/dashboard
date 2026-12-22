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
  let additions = null;
  let lists;
  const add = document.querySelector("#vitamin-add");
  const archive = form.querySelector("[data-archive-vitamin]");
  const category = form.querySelector("[data-vitamin-category]");
  const customTable = "dashboard_custom_vitamins";

  function renderLists() {
    for (const key of ["ingredients", "benefits"]) {
      const list = form.querySelector(`[data-vitamin-list="${key}"]`);
      list.replaceChildren(...lists[key].map((value, index) => {
        const row = document.createElement("li");
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ds-icon-button";
        remove.setAttribute("aria-label", "Remove " + value);
        remove.innerHTML = treatmentIcon("close");
        remove.onclick = () => {
          lists[key].splice(index, 1);
          renderLists();
          renderPreview();
          form.elements[key].focus();
        };
        row.append(value, remove);
        return row;
      }));
    }
  }

  for (const key of ["ingredients", "benefits"]) {
    form.elements[key].addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      const value = event.currentTarget.value.trim();
      if (!value) return;
      lists[key].push(value);
      event.currentTarget.value = "";
      renderLists();
      renderPreview();
    });
  }

  function refresh() {
    vitaminEditingEnabled = Boolean(catalog && ["manager", "owner"].includes(role));
    if (!vitaminEditingEnabled && dialog.open) dialog.close();
    add.hidden = !vitaminEditingEnabled || !additions;
    renderVitaminMenu();
  }

  function draft() {
    const { name, price, summary, ingredients, benefits } = form.elements;
    const lines = input => [...lists[input.name], input.value.trim()].filter(Boolean);
    return {
      name: name.value.trim(), price: price.valueAsNumber || 0, summary: summary.value.trim(),
      ingredients: lines(ingredients), benefits: lines(benefits)
    };
  }

  function renderPreview() {
    const value = draft();
    preview.innerHTML = value.name
      ? renderVitaminCard({ ...selected, ...value, category: category.hidden ? selected.category : form.elements.category.value }, "menu-item-preview", true)
      : '<p class="view-description">Enter a name to preview this item.</p>';
  }

  vitaminGrid.addEventListener("click", event => {
    const edit = event.target.closest("[data-edit-vitamin]");
    if (!edit || !vitaminEditingEnabled || save.disabled) return;
    open(vitaminMenu.find(item => item.id === edit.dataset.editVitamin));
  });

  function open(item = null) {
    selected = item || { custom: true };
    category.hidden = !selected.custom;
    archive.hidden = !selected.custom || !selected.id;
    form.elements.category.value = selected.category || "iv";
    lists = { ingredients: [...(selected.ingredients || [])], benefits: [...(selected.benefits || [])] };
    for (const key of editableFields) {
      form.elements[key].value = Array.isArray(selected[key]) ? "" : selected[key] ?? "";
    }
    renderLists();
    dialog.querySelector("h3").textContent = item ? "Edit " + selected.name : "Add menu item";
    status.textContent = "";
    renderPreview();
    dialog.showModal();
  }

  add.onclick = () => open();

  form.addEventListener("input", renderPreview);
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (save.disabled) event.preventDefault(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!vitaminEditingEnabled || !selected || save.disabled) return;
    void write(false);
  });
  archive.onclick = () => {
    if (selected?.id && confirm(`Archive “${selected.name}” from the advisor menu?`)) void write(true);
  };

  async function write(archived) {
    if (!vitaminEditingEnabled || !selected || save.disabled) return;
    const changes = draft();
    if (!archived && (!changes.name || !changes.summary || !changes.price || [changes.ingredients, changes.benefits].some(items => items.join("\n").length > 4000))) {
      status.textContent = "Enter a name, price, and summary, and keep each list under 4,000 characters.";
      return;
    }

    const current = catalog;
    const item = selected;
    const original = (item.custom ? additions : catalog).get(item.id);
    save.disabled = cancel.disabled = fields.disabled = true;
    status.textContent = "Saving…";
    try {
      const table = client.from(item.custom ? customTable : "dashboard_vitamin_menu");
      const customChanges = archived ? { archived: true } : { ...changes, category: form.elements.category.value };
      const query = item.custom
        ? original
          ? table.update({ ...customChanges, revision: original.revision + 1 }).eq("id", item.id).eq("revision", original.revision)
          : table.insert(customChanges)
        : original
        ? table.update({ ...changes, revision: original.revision + 1 })
          .eq("item_id", item.id).eq("revision", original.revision)
        : table.insert({ item_id: item.id, ...changes });
      const { data, error } = await query.select(item.custom ? "*" : columns).maybeSingle();
      if (catalog !== current) return;
      if (error || !data) {
        status.textContent = error && error.code !== "23505"
          ? "Could not save the item. Try again." : "This item changed. Reload the dashboard and try again.";
        return;
      }
      if (item.custom) {
        additions.set(data.id, data);
        syncMenu();
      } else {
        catalog.set(item.id, data);
        Object.assign(item, changes);
      }
      dialog.close();
      renderVitaminMenu();
      (vitaminGrid.querySelector(`[data-edit-vitamin="${CSS.escape(data.id || item.id)}"]`) || menuSearch).focus();
      showToast("Menu item saved.");
    } catch {
      if (catalog === current) status.textContent = "Could not save the item. Try again.";
    } finally {
      save.disabled = cancel.disabled = fields.disabled = false;
    }
  }

  function syncMenu() {
    vitaminMenu.splice(defaultVitaminMenu.length);
    for (const item of additions?.values() || []) {
      if (!item.archived) vitaminMenu.push({ ...item, price: Number(item.price), custom: true });
    }
  }

  return {
    async fetchDefaults() {
      try {
        const { data, error } = await client.from("dashboard_vitamin_menu").select(columns);
        return error ? null : data;
      } catch {
        return null;
      }
    },
    async fetchCatalog() {
      const custom = client.from(customTable).select("*").order("created_at");
      const [rows, result] = await Promise.all([this.fetchDefaults(), Promise.resolve(custom).catch(() => null)]);
      return [rows, result?.error ? null : result?.data];
    },
    setCatalog(value) {
      const [rows, custom] = value || [null, null];
      additions = custom && new Map(custom.map(row => [row.id, row]));
      syncMenu();
      catalog = rows && new Map(rows.map(row => [row.item_id, row]));
      vitaminMenu.slice(0, defaultVitaminMenu.length).forEach((item, index) => {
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
