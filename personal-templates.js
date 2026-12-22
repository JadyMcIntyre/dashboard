/* Renue Wellness Dashboard
 * Original design and development by J Mc Intyre, 2026.
 * See AUTHORS.md for project attribution and release verification.
 */

const templateColumns = "id, kind, title, body, clinic_id, tag, default_message_key, removed_from_library, shared_with_staff, company_template";

const retiredStarterKeys = new Set(["chelsea-ivk-sale",
  ...Object.keys(clinicLocations).map((id) => "clinic-callback-" + id)
]);

function renderTemplateContactPreview(element, body) {
  element.dataset.templatePreview = body;
  element.textContent = messagePreviewText(body);
}

function refreshTemplatePreviews() {
  for (const preview of document.querySelectorAll("[data-template-preview]")) {
    renderTemplateContactPreview(preview, preview.dataset.templatePreview);
  }
}

document.addEventListener("workspace-clinic-change", refreshTemplatePreviews);
document.addEventListener("workspace-data-ready", refreshTemplatePreviews);

const sharedMessageOverrides = new Map();
const sharedVoicemailOverrides = new Map();

function voicemailTemplateKey(title) {
  return "voicemail-" + title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 85);
}

function starterTemplates() {
  return [
    ...messageTemplates.map((item) => ({
      kind: "message", title: item.subtitle, body: item.body,
      clinic_id: item.locationId || null,
      tag: item.category || (item.locationId ? "Clinic callback" : isAppointmentConfirmationTemplate(item) ? "Appointments" : "Follow-up"),
      default_message_key: item.key, note: item.note, ...sharedMessageOverrides.get(item.key)
    })),
    ...[...sharedMessageOverrides].filter(([key]) => key.startsWith("shared-")).map(([key, message]) => ({
      kind: "message", tag: "Follow-up", default_message_key: key, ...message
    })),
    ...voicemailScripts.map((item) => ({
      kind: "voicemail", title: item.title, body: item.body.replace(/\bKaylin\b/g, "@me"),
      clinic_id: null, tag: null,
      default_message_key: voicemailTemplateKey(item.title), ...sharedVoicemailOverrides.get(voicemailTemplateKey(item.title))
    })),
    ...[...sharedVoicemailOverrides].filter(([key]) => key.startsWith("shared-voicemail-")).map(([key, script]) => ({
      kind: "voicemail", tag: null, default_message_key: key, ...script
    }))
  ].filter(row => !row.deleted);
}

function templateEditorText(body) {
  return plainMessageText(body.replaceAll("{{staffName}}", "@me"), false)
    .replaceAll("{{org:website}}", "@renuesite").replaceAll("{{org:advancecare}}", "@advancecare");
}

function templateFields({ kind, title, body, clinic_id, tag }) {
  return { kind, title, body, clinic_id, tag };
}

function createPersonalTemplateEditors(client) {

  const editors = Array.from(document.querySelectorAll("[data-personal-templates]"), (panel) => {
    const kind = panel.dataset.personalTemplates;
    const form = panel.querySelector("form");
    const fields = form.querySelector("fieldset");
    const list = panel.querySelector("ul");
    const status = panel.querySelector(":scope > [role=status]");
    const editorStatus = form.querySelector("[data-editor-status]");
    const dialog = panel.querySelector("dialog");
    const selectButton = panel.querySelector("[data-select-templates]");
    const selectionBar = panel.querySelector(".template-selection");
    const selectAll = panel.querySelector("[data-select-all]");
    const deleteSelected = panel.querySelector("[data-delete-selected]");
    const selected = new Set();
    const rowKey = (row) => row.default_message_key || row.id;
    const refreshButton = panel.querySelector("[data-refresh-templates]");
    const newButton = panel.querySelector("[data-new-template]");
    let userId;
    let revision = 0;
    let editingRow;
    let canPublish = false;
    attachTemplateMentions(form);
    let rows = [];

    panel.closest(".template-settings").append(dialog);

    function editRow(row) {
      editingRow = row;
      refreshClinicOptions();
      form.elements.title.value = row.title;
      form.elements.body.value = templateEditorText(row.body);
      form.elements.clinic_id.value = row.clinic_id || "";
      form.elements.tag.value = row.tag || "";
      form.elements.body.dispatchEvent(new Event("template-body-changed"));
      form.querySelector("[type=submit]").textContent = "Save changes";
      dialog.querySelector("h4").textContent = "Edit template";
      editorStatus.textContent = "";
      dialog.showModal();
      form.elements.title.focus();
    }

    function resetForm() {
      editingRow = undefined;
      form.reset();
      form.querySelector("[type=submit]").textContent = "Add template";
    }

    function updateSelection() {
      const boxes = Array.from(list.querySelectorAll('input[type="checkbox"]'));
      selectAll.checked = boxes.length > 0 && selected.size === boxes.length;
      selectAll.indeterminate = selected.size > 0 && !selectAll.checked;
      selectAll.disabled = !boxes.length;
      deleteSelected.disabled = !selected.size;
      deleteSelected.textContent = selected.size ? `Delete selected (${selected.size})` : "Delete selected";
    }

    function setSelectionMode(active) {
      selectionBar.hidden = !active;
      selectButton.textContent = active ? "Done" : "Select";
      selectButton.setAttribute("aria-pressed", String(active));
      selected.clear();
      render();
    }

    function render() {
      list.replaceChildren();

      const available = rows.filter((row) => !row.removed_from_library);
      setActiveTemplates(kind, available);
      const availableKeys = new Set(available.map(rowKey));
      for (const key of selected) if (!availableKeys.has(key)) selected.delete(key);
      const tagOptions = document.querySelector("#template-tags");
      for (const { tag } of available) {
        if (tag && !Array.from(tagOptions.options).some((option) => option.value === tag)) tagOptions.append(new Option(tag, tag));
      }
      for (const row of available) {
        const item = document.createElement("li");
        item.className = "template-library-row";
        const preview = document.createElement("details");
        preview.className = "template-row-preview";
        const summary = document.createElement("summary");
        const title = document.createElement("strong");
        title.className = "template-row-title";
        title.textContent = row.title;
        const metadata = document.createElement("span");
        metadata.className = "template-row-metadata";
        const clinic = document.createElement("span");
        clinic.className = "template-row-clinic";
        clinic.textContent = row.clinic_id ? clinicLocations[row.clinic_id]?.name || row.clinic_id : "All clinics";
        metadata.append(clinic);
        if (row.tag) {
          const tag = document.createElement("span");
          tag.className = "template-row-tag";
          tag.textContent = row.tag;
          metadata.append(tag);
          item.dataset.templateTag = row.tag.toLowerCase();
        }
        summary.append(title, metadata);
        const reading = document.createElement("div");
        reading.className = "template-row-reading";
        const body = document.createElement("p");
        body.className = "plain-message";
        renderTemplateContactPreview(body, row.body);
        reading.append(body);
        preview.append(summary, reading);
        if (!selectionBar.hidden) {
          const checkbox = document.createElement("input");
          checkbox.type = "checkbox";
          checkbox.setAttribute("aria-label", "Select " + row.title);
          checkbox.checked = selected.has(rowKey(row));
          checkbox.addEventListener("change", () => {
            if (checkbox.checked) selected.add(rowKey(row));
            else selected.delete(rowKey(row));
            updateSelection();
          });
          item.append(checkbox);
        }
        item.append(preview);
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "button-secondary ds-icon-button template-icon-button template-actions-trigger";
        trigger.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>';
        trigger.setAttribute("aria-label", "Actions for " + row.title);
        const actions = document.createElement("div");
        actions.className = "template-row-actions";
        actions.popover = "auto";
        trigger.popoverTargetElement = actions;
        actions.addEventListener("beforetoggle", (event) => {
          if (event.newState !== "open") return;
          const rect = trigger.getBoundingClientRect();
          actions.style.right = Math.max(8, window.innerWidth - rect.right) + "px";
          const above = window.innerHeight - rect.bottom < 245 && rect.top > 245;
          actions.style.top = above ? "auto" : rect.bottom + 4 + "px";
          actions.style.bottom = above ? window.innerHeight - rect.top + 4 + "px" : "auto";
        });
        for (const [label, action] of Object.entries({
          ...(kind === "message" ? {
            Copy: async () => {
              const owner = userId;
              if (!await copyMessageTemplate({ key: rowKey(row), subtitle: row.title, body: row.body })) return;
              if (owner === userId) showToast("Template copied.");
            },
          } : {}),
          [row.shared_with_staff ? "Stop sharing" : "Share"]: async () => {
            if (!row.shared_with_staff && !window.confirm("Share this template with Renue staff? Check that it contains no patient information.")) return;
            await writeRow(row, { shared_with_staff: !row.shared_with_staff, company_template: false },
              row.shared_with_staff ? "Sharing stopped." : "Template shared.");
          },
          ...(canPublish && !row.company_template ? {
            "Publish to Community": async () => {
              if (!window.confirm("Publish this as a company template? Check that it contains no patient information.")) return;
              await writeRow(row, { shared_with_staff: true, company_template: true }, "Company template published.");
            }
          } : {}),
          Edit: () => editRow(row),
          Delete: async () => {
            if (!window.confirm("Delete this personal template?")) return;
            await removeRow(row);
          }
        })) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.addEventListener("click", async () => {
            if (!userId || fields.disabled) return;
            actions.hidePopover();
            try { await action(); } catch { showToast("Copy failed. Please try again."); }
          });
          actions.append(button);
        }
        if (selectionBar.hidden) item.append(trigger, actions);
        list.append(item);
      }
      updateSelection();
    }

    async function refresh() {
      if (!userId || fields.disabled) return;
      const request = revision;
      fields.disabled = true;
      refreshButton.disabled = true;
      status.textContent = "Loading your templates…";
      try {
        const { data, error } = await client.from("personal_templates")
          .select(templateColumns).eq("user_id", userId).eq("kind", kind).order("title");
        if (request !== revision) return;
        if (error) throw error;
        const starters = starterTemplates().filter((row) => row.kind === kind);
        const overrides = new Map(data.filter((row) => row.default_message_key).map((row) => [row.default_message_key, row]));
        rows = starters.map((row) => ({ ...row, ...overrides.get(row.default_message_key) }));
        const starterKeys = new Set(starters.map((row) => row.default_message_key));
        rows.push(...data.filter((row) => !starterKeys.has(row.default_message_key) && !retiredStarterKeys.has(row.default_message_key)
          && !(kind === "voicemail" ? sharedVoicemailOverrides : sharedMessageOverrides).get(row.default_message_key)?.deleted));
        render();
        status.textContent = rows.some((row) => !row.removed_from_library) ? "" : "You have no templates. Add one here or browse Community.";
      } catch {
        if (request === revision) status.textContent = "Could not load your templates. Try Refresh.";
      } finally {
        if (request === revision) {
          fields.disabled = false;
          refreshButton.disabled = false;
        }
      }
    }

    function writeRow(row, changes, message) {
      const table = client.from("personal_templates");
      const query = row?.id
        ? table.update(changes).eq("id", row.id).eq("user_id", userId)
        : table.insert({ ...templateFields(row || { kind }), ...changes, user_id: userId,
            default_message_key: row?.default_message_key || null });
      return save(query, row, false, message);
    }

    function removeRow(row) {
      if (row.default_message_key) {
        return writeRow(row, { removed_from_library: true, shared_with_staff: false, company_template: false }, "Template removed.");
      }
      return save(client.from("personal_templates").delete().eq("id", row.id).eq("user_id", userId), row, true, "Template deleted.");
    }

    async function save(query, previous, deleted, message) {
      const request = revision;
      fields.disabled = true;
      refreshButton.disabled = true;
      status.textContent = "Saving…";
      try {
        const { data, error } = await query.select(templateColumns).single();
        if (request !== revision) return;
        if (error || !data) throw error;
        const index = rows.indexOf(previous);
        if (deleted) rows.splice(index, 1);
        else if (index >= 0) rows[index] = { ...previous, ...data };
        else rows.push(data);
        render();
        if (message === "Template saved." || (editingRow && editingRow === previous)) resetForm();
        status.textContent = message;
        if (previous?.shared_with_staff || data.shared_with_staff) {
          document.dispatchEvent(new Event("shared-templates-updated"));
        }
        return true;
      } catch {
        if (request === revision) {
          status.textContent = "Could not save the change. Try again.";
          if (dialog.open) editorStatus.textContent = status.textContent;
        }
        return false;
      } finally {
        if (request === revision) {
          fields.disabled = false;
          refreshButton.disabled = false;
        }
      }
    }

    refreshButton.addEventListener("click", refresh);
    newButton.addEventListener("click", () => {
      if (!userId || fields.disabled) return;
      resetForm();
      dialog.querySelector("h4").textContent = "New template";
      editorStatus.textContent = "";
      dialog.showModal();
      form.elements.title.focus();
    });
    selectButton.addEventListener("click", () => setSelectionMode(selectionBar.hidden));
    selectAll.addEventListener("change", () => {
      selected.clear();
      if (selectAll.checked) {
        for (const row of rows) if (!row.removed_from_library) selected.add(rowKey(row));
      }
      for (const checkbox of list.querySelectorAll('input[type="checkbox"]')) checkbox.checked = selectAll.checked;
      updateSelection();
    });
    deleteSelected.addEventListener("click", async () => {
      if (!userId || fields.disabled || !selected.size) return;
      const targets = rows.filter((row) => selected.has(rowKey(row)));
      if (!window.confirm(`Delete ${targets.length} selected templates from your library?`)) return;
      const request = revision;
      let removed = 0;
      for (const row of targets) {
        if (request !== revision) return;
        if (await removeRow(row)) removed++;
      }
      if (request !== revision) return;
      if (removed === targets.length) setSelectionMode(false);
      status.textContent = removed === targets.length
        ? `${removed} templates removed.`
        : `${removed} templates removed. ${targets.length - removed} could not be removed. Try again.`;
    });
    document.addEventListener("personal-library-updated", refresh);
    document.addEventListener(`shared-${kind}-updated`, refresh);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      if (!fields.disabled) resetForm();
    });
    form.addEventListener("reset", () => {
      dialog.close();
      editingRow = undefined;
      refreshClinicOptions();
      editorStatus.textContent = "";
      form.querySelector("[type=submit]").textContent = "Add template";
      form.elements.body.dispatchEvent(new Event("template-body-changed"));
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!userId || fields.disabled) return;
      const title = form.elements.title.value.trim();
      const body = form.elements.body.value.trim();
      if (!title || !body) {
        editorStatus.textContent = "Enter a title and template text.";
        return;
      }
      await writeRow(editingRow, { kind, title, body,
        clinic_id: form.elements.clinic_id.value || null,
        tag: form.elements.tag.value.trim() || null
      }, "Template saved.");
    });

    function refreshClinicOptions() {
      const current = editingRow?.clinic_id || form.elements.clinic_id.value;
      form.elements.clinic_id.replaceChildren(new Option("All clinics", ""),
        ...Object.entries(clinicLocations)
          .filter(([id, clinic]) => !clinic.archived || id === current)
          .map(([id, clinic]) => new Option(clinic.name + (clinic.archived ? " (archived)" : ""), id)));
      form.elements.clinic_id.value = current || "";
    }

    document.addEventListener("workspace-data-ready", refreshClinicOptions);

    function setOwner(owner, role) {
      ++revision;
      userId = owner;
      canPublish = role === "manager" || role === "owner";
      refreshClinicOptions();
      rows = [];
      resetForm();
      setSelectionMode(false);
      fields.disabled = !owner;
      refreshButton.disabled = !owner;
      status.textContent = "";
      if (owner) void refresh();
    }

    function manageSharedTemplate(id, action) {
      const row = rows.find((item) => item.id === id && item.shared_with_staff && !item.removed_from_library);
      if (!userId || fields.disabled || !row) {
        showToast("Your template is unavailable. Try refreshing your library.");
        return;
      }
      if (action === "edit") {
        editRow(row);
        return;
      }
      return writeRow(row, { shared_with_staff: false, company_template: false }, "Sharing stopped.")
        .then((saved) => showToast(saved ? "Sharing stopped." : "Could not stop sharing. Try again."));
    }

    return { kind, setOwner, manageSharedTemplate };
  });
  const tagOptions = document.querySelector("#template-tags");
  const standardTags = Array.from(tagOptions.options, (option) => option.value);
  return {
    setOwner(owner, role) {
      tagOptions.replaceChildren(...standardTags.map((tag) => new Option(tag, tag)));
      editors.forEach((editor) => editor.setOwner(owner, role));
    },
    manageSharedTemplate(template, action) {
      return editors.find((editor) => editor.kind === template.kind)?.manageSharedTemplate(template.id, action);
    }
  };
}

function attachTemplateMentions(form) {
  const input = form.elements.body;
    const menu = form.querySelector(".message-mention-menu");
    const options = form.querySelector("[role=listbox]");
    const mirror = form.querySelector(".message-mention-mirror");
    function getSuggestions() {
      return [
      { label: "My name", keyword: "me", value: "@me", detail: "Uses the signed-in staff name" },
      { label: "Patient name", keyword: "patient", value: "@patient", detail: "Fill in when copying" },
      { label: "Appointment date & time", keyword: "appointment", value: "@appointment", detail: "Fill in when copying" },
      { label: "Renue website", keyword: "renuesite", value: "@renuesite", detail: organizationContacts?.website_url || "" },
      { label: "Clinic number", keyword: "clinic number", value: "@clinic number",
        detail: selectedClinicPhone() || "Uses the clinic selected at the top" }
    ];
    }
    let mentionStart = 0;
    let matches = [];
    let activeSuggestion = 0;

    function syncHighlight() {
      const pattern = /(?<![\w@.+-])@(me|patient|appointment|renuesite|advancecare|clinic[ -]number|(?:NY|NJ|FL|CHELSEA)-number)(?![\w@-])/gi;
      const fragments = document.createDocumentFragment();
      let offset = 0;
      for (const match of input.value.matchAll(pattern)) {
        fragments.append(input.value.slice(offset, match.index));
        const token = document.createElement("mark");
        token.textContent = match[0];
        fragments.append(token);
        offset = match.index + match[0].length;
      }
      fragments.append(input.value.slice(offset) + "\n");
      mirror.replaceChildren(fragments);
      mirror.scrollTop = input.scrollTop;
    }

    function renderSuggestions() {
      menu.hidden = matches.length === 0;
      options.replaceChildren();
      input.removeAttribute("aria-activedescendant");
      matches.forEach((suggestion, index) => {
        const row = document.createElement("div");
        row.id = input.id + "-option-" + index;
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(index === activeSuggestion));
        const label = document.createElement("strong");
        const detail = document.createElement("span");
        label.textContent = suggestion.label;
        detail.textContent = suggestion.detail;
        row.append(label, detail);
        row.addEventListener("pointerdown", (event) => event.preventDefault());
        row.addEventListener("click", () => insertSuggestion(suggestion));
        options.append(row);
        if (index === activeSuggestion) input.setAttribute("aria-activedescendant", row.id);
      });
      const active = options.children[activeSuggestion];
      if (active && menu.closest(".shared-template-content")) {
        active.scrollIntoView({ block: "nearest" });
        return;
      }
      if (active && active.offsetTop + active.offsetHeight > options.scrollTop + options.clientHeight) {
        options.scrollTop = active.offsetTop + active.offsetHeight - options.clientHeight;
      } else if (active && active.offsetTop < options.scrollTop) {
        options.scrollTop = active.offsetTop;
      }
    }

    function updateSuggestions() {
      syncHighlight();
      const beforeCaret = input.value.slice(0, input.selectionStart);
      const match = input.selectionStart === input.selectionEnd
        ? beforeCaret.match(/(?:^|[^\w@.+-])@([a-z]*(?: [a-z]*)?)$/i)
        : null;
      const query = match?.[1].toLowerCase();
      mentionStart = match ? beforeCaret.length - match[1].length - 1 : 0;
      matches = match ? getSuggestions().filter(({ keyword, label }) =>
        [keyword, label, ...(keyword === "renuesite" ? ["site", "web", "website"] : [])]
          .some((term) => term.toLowerCase().split(/\s+/).some((word) => word.startsWith(query)) || term.toLowerCase().startsWith(query))
      ).slice(0, 7) : [];
      activeSuggestion = 0;
      renderSuggestions();
    }

    function dismissSuggestions() {
      matches = [];
      renderSuggestions();
    }

    function insertSuggestion(suggestion) {
      input.setRangeText(suggestion.value, mentionStart, input.selectionEnd, "end");
      syncHighlight();
      dismissSuggestions();
      input.focus();
      input.dispatchEvent(new Event("input", { bubbles: true }));
      dismissSuggestions();
    }

    input.addEventListener("focus", syncHighlight);
    input.addEventListener("template-body-changed", syncHighlight);
    syncHighlight();
    input.addEventListener("input", updateSuggestions);
    input.addEventListener("click", updateSuggestions);
    input.addEventListener("scroll", () => { mirror.scrollTop = input.scrollTop; });
    input.addEventListener("blur", dismissSuggestions);
    input.addEventListener("keyup", (event) => {
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) updateSuggestions();
    });
    input.addEventListener("keydown", (event) => {
      if (!matches.length || event.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        dismissSuggestions();
      } else if (event.key === "Enter") {
        event.preventDefault();
        insertSuggestion(matches[activeSuggestion]);
      } else if (["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        activeSuggestion = (activeSuggestion + step + matches.length) % matches.length;
        renderSuggestions();
      }
    });

}

function createTemplateCommunity(client, manageSharedTemplate) {
  const list = document.querySelector("#community-template-list");
  const status = document.querySelector("#community-template-status");
  const filter = document.querySelector("#community-template-kind");
  const pane = list.closest("[data-template-pane]");
  const refreshButton = document.querySelector("#community-template-refresh");
  let owner = null;
  let revision = 0;
  let activeLibrary = null;
  const tab = document.querySelector('[data-template-tab="community"]');
  const heading = pane.querySelector("h3");
  const description = pane.querySelector(".template-card-heading p");

  function updateView() {
    const manager = workspaceShell.dataset.mode === "manager";
    tab.textContent = manager ? "Advisor contributions" : "Community";
    heading.textContent = manager ? "Advisor contributions" : "Template library";
    description.textContent = manager ? "Browse templates shared by staff." : "Find company defaults and templates shared by Renue staff.";
    if (!pane.hidden) void refresh();
  }

  document.addEventListener("workspace-mode-change", updateView);

  async function refresh() {
    const request = ++revision;
    list.replaceChildren();
    if (!owner) {
      status.textContent = "";
      return;
    }
    status.textContent = "Loading templates…";
    try {
      let query = client.from("personal_templates").select("id, user_id, kind, title, body, clinic_id, tag, company_template, shared_by, default_message_key")
        .eq("shared_with_staff", true).eq("removed_from_library", false).order("title");
      if (filter.value !== "all") query = query.eq("kind", filter.value);
      const [shared, personal] = await Promise.all([
        query,
        client.from("personal_templates").select("default_message_key, removed_from_library")
          .eq("user_id", owner).not("default_message_key", "is", null)
      ]);
      if (request !== revision) return;
      if (shared.error || personal.error) throw shared.error || personal.error;
      const removedKeys = new Set(personal.data.filter((row) => row.removed_from_library).map((row) => row.default_message_key));
      const starters = starterTemplates().filter((row) => filter.value === "all" || filter.value === row.kind);
      const sharedTemplates = shared.data
        .filter((row) => !retiredStarterKeys.has(row.default_message_key))
        .map((row) => ({ ...row, default_message_key: null }));
      const manager = workspaceShell.dataset.mode === "manager";
      const libraries = new Map();
      if (!manager) libraries.set("company", { name: "Company default", templates: [...starters] });
      const mine = sharedTemplates.filter((template) => template.user_id === owner && (!manager || !template.company_template));
      if (mine.length) libraries.set("mine", { name: "Shared by me", templates: mine });
      for (const template of sharedTemplates) {
        if (manager && template.company_template) continue;
        if (template.user_id === owner && !template.company_template) continue;
        const key = template.company_template ? "company" : template.user_id;
        if (!libraries.has(key)) libraries.set(key, { name: template.shared_by || "Renue staff", templates: [] });
        libraries.get(key).templates.push(template);
      }
      if (!libraries.has(activeLibrary)) activeLibrary = null;

      const renderLibrary = (focus = false) => {
        list.replaceChildren();
        status.textContent = libraries.size ? "" : "No staff contributions to show.";
        if (!activeLibrary) {
          const grid = document.createElement("div");
          grid.className = "community-library-grid";
          for (const [key, library] of libraries) {
            const card = document.createElement("button");
            card.type = "button";
            card.className = "community-library-card";
            const name = document.createElement("strong");
            name.textContent = library.name;
            const count = document.createElement("small");
            count.textContent = `${library.templates.length} ${library.templates.length === 1 ? "template" : "templates"}`;
            card.append(name, count);
            card.addEventListener("click", () => {
              activeLibrary = key;
              renderLibrary(true);
            });
            grid.append(card);
          }
          list.append(grid);
          if (focus) grid.querySelector("button")?.focus();
          return;
        }

        const library = libraries.get(activeLibrary);
        const header = document.createElement("div");
        header.className = "community-library-heading";
        const back = document.createElement("button");
        back.type = "button";
        back.className = "button-secondary";
        back.textContent = "← All libraries";
        back.addEventListener("click", () => {
          const index = Array.from(libraries.keys()).indexOf(activeLibrary);
          activeLibrary = null;
          renderLibrary();
          list.querySelectorAll(".community-library-card")[index]?.focus();
        });
        const title = document.createElement("h4");
        title.textContent = library.name;
        header.append(back, title);
        list.append(header);
        if (focus) back.focus();
        if (!library.templates.length) status.textContent = "No templates of this type.";
        for (const template of library.templates) {
          const card = document.createElement("details");
          card.className = "script-reading community-template";
          const heading = document.createElement("summary");
          heading.textContent = template.title;
          const kind = document.createElement("p");
          kind.textContent = [template.kind === "message" ? "Message" : "Voicemail script", template.clinic_id ? clinicLocations[template.clinic_id]?.name : "All clinics", template.tag].filter(Boolean).join(" · ");
          const preview = document.createElement("p");
          preview.className = "plain-message";
          renderTemplateContactPreview(preview, template.body);
          card.append(heading, kind, preview);
          if (template.user_id === owner) {
            const actions = document.createElement("div");
            actions.className = "template-toolbar";
            for (const [action, label] of [["edit", "Edit"], ["stop", "Stop sharing"]]) {
              const button = document.createElement("button");
              button.type = "button";
              button.className = "button-secondary";
              button.textContent = label;
              button.addEventListener("click", async () => {
                if (request !== revision || template.user_id !== owner) return;
                button.disabled = true;
                try { await manageSharedTemplate(template, action); }
                finally { button.disabled = false; }
              });
              actions.append(button);
            }
            card.append(actions);
            list.append(card);
            continue;
          }
          const copy = document.createElement("button");
          copy.type = "button";
          copy.className = "button-secondary";
          const starterKey = template.default_message_key;
          copy.disabled = Boolean(starterKey && !removedKeys.has(starterKey));
          copy.textContent = copy.disabled ? "In my templates" : starterKey ? "Restore to my templates" : "Copy to my templates";
          copy.addEventListener("click", async () => {
            if (request !== revision || copy.disabled) return;
            const recipient = owner;
            copy.disabled = true;
            try {
              const table = client.from("personal_templates");
              const values = templateFields(template);
              const request = starterKey
                ? table.update({ ...values, removed_from_library: false })
                    .eq("user_id", recipient).eq("default_message_key", starterKey).eq("removed_from_library", true)
                : table.insert({ ...values, user_id: recipient });
              const { error: copyError } = await request.select("id").single();
              if (recipient !== owner) return;
              if (copyError) throw copyError;
              if (starterKey) removedKeys.delete(starterKey);
              copy.textContent = "Copied to my templates";
              document.dispatchEvent(new Event("personal-library-updated"));
              showToast("Template copied to your private library.");
            } catch {
              if (recipient === owner) {
                copy.disabled = false;
                showToast("Could not copy the template. Try again.");
              }
            }
          });
          card.append(copy);
          list.append(card);
        }
      };
      renderLibrary();
    } catch {
      if (request === revision) status.textContent = "Could not load shared templates. Try Refresh.";
    }
  }

  for (const event of ["shared-templates-updated", "shared-message-updated", "shared-voicemail-updated"]) {
    document.addEventListener(event, () => { if (!pane.hidden) void refresh(); });
  }
  filter.addEventListener("change", refresh);
  refreshButton.addEventListener("click", refresh);
  document.querySelectorAll("[data-template-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      const selected = tab.dataset.templateTab;
      document.querySelectorAll("[data-template-tab]").forEach((button) => {
        button.setAttribute("aria-pressed", String(button === tab));
      });
      document.querySelectorAll("[data-template-pane]").forEach((pane) => {
        pane.hidden = pane.dataset.templatePane !== selected;
      });
      if (selected === "community") void refresh();
    });
  });

  return (userId) => {
    if (owner !== userId) activeLibrary = null;
    owner = userId;
    ++revision;
    list.replaceChildren();
    status.textContent = "";
    if (owner && !pane.hidden) void refresh();
  };
}

