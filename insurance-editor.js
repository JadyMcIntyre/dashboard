function createInsuranceEditor(client) {
  const actions = document.querySelector("#insurance-management-actions");
  const availability = document.querySelector("#insurance-edit-availability");
  const conflictDraft = document.querySelector("#insurance-conflict-draft");
  const draftText = conflictDraft.querySelector("textarea");
  const edit = document.querySelector("#insurance-edit");
  const dialog = document.querySelector("#insurance-editor");
  const form = dialog.querySelector("form");
  const board = form.querySelector(".insurance-board");
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-insurance]");
  const labels = Object.entries(insuranceRuleLabels);
  const stateNames = { NY: "New York (New Hyde Park and Chelsea)", NJ: "New Jersey (Paramus)", FL: "Florida (Crestview)" };
  const fields = "state,rules,revision";
  let catalog = new Map();
  let loadFailed = false;
  let role = null;
  let original = null;
  let draft = null;
  const duplicates = form.querySelector("#insurance-duplicates");
  const inputs = new Map();
  let validating = false;

  function showDuplicates() {
    const groups = new Map();
    for (const [key, lane] of inputs) {
      lane.forEach((input, index) => {
        input.removeAttribute("aria-invalid");
        const name = input.value.trim();
        if (!name) return;
        const normalized = name.toLocaleLowerCase();
        if (!groups.has(normalized)) groups.set(normalized, []);
        groups.get(normalized).push({ name, key, index, input });
      });
    }

    const list = duplicates.querySelector("ul");
    list.replaceChildren();
    for (const entries of groups.values()) {
      if (entries.length < 2) continue;
      const row = document.createElement("li");
      const title = document.createElement("strong");
      title.textContent = entries[0].name;
      row.append(title);
      for (const { key, index, input } of entries) {
        const location = insuranceRuleLabels[key] + " · Row " + (index + 1);
        const jump = document.createElement("button");
        jump.type = "button";
        jump.textContent = location;
        jump.setAttribute("aria-label", entries[0].name + ", " + location);
        jump.addEventListener("click", () => {
          input.focus({ preventScroll: true });
          input.closest("li").scrollIntoView({ block: "center", inline: "nearest" });
        });
        input.setAttribute("aria-invalid", "true");
        row.append(jump);
      }
      list.append(row);
    }
    duplicates.hidden = !list.childElementCount;
    return !duplicates.hidden;
  }

  function refresh() {
    const canEdit = ["manager", "owner"].includes(role);
    actions.hidden = !canEdit;
    edit.hidden = !catalog.has(selectedState);
    availability.hidden = !edit.hidden;
    availability.textContent = !edit.hidden ? "" : loadFailed
      ? "Could not load editable insurance rules. The published rules are shown. Reload to try again."
      : "There is no editable insurance rule record for this region.";
  }

  function renderBoard(focusCard) {
    inputs.clear();
    const categories = labels.filter(([key]) => key !== "outOfNetworkWithBenefits" || original.state === "NY");
    let nextFocus = null;
    let closeActions = null;
    board.replaceChildren(...categories.map(([key, label]) => {
      const laneInputs = [];
      inputs.set(key, laneInputs);
      const lane = document.createElement("section");
      lane.className = "insurance-board-lane";
      const heading = document.createElement("h4");
      heading.textContent = label;
      const list = document.createElement("ul");
      for (const [index, insurer] of draft[key].entries()) {
        const card = document.createElement("li");
        card.className = "insurance-board-card";
        const name = document.createElement("input");
        name.className = "ds-input";
        laneInputs.push(name);
        name.value = insurer;
        name.maxLength = 160;
        name.required = true;
        name.setAttribute("aria-label", insurer ? `Insurer name for ${insurer}` : "New insurer name");
        const trigger = document.createElement("button");
        trigger.type = "button";
        trigger.className = "ds-button insurance-row-trigger";
        trigger.innerHTML = treatmentIcon("ellipsis");
        trigger.setAttribute("aria-expanded", "false");
        const controls = document.createElement("div");
        controls.className = "insurance-board-controls";
        controls.hidden = true;
        controls.setAttribute("popover", "manual");
        controls.id = `insurance-actions-${key}-${index}`;
        trigger.setAttribute("aria-controls", controls.id);

        function close(restoreFocus = false) {
          if (controls.matches(":popover-open")) controls.hidePopover();
          controls.hidden = true;
          trigger.setAttribute("aria-expanded", "false");
          if (closeActions === close) closeActions = null;
          if (restoreFocus) trigger.focus();
        }

        function labelActions() {
          trigger.setAttribute("aria-label", name.value.trim()
            ? `Actions for ${name.value.trim()}` : "Actions for new insurer");
        }

        labelActions();
        trigger.addEventListener("click", () => {
          if (!controls.hidden) return close(true);
          closeActions?.();
          closeActions = close;
          controls.hidden = false;
          trigger.setAttribute("aria-expanded", "true");
          controls.showPopover();
          const anchor = trigger.getBoundingClientRect();
          const popup = controls.getBoundingClientRect();
          controls.style.left = Math.max(8, Math.min(anchor.right - popup.width, innerWidth - popup.width - 8)) + "px";
          controls.style.top = (anchor.bottom + popup.height + 8 < innerHeight
            ? anchor.bottom + 4 : Math.max(8, anchor.top - popup.height - 4)) + "px";
          controls.firstElementChild.focus({ preventScroll: true });
        });
        card.addEventListener("keydown", event => {
          if (event.key !== "Escape" || controls.hidden) return;
          event.preventDefault();
          close(true);
        });
        card.addEventListener("focusout", event => {
          if (!card.contains(event.relatedTarget)) close();
        });
        name.addEventListener("input", () => {
          draft[key][index] = name.value;
          labelActions();
          name.setAttribute("aria-label", name.value.trim() ? "Insurer name for " + name.value.trim() : "New insurer name");
          if (validating) showDuplicates();
        });
        const move = document.createElement("select");
        move.className = "ds-input";
        move.setAttribute("aria-label", "Move insurer");
        move.append(new Option("Move to…", "", true, true));
        move.options[0].disabled = true;
        for (const [destination, destinationLabel] of categories) {
          if (destination === key) continue;
          move.append(new Option(destinationLabel, destination));
        }
        move.addEventListener("change", () => {
            const destination = move.value;
            const [moved] = draft[key].splice(index, 1);
            draft[destination].push(moved);
            status.textContent = `${moved} moved to ${insuranceRuleLabels[destination]}.`;
            renderBoard({ key: destination, index: draft[destination].length - 1, control: "trigger" });
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ds-button insurance-remove";
        remove.innerHTML = treatmentIcon("trash") + "Remove insurer";
        remove.addEventListener("click", () => {
          const [removed] = draft[key].splice(index, 1);
          status.textContent = removed ? `${removed} removed from the draft.` : "Empty insurer removed.";
          renderBoard({ key, index: Math.min(index, draft[key].length - 1), control: "trigger" });
        });
        controls.append(move, remove);
        if (focusCard?.key === key && focusCard.index === index) {
          nextFocus = { name, trigger }[focusCard.control];
        }
        card.append(name, trigger, controls);
        list.append(card);
      }
      const add = document.createElement("button");
      add.type = "button";
      add.className = "ds-button insurance-add";
      add.textContent = "Add insurer";
      add.setAttribute("aria-label", `Add insurer to ${label}`);
      add.addEventListener("click", () => {
        draft[key].push("");
        renderBoard({ key, index: draft[key].length - 1, control: "name" });
      });
      if (focusCard?.key === key && focusCard.index === -1) nextFocus = add;
      lane.append(heading, add, list);
      return lane;
    }));
    if (validating) showDuplicates();
    nextFocus?.focus();
    if (conflictDraft.open) updateDraftText();
  }

  document.addEventListener("workspace-clinic-change", refresh);
  document.addEventListener("workspace-view-change", refresh);

  edit.addEventListener("click", () => {
    if (actions.hidden || edit.hidden || save.disabled) return;
    original = catalog.get(selectedState);
    draft = structuredClone(original.rules);
    validating = false;
    duplicates.hidden = true;
    conflictDraft.hidden = true;
    conflictDraft.open = false;
    draftText.value = "";
    renderBoard();
    document.querySelector("#insurance-editor-scope").textContent = `Applies to ${stateNames[original.state]}.`;
    status.textContent = "";
    dialog.showModal();
    form.querySelector(".insurance-scroll").scrollTop = 0;
  });

  function updateDraftText() {
    draftText.value = [stateNames[original.state], ...labels.filter(([key]) => inputs.has(key))
      .map(([key, label]) => [label, ...draft[key]].join("\n"))].join("\n\n");
  }

  conflictDraft.addEventListener("toggle", () => {
    if (conflictDraft.open && !conflictDraft.hidden) updateDraftText();
  });
  board.addEventListener("input", () => {
    if (conflictDraft.open) updateDraftText();
  });
  dialog.addEventListener("close", () => {
    conflictDraft.hidden = true;
    conflictDraft.open = false;
    draftText.value = "";
  });

  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (save.disabled) event.preventDefault();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!original || actions.hidden || save.disabled) return;
    const rules = Object.fromEntries(Object.entries(draft).map(([key, values]) => [
      key, values.map(name => name.trim())
    ]));
    const names = Object.values(rules).flat();
    if (names.some(name => !name)) {
      status.textContent = "Enter a name for each insurer or remove the empty card.";
      return;
    }
    if (names.some(name => name.length > 160)) {
      status.textContent = "Keep each insurer name to 160 characters or fewer.";
      return;
    }
    validating = true;
    if (showDuplicates()) {
      status.textContent = "";
      duplicates.querySelector("button").focus();
      return;
    }

    const currentCatalog = catalog;
    const state = original.state;
    save.disabled = cancel.disabled = board.disabled = true;
    status.textContent = "Saving…";
    try {
      const { data, error } = await client.from("dashboard_insurance_rules")
        .update({ rules, revision: original.revision + 1 })
        .eq("state", state).eq("revision", original.revision).select(fields).maybeSingle();
      if (catalog !== currentCatalog) return;
      if (error || !data) {
        if (error) {
          status.textContent = "Could not save the insurance rules. Try again.";
        } else {
          status.textContent = "These rules changed. Copy your draft before reloading, then review the latest rules before applying your edits.";
          conflictDraft.hidden = false;
          conflictDraft.querySelector("summary").focus();
        }
        return;
      }
      catalog.set(state, data);
      insuranceCatalogByState[state] = data.rules;
      dialog.close();
      renderInsuranceTable();
      document.dispatchEvent(new Event("workspace-data-ready"));
      edit.focus();
      showToast("Insurance rules saved.");
    } catch {
      if (dialog.open) status.textContent = "Could not save the insurance rules. Try again.";
    } finally {
      save.disabled = cancel.disabled = board.disabled = false;
    }
  });

  return {
    async fetchCatalog() {
      try {
        const { data, error } = await client.from("dashboard_insurance_rules").select(fields);
        return error ? null : data || [];
      } catch {
        return null;
      }
    },
    setCatalog(rows) {
      loadFailed = rows === null;
      catalog = new Map((rows || []).map(row => [row.state, row]));
      Object.assign(insuranceCatalogByState, defaultInsuranceCatalogByState);
      for (const [state, row] of catalog) insuranceCatalogByState[state] = row.rules;
      refresh();
      renderInsuranceTable();
    },
    setRole(nextRole) {
      role = nextRole;
      if (!["manager", "owner"].includes(role) && dialog.open) dialog.close();
      refresh();
    }
  };
}
