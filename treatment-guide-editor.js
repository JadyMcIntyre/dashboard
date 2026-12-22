const defaultTreatmentGuides = structuredClone(treatmentGuides);

function createTreatmentGuideEditor(client) {
  const controls = document.querySelector("#guide-management");
  const contentRoot = document.querySelector("#treatment-guide-content");
  const dialog = document.querySelector("#guide-editor");
  const form = dialog.querySelector("form");
  const fields = form.querySelector("fieldset");
  const pricing = form.querySelector("[data-guide-pricing]");
  const preview = dialog.querySelector(".guide-editor-preview");
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-guide]");
  const close = dialog.querySelector("[data-close-guide]");
  const confirmation = document.querySelector("#guide-discard");
  const snapshot = () => JSON.stringify(Array.from(fields.elements, field => field.value));
  let initialDraft;
  let catalog = null;
  let role = null;
  let selected;
  let readDraft;
  let part;
  let opener;

  function refresh() {
    controls.hidden = !catalog || !["manager", "owner"].includes(role);
    contentRoot.querySelectorAll("[data-edit-guide-part]").forEach(button => { button.hidden = controls.hidden; });
  }

  function openEditor(button, target = "all") {
    if (controls.hidden || save.disabled) return;
    opener = button;
    part = target;
    selected = treatmentGuides.find(guide => guide.id === selectedTreatmentGuide);
    const clinic = clinicLocations[selectedLocationId];
    pricing.hidden = !["all", "facts"].includes(part) || selected.id !== "ivk" || !clinic;
    if (!pricing.hidden) {
      configureManagerSettingsLink(pricing.querySelector("a"), "pricing",
        `Open ${clinic.name} treatment pricing`, selectedLocationId);
    }
    fields.replaceChildren();
    function field(label, value, multiline = false) {
      const wrapper = document.createElement("label");
      wrapper.className = "ds-field";
      wrapper.textContent = label;
      const input = document.createElement(multiline ? "textarea" : "input");
      input.className = "ds-input";
      input.value = value;
      input.required = true;
      input.maxLength = multiline ? 4000 : 160;
      if (multiline) input.rows = 3;
      wrapper.append(input);
      fields.append(wrapper);
      return input;
    }
    const summary = ["all", "summary"].includes(part) ? field("Summary", selected.summary, true) : null;
    const editFacts = ["all", "facts"].includes(part);
    const facts = selected.facts.map(([label, value]) => [label,
      !editFacts || (selected.id === "ivk" && label === "Pricing") ? null : field(label, value)]);
    const sections = selected.sections.map(([title, body], index) => part === "all" || part === String(index) ? [
      field(`Section ${index + 1} heading`, title), field(`Section ${index + 1} text`, body, true)
    ] : null);
    const note = !editFacts || selected.id === "ivk" ? null : field("At-a-glance note", selected.note, true);
    readDraft = () => ({
      summary: summary ? summary.value.trim() : selected.summary,
      facts: facts.map(([label, input], index) => [label, input ? input.value.trim() : selected.facts[index][1]]),
      sections: sections.map((pair, index) => pair ? pair.map(input => input.value.trim()) : selected.sections[index]),
      note: note ? note.value.trim() : selected.note
    });
    const subject = { summary: "Summary", facts: "At a glance" }[part] || selected.sections[part]?.[0];
    dialog.querySelector("h3").textContent = subject ? `Edit ${subject} · ${selected.name}` : `Edit ${selected.name} guide`;
    status.textContent = "";
    renderPreview();
    initialDraft = snapshot();
    dialog.querySelector("details").open = false;
    fields.querySelector("input, textarea").autofocus = true;
    dialog.showModal();
    form.querySelector(".guide-scroll").scrollTop = 0;
  }

  document.querySelector("#guide-edit").addEventListener("click", event => openEditor(event.currentTarget));
  contentRoot.addEventListener("treatment-guide-rendered", refresh);
  contentRoot.addEventListener("click", event => {
    const button = event.target.closest("[data-edit-guide-part]");
    if (button) openEditor(button, button.dataset.editGuidePart);
  });

  function renderPreview() {
    const { summary, facts, sections, note } = readDraft();
    if (part === "summary") {
      preview.textContent = summary;
      return;
    }
    if (part !== "all" && part !== "facts") {
      const [title, body] = sections[part];
      preview.innerHTML = `<h4>${escapeHtml(title)}</h4><p>${escapeHtml(body)}</p>`;
      return;
    }
    preview.innerHTML = `${part === "all" ? `<p>${escapeHtml(summary)}</p>` : ""}<dl class="guide-facts">${facts
      .filter(([label]) => selected.id !== "ivk" || label !== "Pricing").map(renderGuideFact).join("")}</dl>
      ${selected.id === "ivk" ? "" : `<p>${escapeHtml(note)}</p>`}${(part === "all" ? sections : []).map(([title, body]) =>
        `<h4>${escapeHtml(title)}</h4><p>${escapeHtml(body)}</p>`).join("")}`;
  }

  form.addEventListener("input", renderPreview);
  function requestClose() {
    if (save.disabled) return;
    if (snapshot() === initialDraft) dialog.close();
    else confirmation.showModal();
  }

  cancel.addEventListener("click", requestClose);
  close.addEventListener("click", requestClose);
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    requestClose();
  });
  dialog.addEventListener("close", () => confirmation.close());
  confirmation.querySelector("[autofocus]").onclick = () => confirmation.close();
  confirmation.querySelector("[data-discard-guide]").onclick = () => {
    confirmation.close();
    dialog.close();
  };

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (controls.hidden || save.disabled) return;
    const current = catalog;
    const id = selected.id;
    const content = readDraft();
    if (![content.summary, content.note, ...content.facts.flat(), ...content.sections.flat()].every(Boolean)) {
      status.textContent = "Complete each field before saving.";
      return;
    }
    const original = current.get(id);
    save.disabled = close.disabled = cancel.disabled = fields.disabled = true;
    status.textContent = "Saving…";
    try {
      const table = client.from("dashboard_treatment_guides");
      const query = original
        ? table.update({ content, revision: original.revision + 1 }).eq("guide_id", id).eq("revision", original.revision)
        : table.insert({ guide_id: id, content });
      const { data, error } = await query.select("guide_id,content,revision").maybeSingle();
      if (current !== catalog) return;
      if (error || !data) {
        status.textContent = error && error.code !== "23505"
          ? "Could not save the guide. Try again."
          : "This guide changed. Reload the dashboard and try again.";
        return;
      }
      current.set(id, data);
      Object.assign(selected, data.content);
      dialog.close();
      renderTreatmentGuide();
      (part === "all" ? opener : contentRoot.querySelector(`[data-edit-guide-part="${part}"]`))?.focus();
      showToast("Treatment guide saved.");
    } catch {
      if (dialog.open) status.textContent = "Could not save the guide. Try again.";
    } finally {
      save.disabled = close.disabled = cancel.disabled = fields.disabled = false;
      if (dialog.open) save.focus();
    }
  });

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await client.from("dashboard_treatment_guides").select("guide_id,content,revision");
        return error ? null : data;
      } catch {
        return null;
      }
    },
    setCatalog(rows) {
      catalog = rows && new Map(rows.map(row => [row.guide_id, row]));
      treatmentGuides.forEach((guide, index) => Object.assign(guide, defaultTreatmentGuides[index], catalog?.get(guide.id)?.content));
      renderTreatmentGuide();
      refresh();
    },
    setRole(nextRole) {
      role = nextRole;
      refresh();
      if (controls.hidden && dialog.open) dialog.close();
    }
  };
}
