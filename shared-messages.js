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
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const create = panel.querySelector("[data-new-shared-message]");
  const availability = panel.querySelector("[data-shared-message-availability]");
  const cancel = form.querySelector("[data-cancel-shared-message]");
  const columns = "message_key,title,body,clinic_id,revision";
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
    selectedKey = row?.default_message_key || keyPrefix + crypto.randomUUID();
    dialog.querySelector(":scope > h3").textContent = `${row ? "Edit" : "New"} shared ${labelText}`;
    title.value = row?.title || "";
    clinic.replaceChildren(new Option("All clinics", ""), ...Object.entries(clinicLocations)
      .filter(([id, location]) => !location.archived || id === row?.clinic_id)
      .map(([id, location]) => new Option(location.name + (location.archived ? " (archived)" : ""), id)));
    clinic.value = row?.clinic_id || "";
    body.value = row?.body || "";
    status.textContent = "";
    renderPreview();
    dialog.showModal();
  }

  create.addEventListener("click", () => openEditor());
  form.addEventListener("input", renderPreview);
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (save.disabled) event.preventDefault();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (panel.hidden || save.disabled) return;
    const changes = { title: title.value.trim(), body: body.value.trim(), clinic_id: clinic.value || null };
    if (!changes.title || !changes.body) {
      status.textContent = `Enter a title and ${labelText}.`;
      return;
    }

    const currentCatalog = catalog;
    const key = selectedKey;
    const original = catalog.get(key);
    save.disabled = cancel.disabled = true;
    status.textContent = "Saving…";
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
          : `Could not save the ${labelText}. Try again.`;
        return;
      }
      catalog.set(key, data);
      overrides.set(key, changes);
      dialog.close();
      refresh();
      list.querySelector(`[data-message-key="${CSS.escape(key)}"]`)?.focus();
      document.dispatchEvent(new Event(`shared-${kind}-updated`));
      showToast(isVoicemail ? "Shared voicemail script saved." : "Shared message saved.");
    } catch {
      if (dialog.open) status.textContent = `Could not save the ${labelText}. Try again.`;
    } finally {
      save.disabled = cancel.disabled = false;
    }
  });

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
        overrides.set(key, { title: row.title, body: row.body, clinic_id: row.clinic_id });
      }
      refresh();
    },
    setRole(nextRole) {
      role = nextRole;
      refresh();
      if (panel.hidden && dialog.open) dialog.close();
    }
  };
}
