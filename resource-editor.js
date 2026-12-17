function createResourceEditor(client) {
  const dialog = document.querySelector("#resource-editor");
  const form = dialog.querySelector("form");
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-resource]");
  const archive = form.querySelector("[data-toggle-resource-archive]");
  const actions = document.querySelector("#resource-management-actions");
  const addResource = document.querySelector("#resource-add");
  const archivedResources = document.querySelector("#resource-archived");
  const fields = "id,title,category,url,stage,note,format,revision";
  let catalog = null;
  let lifecycleEnabled = false;
  let role = null;
  let selected = null;

  for (const option of document.querySelector("#resource-category").options) {
    if (option.value !== "all") form.elements.category.append(option.cloneNode(true));
  }

  function showArchived(show) {
    showingArchivedResources = show;
    archivedResources.setAttribute("aria-pressed", String(show));
    archivedResources.textContent = show ? "Show active" : "Show archived";
    renderResources();
  }

  function refresh() {
    resourceEditingEnabled = Boolean(catalog && ["manager", "owner"].includes(role));
    actions.hidden = !resourceEditingEnabled || !lifecycleEnabled;
    showArchived(!actions.hidden && showingArchivedResources);
  }

  function showCatalog() {
    resources.splice(0, resources.length, ...(catalog || careResources).map(resource => ({
      ...resource, sourceUrl: resource.url, url: resolveContactReferences(resource.url)
    })));
    refresh();
  }

  function openEditor(resource) {
    selected = resource;
    form.reset();
    dialog.querySelector("h3").textContent = resource ? "Edit resource" : "Add resource";
    for (const name of ["title", "category", "stage", "note"]) {
      if (resource) form.elements[name].value = resource[name] || "";
    }
    form.elements.link.value = resource?.url || "";
    archive.hidden = !lifecycleEnabled || !resource;
    archive.textContent = resource?.archived ? "Restore resource" : "Archive resource";
    status.textContent = "";
    dialog.showModal();
  }

  resourcesList.addEventListener("click", event => {
    const edit = event.target.closest("[data-edit-resource]");
    if (edit && resourceEditingEnabled) openEditor(catalog[Number(edit.dataset.editResource)]);
  });

  addResource.addEventListener("click", () => openEditor(null));
  archivedResources.addEventListener("click", () => showArchived(!showingArchivedResources));
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (save.disabled) event.preventDefault();
  });

  async function saveResource(changes, message) {
    if (!resourceEditingEnabled || save.disabled) return;
    const original = selected;
    const currentCatalog = catalog;
    const columns = lifecycleEnabled ? fields + ",archived" : fields;
    save.disabled = cancel.disabled = archive.disabled = true;
    status.textContent = "Saving…";
    try {
      const table = client.from("dashboard_resources");
      const query = original
        ? table.update({ ...changes, revision: original.revision + 1 })
          .eq("id", original.id).eq("revision", original.revision)
        : table.insert(changes);
      const { data, error } = await query.select(columns).maybeSingle();
      if (catalog !== currentCatalog) return;
      if (error || !data) {
        status.textContent = error ? "Could not save the resource. Try again." : "This resource changed. Reload the dashboard and try again.";
        return;
      }
      if (original) catalog[catalog.indexOf(original)] = data;
      else catalog.push(data);
      dialog.close();
      if (!original) {
        document.querySelector("#resource-search").value = "";
        document.querySelector("#resource-category").value = "all";
        showArchived(false);
      }
      showCatalog();
      const edit = resourcesList.querySelector(`[data-edit-resource="${catalog.indexOf(data)}"]`);
      (edit || archivedResources).focus();
      showToast(message);
    } catch {
      if (dialog.open) status.textContent = "Could not save the resource. Try again.";
    } finally {
      save.disabled = cancel.disabled = archive.disabled = false;
    }
  }

  archive.addEventListener("click", () => {
    if (!selected || !lifecycleEnabled) return;
    const archived = !selected.archived;
    void saveResource({ archived }, archived ? "Resource archived." : "Resource restored.");
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    const url = form.elements.link.value.trim();
    const title = form.elements.title.value.trim();
    if (!title || !/^(https?:\/\/[^\s]+|\.\/resources\/forms\/[\w.-]+\.pdf|\{\{org:(website|advancecare)\}\})$/.test(url)) {
      status.textContent = "Enter a title and a valid web link.";
      return;
    }

    void saveResource({
      title, url, category: form.elements.category.value,
      stage: form.elements.stage.value.trim(), note: form.elements.note.value.trim(),
      format: /\.pdf(?:[?#]|$)/i.test(url) ? "pdf" : ""
    }, selected ? "Resource saved." : "Resource added.");
  });

  return {
    async fetchCatalog() {
      try {
        const table = client.from("dashboard_resources");
        const current = await table.select(fields + ",archived").order("id");
        if (current.error?.code !== "42703") {
          return current.error ? null : { entries: current.data, lifecycle: true };
        }
        const legacy = await client.from("dashboard_resources").select(fields).order("id");
        return legacy.error ? null : { entries: legacy.data, lifecycle: false };
      } catch {
        return null;
      }
    },
    setCatalog(result) {
      catalog = result?.entries || null;
      lifecycleEnabled = Boolean(result?.lifecycle);
      showCatalog();
    },
    setRole(nextRole) {
      role = nextRole;
      if (!["manager", "owner"].includes(role) && dialog.open) dialog.close();
      refresh();
    }
  };
}
