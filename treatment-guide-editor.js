const defaultTreatmentGuides = structuredClone(treatmentGuides);

function createTreatmentGuideEditor(client) {
  const root = document.querySelector("#treatment-guide-content");
  const template = document.querySelector("#guide-inline-template");
  const confirmation = document.querySelector("#guide-discard");
  let catalog, role, active;
  const canEdit = () => catalog && ["manager", "owner"].includes(role);

  function targets(guide) {
    const facts = [...root.querySelectorAll(".guide-fact dd")];
    const editableFacts = guide.facts.map(([label], index) => ({ label, index }))
      .filter(({ label }) => guide.id !== "ivk" || label !== "Pricing");
    return [
      [root.querySelector(".guide-heading > div > p:last-of-type"), "Summary", ["summary"], true],
      ...editableFacts.map(({ label, index }, position) => [facts[position], label, ["facts", index, 1], false]),
      ...(guide.id === "ivk" ? [] : [[root.querySelector(".guide-quick-reference .template-note span"), "At-a-glance note", ["note"], true]]),
      ...[...root.querySelectorAll(".guide-sections article")].flatMap((article, index) => [
        [article.querySelector("h4"), "Section heading", ["sections", index, 0], false],
        [article.querySelector("p"), article.querySelector("h4").textContent, ["sections", index, 1], true]
      ])
    ];
  }

  function renderControls(focusKey) {
    if (!canEdit()) return;
    const guide = treatmentGuides.find(item => item.id === selectedTreatmentGuide);
    for (const [node, label, path, multiline] of targets(guide)) {
      if (!node) continue;
      const key = path.join(".");
      if (node.querySelector("button")) {
        if (key === focusKey) node.querySelector("button").focus();
        continue;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "guide-editable-text";
      button.textContent = node.textContent;
      button.setAttribute("aria-label", `Edit ${label}: ${node.textContent}`);
      node.replaceChildren(button);
      button.onclick = () => {
        if (active) return requestClose();
        open(node, guide, label, path, multiline);
      };
      if (key === focusKey) button.focus();
    }
  }

  function close(restoreFocus = true) {
    const key = active?.key;
    active = null;
    confirmation.close();
    renderTreatmentGuide();
    if (restoreFocus) renderControls(key);
  }

  function requestClose() {
    if (!active || active.saving) return;
    if (active.input.value === active.initial) close();
    else confirmation.showModal();
  }

  function open(node, guide, label, path, multiline) {
    const form = template.content.firstElementChild.cloneNode(true);
    const field = document.createElement("label");
    field.className = "ds-field";
    field.textContent = label;
    const input = document.createElement(multiline ? "textarea" : "input");
    input.className = "ds-input";
    input.maxLength = multiline ? 4000 : 160;
    input.required = true;
    const initial = path.reduce((value, key) => value[key], guide);
    input.value = initial;
    field.append(input);
    form.querySelector("fieldset").append(field);
    node.hidden = true;
    node.after(form);
    const draft = { key: path.join("."), form, input, initial, catalog, guide, original: catalog.get(guide.id) };
    active = draft;
    input.focus();
    form.querySelector("[data-cancel-guide]").onclick = requestClose;
    form.onkeydown = event => {
      if (event.key === "Escape") {
        event.preventDefault();
        requestClose();
      }
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (active !== draft || !canEdit() || draft.saving) return;
      const status = form.querySelector("[role=status]");
      const value = input.value.trim();
      if (!value) {
        status.textContent = "Enter a value before saving.";
        input.focus();
        return;
      }
      const { summary, facts, sections, note } = guide;
      const content = structuredClone({ summary, facts, sections, note });
      const target = path.slice(0, -1).reduce((item, key) => item[key], content);
      target[path.at(-1)] = value;
      draft.saving = true;
      form.querySelectorAll("button").forEach(button => { button.disabled = true; });
      input.readOnly = true;
      status.textContent = "Saving…";
      try {
        const table = client.from("dashboard_treatment_guides");
        const query = draft.original
          ? table.update({ content, revision: draft.original.revision + 1 }).eq("guide_id", guide.id).eq("revision", draft.original.revision)
          : table.insert({ guide_id: guide.id, content });
        const { data, error } = await query.select("guide_id,content,revision").maybeSingle();
        if (active !== draft || catalog !== draft.catalog) return;
        if (!data || error) {
          status.textContent = error && error.code !== "23505"
            ? "Could not save the guide. Try again." : "This guide changed. Copy your draft before reloading.";
          return;
        }
        catalog.set(guide.id, data);
        Object.assign(guide, data.content);
        close();
        showToast("Treatment guide saved.");
      } catch {
        if (active === draft) status.textContent = "Could not save the guide. Try again.";
      } finally {
        draft.saving = false;
        input.readOnly = false;
        form.querySelectorAll("button").forEach(button => { button.disabled = false; });
      }
    };
  }

  root.addEventListener("treatment-guide-rendered", () => {
    if (active && active.guide.id === selectedTreatmentGuide && canEdit()) {
      const target = targets(active.guide).find(([, , path]) => path.join(".") === active.key)?.[0];
      if (target) {
        target.hidden = true;
        target.after(active.form);
      }
    }
    renderControls();
  });

  document.addEventListener("click", event => {
    if (!active || !event.target.closest("[data-treatment-guide]")) return;
    event.stopImmediatePropagation();
    requestClose();
  }, true);
  confirmation.querySelector("[autofocus]").onclick = () => confirmation.close();
  confirmation.querySelector("[data-discard-guide]").onclick = () => close();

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
      active = null;
      catalog = rows && new Map(rows.map(row => [row.guide_id, row]));
      treatmentGuides.forEach((guide, index) => Object.assign(guide, defaultTreatmentGuides[index], catalog?.get(guide.id)?.content));
      renderTreatmentGuide();
    },
    setRole(nextRole) {
      role = nextRole;
      if (!canEdit()) close(false);
      else renderControls();
    }
  };
}
