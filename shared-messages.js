function installEditorModeSwitch(dialog, draft, preview) {
  const heading = dialog.querySelector(":scope > h3");
  const header = document.createElement("header");
  header.className = "editor-mode-heading";
  heading.before(header);
  header.append(heading);
  const controls = document.createElement("div");
  controls.className = "ds-segmented editor-mode-switch";
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "Editor view");
  header.append(controls);
  const buttons = ["Edit draft", "Preview as advisor"].map((label, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ds-icon-button";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.innerHTML = treatmentIcon(index ? "eye" : "pen");
    controls.append(button);
    return button;
  });
  const content = draft.parentElement;
  const scrollPositions = [0, 0];
  let mode = 0;

  function showPreview(active, reset = false) {
    if (reset) scrollPositions.fill(0);
    else scrollPositions[mode] = content.scrollTop;
    mode = Number(active);
    draft.hidden = active;
    preview.hidden = !active;
    content.scrollTop = scrollPositions[mode];
    buttons.forEach((button, index) => button.setAttribute("aria-pressed", String(Boolean(index) === active)));
  }
  buttons.forEach((button, index) => { button.onclick = () => showPreview(Boolean(index)); });
  return showPreview;
}

function createSharedTemplateEditor(client, kind) {
  const isVoicemail = kind === "voicemail";
  const panel = document.querySelector(isVoicemail ? "#shared-voicemails" : "#shared-messages");
  const tableName = isVoicemail ? "dashboard_shared_voicemails" : "dashboard_shared_messages";
  const overrides = isVoicemail ? sharedVoicemailOverrides : sharedMessageOverrides;
  const labelText = isVoicemail ? "voicemail script" : "message";
  const keyPrefix = isVoicemail ? "shared-voicemail-" : "shared-";
  const list = panel.querySelector("ul");
  const dialog = panel.querySelector("dialog");
  const form = dialog.querySelector("form");
  const { title, clinic, body } = form.elements;
  const preview = form.querySelector(".shared-message-preview");
  const previewPane = preview.closest("section");
  const draftPane = document.createElement("div");
  draftPane.className = "shared-template-draft";
  const draftFields = [...form.children].slice(0, [...form.children].indexOf(previewPane));
  const content = document.createElement("div");
  content.className = "shared-template-content";
  form.prepend(content);
  content.append(draftPane, previewPane);
  draftPane.append(...draftFields);
  const showPreview = installEditorModeSwitch(dialog, draftPane, previewPane);
  body.setAttribute("aria-label", body.closest("label").textContent.trim());
  body.id = tableName + "-body";
  const suggestions = document.createElement("div");
  suggestions.className = "message-mention-menu";
  suggestions.hidden = true;
  suggestions.innerHTML = `<div id="${body.id}-suggestions" role="listbox" aria-label="Template suggestions"></div>`;
  body.setAttribute("aria-controls", body.id + "-suggestions");
  body.setAttribute("aria-autocomplete", "list");
  const mirror = document.createElement("div");
  mirror.className = "message-mention-mirror";
  mirror.hidden = true;
  body.after(mirror, suggestions);
  attachTemplateMentions(form);
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const create = panel.querySelector("[data-new-shared-message]");
  const availability = panel.querySelector("[data-shared-message-availability]");
  const cancel = form.querySelector("[data-cancel-shared-message]");
  const columns = "message_key,title,body,clinic_id,revision,deleted";
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "ds-button";
  remove.textContent = "Delete template";
  cancel.after(remove);
  const confirm = document.createElement("dialog");
  confirm.className = "ds-dialog";
  confirm.setAttribute("aria-label", "Delete company template");
  confirm.innerHTML = `<h3>Delete company template?</h3><p data-impact></p>
    <div class="template-toolbar">
      <button class="ds-button" type="button" autofocus>Keep editing</button>
      <button class="ds-button" type="button">Delete template</button>
    </div>`;
  dialog.after(confirm);
  const [keepEditing, confirmDelete] = confirm.querySelectorAll("button");
  let selectedRow = null;
  let catalog = null;
  let role = null;
  let selectedKey;

  function refresh() {
    panel.hidden = !["manager", "owner"].includes(role);
    availability.hidden = Boolean(catalog);
    create.disabled = !catalog;
    list.hidden = !catalog;
    if (panel.hidden || !catalog) return;
    list.replaceChildren(...starterTemplates().filter(row => row.kind === kind).map(row => {
      const item = document.createElement("li");
      const label = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = row.title;
      const scope = document.createElement("small");
      scope.textContent = clinicLocations[row.clinic_id]?.name || "All clinics";
      label.append(title, scope);
      const edit = document.createElement("button");
      edit.className = "ds-button";
      edit.type = "button";
      edit.textContent = "Edit";
      edit.setAttribute("aria-label", `Edit shared ${labelText}: ${row.title}`);
      edit.addEventListener("click", () => openEditor(row));
      edit.dataset.messageKey = row.default_message_key;
      item.append(label, edit);
      return item;
    }));
  }

  function renderPreview() {
    const previewClinic = clinic.value || selectedLocationId;
    const clinicName = clinicLocations[previewClinic]?.name;
    const scope = clinic.value ? `Visible to advisors for ${clinicName}.` : "Visible to advisors for all clinics.";
    const example = clinicName ? `Example details for ${clinicName}.` : "Select a working clinic to preview its phone number.";
    form.querySelector("[data-preview-scope]").textContent = `${scope} ${example}`;
    form.querySelector("[data-preview-title]").textContent = title.value.trim() || "Untitled " + labelText;
    const text = messagePreviewText(isVoicemail ? voicemailWithStaffName(body.value) : body.value, previewClinic);
    if (isVoicemail && text) preview.innerHTML = formatVoicemailForDisplay(text);
    else preview.textContent = text
      .replace(patientMention, "Sam")
      .replace(appointmentMention, "Tuesday at 2:00 PM") || `Enter a ${labelText} to preview it.`;
  }

  function openEditor(row = null) {
    if (save.disabled) return;
    selectedRow = row;
    remove.hidden = !row;
    selectedKey = row?.default_message_key || keyPrefix + crypto.randomUUID();
    dialog.querySelector(".editor-mode-heading h3").textContent = `${row ? "Edit" : "New"} shared ${labelText}`;
    title.value = row?.title || "";
    clinic.replaceChildren(new Option("All clinics", ""), ...Object.entries(clinicLocations)
      .filter(([id, location]) => !location.archived || id === row?.clinic_id)
      .map(([id, location]) => new Option(location.name + (location.archived ? " (archived)" : ""), id)));
    clinic.value = row?.clinic_id || "";
    body.value = row?.body || "";
    status.textContent = "";
    renderPreview();
    showPreview(false, true);
    body.dispatchEvent(new Event("template-body-changed"));
    dialog.showModal();
    content.scrollTop = 0;
  }

  create.addEventListener("click", () => openEditor());
  form.addEventListener("input", renderPreview);
  save.addEventListener("click", () => {
    if (!form.checkValidity()) showPreview(false);
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (save.disabled) event.preventDefault();
  });

  remove.addEventListener("click", () => {
    const scope = clinicLocations[selectedRow.clinic_id]?.name || "all clinics";
    confirm.querySelector("[data-impact]").textContent =
      `“${selectedRow.title}” will be removed from company templates and advisor search for ${scope}.`;
    confirm.showModal();
  });
  keepEditing.addEventListener("click", () => confirm.close());
  confirm.addEventListener("close", () => { if (dialog.open) remove.focus(); });
  confirmDelete.addEventListener("click", () => {
    const { title, body, clinic_id } = selectedRow;
    confirm.close();
    void write({ title, body, clinic_id, deleted: true });
  });

  form.addEventListener("submit", event => {
    event.preventDefault();
    if (panel.hidden || save.disabled) return;
    const changes = { title: title.value.trim(), body: body.value.trim(), clinic_id: clinic.value || null };
    if (!changes.title || !changes.body) {
      status.textContent = `Enter a title and ${labelText}.`;
      return;
    }

    void write(changes);
  });

  async function write(changes) {
    if (panel.hidden || save.disabled) return;
    const deleted = Boolean(changes.deleted);
    const verb = deleted ? "delete" : "save";
    const currentCatalog = catalog;
    const key = selectedKey;
    const original = catalog.get(key);
    save.disabled = cancel.disabled = remove.disabled = true;
    status.textContent = deleted ? "Deleting…" : "Saving…";
    try {
      const table = client.from(tableName);
      const query = original
        ? table.update({ ...changes, revision: original.revision + 1 })
          .eq("message_key", key).eq("revision", original.revision)
        : table.insert({ message_key: key, ...changes });
      const { data, error } = await query.select(columns).maybeSingle();
      if (catalog !== currentCatalog) return;
      if (error || !data) {
        status.textContent = !data && (!error || error.code === "23505")
          ? `This ${labelText} changed. Reload the dashboard and try again.`
          : `Could not ${verb} the ${labelText}. Try again.`;
        return;
      }
      catalog.set(key, data);
      overrides.set(key, data);
      dialog.close();
      refresh();
      (list.querySelector(`[data-message-key="${CSS.escape(key)}"]`) || create).focus();
      document.dispatchEvent(new Event(`shared-${kind}-updated`));
      showToast(`Company ${labelText} ${deleted ? "deleted" : "saved"}.`);
    } catch {
      if (dialog.open) status.textContent = `Could not ${verb} the ${labelText}. Try again.`;
    } finally {
      save.disabled = cancel.disabled = remove.disabled = false;
    }
  }

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await client.from(tableName).select(columns);
        return error ? null : data;
      } catch {
        return null;
      }
    },
    setCatalog(rows) {
      catalog = rows && new Map(rows.map(row => [row.message_key, row]));
      overrides.clear();
      for (const [key, row] of catalog || []) {
        overrides.set(key, { title: row.title, body: row.body, clinic_id: row.clinic_id, deleted: row.deleted });
      }
      refresh();
    },
    setRole(nextRole) {
      role = nextRole;
      refresh();
      if (panel.hidden && confirm.open) confirm.close();
      if (panel.hidden && dialog.open) dialog.close();
    }
  };
}
