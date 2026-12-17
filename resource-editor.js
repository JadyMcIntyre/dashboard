function createResourceEditor(client) {
  const dialog = document.querySelector("#resource-editor");
  const form = dialog.querySelector("form");
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-resource]");
  const fields = "id,title,category,url,stage,note,format,revision";
  let catalog = null;
  let role = null;
  let selected = null;

  for (const option of document.querySelector("#resource-category").options) {
    if (option.value !== "all") form.elements.category.append(option.cloneNode(true));
  }

  function refresh() {
    resourceEditingEnabled = Boolean(catalog && ["manager", "owner"].includes(role));
    renderResources();
  }

  function showCatalog() {
    const entries = catalog || careResources;
    resources.splice(0, resources.length, ...entries.map(resource => ({
      ...resource, sourceUrl: resource.url, url: resolveContactReferences(resource.url)
    })));
    refresh();
  }

  resourcesList.addEventListener("click", event => {
    const edit = event.target.closest("[data-edit-resource]");
    if (!edit || !resourceEditingEnabled) return;
    selected = catalog[Number(edit.dataset.editResource)];
    for (const name of ["title", "category", "stage", "note"]) {
      form.elements[name].value = selected[name] || "";
    }
    form.elements.link.value = selected.url;
    status.textContent = "";
    dialog.showModal();
  });

  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (save.disabled) event.preventDefault();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!selected || !resourceEditingEnabled || save.disabled) return;
    const original = selected;
    const currentCatalog = catalog;
    const url = form.elements.link.value.trim();
    const title = form.elements.title.value.trim();
    if (!title || !/^(https?:\/\/[^\s]+|\.\/resources\/forms\/[\w.-]+\.pdf|\{\{org:(website|advancecare)\}\})$/i.test(url)) {
      status.textContent = "Enter a title and a valid web link.";
      return;
    }

    save.disabled = cancel.disabled = true;
    status.textContent = "Saving…";
    try {
      const { data, error } = await client.from("dashboard_resources").update({
        title, url, category: form.elements.category.value,
        stage: form.elements.stage.value.trim(), note: form.elements.note.value.trim(),
        format: /\.pdf(?:[?#]|$)/i.test(url) ? "pdf" : "",
        revision: original.revision + 1
      }).eq("id", original.id).eq("revision", original.revision).select(fields).maybeSingle();
      if (catalog !== currentCatalog || !dialog.open) return;
      if (error || !data) {
        status.textContent = error ? "Could not save the resource. Try again." : "This resource changed. Reload the dashboard and try again.";
        return;
      }
      catalog[catalog.indexOf(original)] = data;
      dialog.close();
      showCatalog();
      resourcesList.querySelector(`[data-edit-resource="${catalog.indexOf(data)}"]`)?.focus();
      showToast("Resource saved.");
    } catch {
      if (dialog.open) status.textContent = "Could not save the resource. Try again.";
    } finally {
      save.disabled = cancel.disabled = false;
    }
  });

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await client.from("dashboard_resources").select(fields).order("id");
        return error || !data?.length ? null : data;
      } catch {
        return null;
      }
    },
    setCatalog(entries) {
      catalog = entries;
      showCatalog();
    },
    setRole(nextRole) {
      role = nextRole;
      if (!["manager", "owner"].includes(role) && dialog.open) dialog.close();
      refresh();
    }
  };
}
