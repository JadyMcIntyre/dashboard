function createGuidanceEditor(client, table, cards) {
  const dialog = document.createElement("dialog");
  dialog.className = "ds-dialog";
  dialog.dataset.guidanceEditor = table;
  dialog.setAttribute("aria-labelledby", table);
  dialog.innerHTML = `<form>
    <h3 id="${table}"></h3>
    <div class="view-description" data-guidance-settings hidden><a class="ds-button" target="_blank" rel="noopener"></a></div>
    <fieldset></fieldset>
    <p role="status"></p>
    <div class="template-toolbar">
      <button class="ds-button" data-variant="primary" type="submit">Save guidance</button>
      <button class="ds-button" type="button">Cancel</button>
    </div>
  </form>`;
  document.body.append(dialog);
  const form = dialog.querySelector("form");
  const settings = form.querySelector("[data-guidance-settings]");
  const fields = form.querySelector("fieldset");
  const financing = table === "dashboard_financing";
  if (financing) {
    const link = settings.querySelector("a");
    const section = document.createElement("section");
    section.className = "financing-editor-settings";
    const heading = document.createElement("h4");
    heading.textContent = "Application link";
    settings.replaceChildren(section);
    section.append(heading, link);
    fields.after(settings);
  }
  const status = form.querySelector("[role=status]");
  const cancel = form.querySelector('[type="button"]');
  const save = form.querySelector('[type="submit"]');
  let catalog;
  let role;
  let selection;

  function close() {
    selection = null;
    dialog.close();
    fields.disabled = save.disabled = cancel.disabled = false;
  }

  cancel.onclick = close;
  dialog.oncancel = event => {
    event.preventDefault();
    if (!save.disabled) close();
  };

  for (const card of cards) {
    card.defaults = card.nodes.map(node => node.textContent.trim());
    const edit = document.createElement("button");
    edit.className = "ds-button";
    edit.type = "button";
    edit.hidden = true;
    edit.textContent = "Edit " + card.title;
    card.host.append(edit);
    card.edit = edit;
    edit.onclick = () => {
      selection = { card, row: catalog.find(row => row.card === card.key) };
      dialog.querySelector("h3").textContent = edit.textContent;
      settings.hidden = !card.settings;
      if (card.settings) configureManagerSettingsLink(settings.querySelector("a"), ...card.settings);
      status.textContent = "";
      fields.replaceChildren(...card.nodes.map((node, index) => {
        const label = document.createElement("label");
        label.className = "field";
        label.textContent = card.labels[index];
        const input = document.createElement("textarea");
        input.className = "ds-input";
        input.required = true;
        input.autofocus = index === 0;
        input.maxLength = 1000;
        input.rows = 3;
        input.value = node.textContent.trim();
        label.append(input);
        return label;
      }));
      if (financing) {
        const legend = document.createElement("legend");
        legend.textContent = "Guidance shown to advisors";
        fields.prepend(legend);
      }
      dialog.showModal();
    };
  }

  function refresh() {
    close();
    for (const card of cards) {
      card.edit.hidden = !catalog || !["manager", "owner"].includes(role);
      const values = catalog?.find(row => row.card === card.key)?.paragraphs || card.defaults;
      card.nodes.forEach((node, index) => { node.textContent = (node.nodeType === Node.TEXT_NODE ? " " : "") + values[index]; });
    }
    document.dispatchEvent(new Event("workspace-data-ready"));
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (!selection || save.disabled) return;
    const request = selection;
    const { card, row } = request;
    const paragraphs = Array.from(fields.querySelectorAll("textarea"), input => input.value.trim());
    if (paragraphs.some(value => !value || value.length > 1000)) {
      status.textContent = "Enter 1–1000 characters in each field.";
      return;
    }
    fields.disabled = save.disabled = cancel.disabled = true;
    status.textContent = "Saving…";
    try {
      const query = row
        ? client.from(table).update({ paragraphs, revision: row.revision + 1 })
            .eq("card", card.key).eq("revision", row.revision)
        : client.from(table).insert({ card: card.key, paragraphs });
      const { data, error } = await query.select("*").maybeSingle();
      if (selection !== request) return;
      if (!data || error) {
        status.textContent = !error || error.code === "23505"
          ? "Guidance changed. Reload and try again." : "Could not save guidance. Try again.";
        return;
      }
      catalog = [...catalog.filter(item => item.card !== card.key), data];
      refresh();
      showToast("Guidance saved.");
    } catch {
      if (selection === request) status.textContent = "Could not save guidance. Try again.";
    } finally {
      if (selection === request) fields.disabled = save.disabled = cancel.disabled = false;
    }
  };

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await client.from(table).select("*");
        return error ? null : data;
      } catch {
        return null;
      }
    },
    setCatalog(value) { catalog = value; refresh(); },
    setRole(value) { role = value; refresh(); }
  };
}

function createFinancingEditor(client) {
  renderFinancingOptions();
  const keys = ["carecredit", "advancecare", "hsa", "fsa"];
  const settings = {
    carecredit: ["carecredit_url", "Open CareCredit link settings for all clinics"],
    advancecare: ["advance_care_url", "Open Advance Care link settings for all clinics"]
  };
  const cards = Array.from(financingContentContainer.querySelectorAll("article"), (host, index) => {
    const paragraphs = Array.from(host.querySelectorAll("p"));
    return {
      key: keys[index], host, title: host.querySelector("h3").textContent,
      settings: settings[keys[index]],
      labels: paragraphs.map(p => p.querySelector("strong").textContent.slice(0, -1)),
      nodes: paragraphs.map(p => p.lastChild)
    };
  });
  return createGuidanceEditor(client, "dashboard_financing", cards);
}

function createTravelEditor(client) {
  const policy = document.querySelector(".transport-policy");
  const cards = [{
    key: "policy", title: "transport policy", host: document.querySelector(".travel-panel .section-heading"),
    labels: ["Introduction", "Safety notice", "Instructions"],
    nodes: [document.querySelector(".travel-description"), policy.querySelector("strong"), policy.lastChild]
  }];
  for (const [key, selector] of [["access", "#transport-support-title"], ["mass", "#mass-transport-title"]]) {
    const heading = document.querySelector(selector);
    const host = heading.closest("aside").querySelector(".transport-support-details");
    cards.push({
      key, host, title: heading.textContent,
      settings: key === "access"
        ? ["access_a_ride_url", "Open Access-A-Ride link and phone settings for all clinics"]
        : null,
      labels: ["Coverage", "Eligibility", "Booking instructions"],
      nodes: [heading.parentElement.querySelector(".transport-area"), ...host.querySelectorAll("p")]
    });
  }
  const legacy = createGuidanceEditor(client, "dashboard_travel", cards);
  const entries = createTransportEntriesEditor(client);
  return {
    fetchCatalog: () => Promise.all([legacy.fetchCatalog(), entries.fetchCatalog()]),
    setCatalog(value) {
      const [cards, rows] = value || [null, null];
      legacy.setCatalog(cards);
      entries.setCatalog(rows);
    },
    setRole(role) {
      legacy.setRole(role);
      entries.setRole(role);
    }
  };
}

function createTransportEntriesEditor(client) {
  const root = document.querySelector("#transport-entries");
  const actions = document.querySelector("#transport-entry-actions");
  const add = actions.querySelector("[data-add-transport]");
  const availability = actions.querySelector("[role=status]");
  const dialog = document.querySelector("#transport-entry-editor");
  const form = dialog.querySelector("form");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-transport]");
  const status = form.querySelector("[role=status]");
  const fields = ["title", "coverage", "booking"];
  const table = () => client.from("dashboard_transport_entries");
  let catalog = null;
  let role;
  let selection;

  function canEdit() { return catalog && ["manager", "owner"].includes(role); }

  function open(row = null) {
    if (!canEdit() || save.disabled) return;
    selection = { row };
    dialog.querySelector("h3").textContent = row ? "Edit " + row.title : "Add transport entry";
    fields.forEach(key => { form.elements[key].value = row?.[key] || ""; });
    status.textContent = "";
    dialog.showModal();
  }

  function render() {
    const manager = ["manager", "owner"].includes(role);
    actions.hidden = !manager;
    add.hidden = !canEdit();
    availability.textContent = manager && !catalog ? "Could not load additional transport entries. Reload to try again." : "";
    root.innerHTML = (catalog || []).map(row => `<article class="transport-support ds-card">
      <h3>${escapeHtml(row.title)}</h3>
      <div class="transport-support-details"><p>${escapeHtml(row.coverage)}</p><p>${escapeHtml(row.booking)}</p>
        ${canEdit() ? `<button class="ds-button" type="button" data-transport-entry="${escapeHtml(row.id)}"
          aria-label="Edit ${escapeHtml(row.title)}">Edit</button>` : ""}
      </div></article>`).join("");
  }

  function busy(value) {
    save.disabled = cancel.disabled = value;
    fields.forEach(key => { form.elements[key].readOnly = value; });
  }

  add.onclick = () => open();
  root.onclick = event => {
    const trigger = event.target.closest("[data-transport-entry]");
    if (trigger && canEdit()) open(catalog.find(row => row.id === trigger.dataset.transportEntry));
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (save.disabled) event.preventDefault(); };

  form.onsubmit = async event => {
    event.preventDefault();
    if (!canEdit() || save.disabled) return;
    const request = selection;
    const changes = Object.fromEntries(fields.map(key => [key, form.elements[key].value.trim()]));
    if (Object.values(changes).some(value => !value)) {
      status.textContent = "Complete each field before saving.";
      return;
    }
    busy(true);
    status.textContent = "Saving…";
    try {
      const row = request.row;
      const query = row
        ? table().update({ ...changes, revision: row.revision + 1 }).eq("id", row.id).eq("revision", row.revision)
        : table().insert(changes);
      const { data, error } = await query.select("*").maybeSingle();
      if (request !== selection) return;
      if (error) throw error;
      if (!data) {
        status.textContent = "This entry changed. Reload and try again.";
        return;
      }
      catalog = row ? catalog.map(item => item.id === row.id ? data : item) : [...catalog, data];
      dialog.close();
      render();
      root.querySelector(`[data-transport-entry="${CSS.escape(data.id)}"]`)?.focus();
      showToast("Transport entry saved.");
    } catch {
      if (request === selection) status.textContent = "Could not save the transport entry. Try again.";
    } finally {
      if (request === selection) busy(false);
    }
  };

  function resetEditor() {
    selection = null;
    dialog.close();
    busy(false);
  }

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await table().select("*").order("created_at").order("id");
        return error ? null : data;
      } catch {
        return null;
      }
    },
    setCatalog(rows) { resetEditor(); catalog = rows; render(); },
    setRole(value) {
      role = value;
      if (!canEdit()) resetEditor();
      render();
    }
  };
}
