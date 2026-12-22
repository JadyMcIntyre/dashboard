function guidanceWebsite(value) {
  if (!/^https?:\/\/[^\s]+$/i.test(value || "")) return "";
  try {
    const url = new URL(value);
    return url.hostname && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

const guidanceEmail = value => /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value || "") ? value : "";
const guidancePhone = value => /^\+?[\d(). -]{5,40}$/.test(value || "") && (value.match(/\d/g) || []).length >= 5
    ? value.replace(/[^+\d]/g, "") : "";
const guidanceLink = (href, label) => href ? `<a class="ds-button" href="${escapeHtml(href)}" target="_blank" rel="noopener">${label}</a>` : "";

function validGuidanceContacts({ website, email, phone }) {
  return (!website || guidanceWebsite(website)) && (!email || guidanceEmail(email)) && (!phone || guidancePhone(phone));
}

function guidanceContactLinks(row, financing) {
  const links = [
    guidanceLink(guidanceWebsite(row.website), financing ? "Open application" : "Website"),
    guidanceEmail(row.email) && guidanceLink("mailto:" + encodeURIComponent(row.email).replace("%40", "@"), "Email"),
    guidancePhone(row.phone) && guidanceLink("tel:" + guidancePhone(row.phone), "Call")
  ].filter(Boolean);
  return links.length ? `<div class="transport-links" data-guidance-links>${links.join("")}</div>` : "";
}

function createGuidanceEditor(client, table, cards) {
  const dialog = document.createElement("dialog");
  dialog.className = "ds-dialog";
  dialog.dataset.guidanceEditor = table;
  dialog.setAttribute("aria-labelledby", table);
  dialog.innerHTML = `<form>
    <h3 id="${table}"></h3>
    <fieldset data-guidance-settings hidden></fieldset>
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
  const fields = form.querySelector("fieldset:not([data-guidance-settings])");
  const financing = table === "dashboard_financing";
  settings.className = "guidance-contact-group";
  fields.after(settings);
  const status = form.querySelector("[role=status]");
  const cancel = form.querySelector('[type="button"]');
  const save = form.querySelector('[type="submit"]');
  let catalog;
  let role;
  let selection;

  function close() {
    selection = null;
    dialog.close();
    settings.disabled = fields.disabled = save.disabled = cancel.disabled = false;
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
    const label = "Edit " + card.title;
    edit.textContent = label;
    if (financing) {
      edit.className = "ds-icon-button";
      edit.setAttribute("aria-label", label);
      edit.innerHTML = treatmentIcon("pen");
    }
    (financing ? card.host.querySelector(".financing-option-heading") || card.host : card.host).append(edit);
    card.edit = edit;
    edit.onclick = () => {
      const row = catalog.find(row => row.card === card.key);
      const previous = Object.fromEntries(Object.values(card.shared || {}).map(key => [key, organizationContacts?.[key] ?? ""]));
      selection = { card, row, previous };
      dialog.querySelector("h3").textContent = label;
      settings.hidden = !card.contacts;
      settings.replaceChildren();
      if (card.contacts) {
        const legend = document.createElement("legend");
        legend.textContent = financing ? "Application link (optional)" : "Contact details (optional)";
        settings.append(legend);
        for (const key of card.contacts) {
          const label = document.createElement("label");
          label.className = "ds-field";
          label.textContent = { website: financing ? "Application URL" : "Website", email: "Email", phone: "Telephone or mobile" }[key];
          const input = document.createElement("input");
          input.className = "ds-input";
          input.name = key;
          input.type = { website: "url", email: "email", phone: "tel" }[key];
          input.maxLength = { website: 1000, email: 254, phone: 40 }[key];
          input.value = card.shared?.[key] ? previous[card.shared[key]] : row?.[key] || "";
          label.append(input);
          settings.append(label);
        }
      }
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
      const copy = card.host.querySelector("[data-copy-financing]");
      const values = catalog?.find(row => row.card === card.key)?.paragraphs || card.defaults;
      card.nodes.forEach((node, index) => { node.textContent = (node.nodeType === Node.TEXT_NODE ? " " : "") + values[index]; });
      const manager = ["manager", "owner"].includes(role);
      const source = catalog?.find(row => row.card === card.key);
      if (copy) copy.hidden = manager || !guidanceWebsite(organizationContacts?.[card.shared?.website]);
      card.host.querySelector("[data-guidance-links]")?.remove();
      if (source && card.contacts && !card.shared) {
        card.host.insertAdjacentHTML("beforeend", guidanceContactLinks(source, financing));
      }
    }
    document.dispatchEvent(new Event("workspace-data-ready"));
  }

  form.onsubmit = async event => {
    event.preventDefault();
    if (!selection || save.disabled) return;
    const request = selection;
    const { card, row, previous } = request;
    const paragraphs = Array.from(fields.querySelectorAll("textarea"), input => input.value.trim());
    if (paragraphs.some(value => !value || value.length > 1000)) {
      status.textContent = "Enter 1–1000 characters in each field.";
      return;
    }
    const contacts = Object.fromEntries((card.contacts || []).map(key => [key, form.elements[key].value.trim()]));
    if (!validGuidanceContacts(contacts)) {
      status.textContent = "Enter a valid HTTP(S) address, email or telephone number.";
      return;
    }
    const details = Object.fromEntries(Object.entries(card.shared || {}).map(([field, key]) => [key, contacts[field]]));
    const patch = card.shared ? { paragraphs } : { paragraphs, ...contacts };
    settings.disabled = fields.disabled = save.disabled = cancel.disabled = true;
    status.textContent = "Saving…";
    try {
      const query = row
        ? client.from(table).update({ ...patch, revision: row.revision + 1 })
            .eq("card", card.key).eq("revision", row.revision)
        : client.from(table).insert({ card: card.key, ...patch });
      const { data, error } = card.shared ? await client.rpc("save_guidance_and_contacts", {
        guide_table: table, guide_card: card.key, expected_revision: row?.revision ?? null,
        guide_paragraphs: paragraphs, details, previous
      }) : await query.select("*").maybeSingle();
      if (selection !== request) return;
      if (!data || error) {
        status.textContent = !error || ["23505", "40001"].includes(error.code)
          ? "Guidance changed. Reload and try again." : "Could not save guidance. Try again.";
        return;
      }
      catalog = [...catalog.filter(item => item.card !== card.key), data];
      if (card.shared) {
        Object.assign(organizationContacts, details);
        renderOrganizationContacts();
        renderMessages();
        renderVoicemails();
        document.dispatchEvent(new Event("organization-contacts-changed"));
      }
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
    carecredit: "carecredit_url",
    advancecare: "advance_care_url"
  };
  const cards = Array.from(financingContentContainer.querySelectorAll("article"), (host, index) => {
    const paragraphs = Array.from(host.querySelectorAll("p"));
    return {
      key: keys[index], host, title: host.querySelector("h3").textContent,
      contacts: ["website"],
      shared: settings[keys[index]] ? { website: settings[keys[index]] } : null,
      labels: paragraphs.map(p => p.querySelector("strong").textContent.slice(0, -1)),
      nodes: paragraphs.map(p => p.lastChild)
    };
  });
  return combineGuidanceEditors(createGuidanceEditor(client, "dashboard_financing", cards), createAdditionalGuidanceEditor(client, true));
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
      contacts: key === "access" ? ["website", "phone"] : ["website", "email", "phone"],
      shared: key === "access" ? { website: "access_a_ride_url", phone: "access_a_ride_phone" } : null,
      labels: ["Coverage", "Eligibility", "Booking instructions"],
      nodes: [heading.parentElement.querySelector(".transport-area"), ...host.querySelectorAll("p")]
    });
  }
  const legacy = createGuidanceEditor(client, "dashboard_travel", cards);
  return combineGuidanceEditors(legacy, createAdditionalGuidanceEditor(client));
}

function combineGuidanceEditors(legacy, entries) {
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

function createAdditionalGuidanceEditor(client, financing = false) {
  const root = document.querySelector(financing ? "#manager-financing-entries" : "#transport-entries");
  const actions = document.querySelector(financing ? "#manager-financing-actions" : "#transport-entry-actions");
  const add = actions.querySelector("[data-add-transport]");
  const availability = actions.querySelector("[role=status]");
  const transportDialog = document.querySelector("#transport-entry-editor");
  const dialog = financing ? transportDialog.cloneNode(true) : transportDialog;
  if (financing) {
    dialog.id = "financing-entry-editor";
    dialog.setAttribute("aria-labelledby", "financing-entry-title");
    dialog.querySelector("h3").id = "financing-entry-title";
    dialog.querySelector('[name="coverage"]').previousSibling.textContent = "What it is";
    dialog.querySelector('[name="eligibility"]').previousSibling.textContent = "How it works";
    dialog.querySelector('[name="booking"]').previousSibling.textContent = "Terms";
    dialog.querySelector('[name="website"]').previousSibling.textContent = "Application URL";
    dialog.querySelector(".transport-contact-fields legend").textContent = "Application link (optional)";
    dialog.querySelector('[name="email"]').closest("label").remove();
    dialog.querySelector('[name="phone"]').closest("label").remove();
    document.body.append(dialog);
  }
  const form = dialog.querySelector("form");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-transport]");
  const status = form.querySelector("[role=status]");
  const archive = form.querySelector("[data-archive-transport]");
  const fields = ["title", "coverage", "eligibility", "booking", "website", ...(financing ? [] : ["email", "phone"])];
  const table = () => client.from(financing ? "dashboard_financing_entries" : "dashboard_transport_entries");
  const noun = financing ? "financing option" : "transport entry";
  let catalog = null;
  let role;
  let selection;

  function canEdit() { return catalog && ["manager", "owner"].includes(role); }

  function open(row = null) {
    if (!canEdit() || save.disabled) return;
    selection = { row };
    dialog.querySelector("h3").textContent = row ? "Edit " + row.title : "Add " + noun;
    archive.hidden = !row;
    fields.forEach(key => { form.elements[key].value = row?.[key] || ""; });
    status.textContent = "";
    dialog.showModal();
  }

  function render() {
    const manager = ["manager", "owner"].includes(role);
    actions.hidden = !manager;
    add.hidden = !canEdit();
    availability.textContent = manager && !catalog ? `Could not load additional ${noun} records. Reload to try again.` : "";
    root.innerHTML = (catalog || []).filter(row => !row.archived).map(row => `<article class="transport-support ds-card">
      <h3>${escapeHtml(row.title)}</h3>
      <div class="transport-support-details"><p>${escapeHtml(row.coverage)}</p>${row.eligibility ? `<p>${escapeHtml(row.eligibility)}</p>` : ""}<p>${escapeHtml(row.booking)}</p>
        ${guidanceContactLinks(row, financing)}
        ${canEdit() ? `<button class="ds-button" type="button" data-transport-entry="${escapeHtml(row.id)}"
          aria-label="Edit ${escapeHtml(row.title)}">${treatmentIcon("pen")}</button>` : ""}
      </div></article>`).join("");
  }

  function busy(value) {
    save.disabled = cancel.disabled = archive.disabled = value;
    fields.forEach(key => { form.elements[key].readOnly = value; });
  }

  add.onclick = () => open();
  root.onclick = event => {
    const trigger = event.target.closest("[data-transport-entry]");
    if (trigger && canEdit()) open(catalog.find(row => row.id === trigger.dataset.transportEntry));
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (save.disabled) event.preventDefault(); };

  archive.onclick = () => {
    if (selection?.row && confirm(`Archive “${selection.row.title}” from advisor view?`)) void write(true);
  };
  form.onsubmit = event => {
    event.preventDefault();
    void write(false);
  };
  async function write(archived) {
    if (!canEdit() || save.disabled) return;
    const request = selection;
    const changes = Object.fromEntries(fields.map(key => [key, form.elements[key].value.trim()]));
    if (!archived && ["title", "coverage", "booking"].some(key => !changes[key])) {
      status.textContent = "Complete each field before saving.";
      return;
    }
    if (!archived && !validGuidanceContacts(changes)) {
      status.textContent = "Enter a valid HTTP(S) website, email address or telephone number.";
      return;
    }
    busy(true);
    status.textContent = "Saving…";
    try {
      const row = request.row;
      const query = row
        ? table().update({ ...(archived ? { archived: true } : changes), revision: row.revision + 1 }).eq("id", row.id).eq("revision", row.revision)
        : table().insert(changes);
      const result = archived && !financing
        ? await client.rpc("archive_transport_entry", { entry_id: row.id, expected_revision: row.revision })
        : await query.select("*").maybeSingle();
      const { error } = result;
      const data = archived && !financing ? (result.data ? { ...row, archived: true } : null) : result.data;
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
      if (archived) add.focus();
      showToast(archived ? "Entry archived." : "Entry saved.");
    } catch {
      if (request === selection) status.textContent = `Could not save the ${noun}. Try again.`;
    } finally {
      if (request === selection) busy(false);
    }
  }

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
