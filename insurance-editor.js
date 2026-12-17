function createInsuranceEditor(client) {
  const actions = document.querySelector("#insurance-management-actions");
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
  let role = null;
  let original = null;
  let draft = null;
  let activeRule = null;

  function refresh() {
    actions.hidden = !catalog.has(selectedState) || !["manager", "owner"].includes(role);
  }

  function renderBoard(focusCard) {
    const categories = labels.filter(([key]) => key !== "outOfNetworkWithBenefits" || original.state === "NY");
    let nextFocus = null;
    board.replaceChildren(...categories.map(([key, label]) => {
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
        name.value = insurer;
        name.maxLength = 160;
        name.required = true;
        name.setAttribute("aria-label", insurer ? `Insurer name for ${insurer}` : "New insurer name");
        const move = document.createElement("select");
        move.className = "ds-input";
        move.setAttribute("aria-label", insurer ? `Move ${insurer}` : "Move new insurer");
        move.append(new Option("Move to…", "", true, true));
        move.options[0].disabled = true;
        for (const [destination, destinationLabel] of categories) {
          if (destination !== key) move.append(new Option(destinationLabel, destination));
        }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ds-button";
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", insurer ? `Remove ${insurer}` : "Remove new insurer");
        name.addEventListener("input", () => {
          draft[key][index] = name.value;
        });
        move.addEventListener("change", () => {
          const destination = move.value;
          const [moved] = draft[key].splice(index, 1);
          draft[destination].push(moved);
          status.textContent = `${moved} moved to ${insuranceRuleLabels[destination]}.`;
          renderBoard({ key: destination, index: draft[destination].length - 1, control: "move" });
        });
        remove.addEventListener("click", () => {
          const [removed] = draft[key].splice(index, 1);
          status.textContent = removed ? `${removed} removed from the draft.` : "Empty insurer removed.";
          renderBoard({ key, index: Math.min(index, draft[key].length - 1), control: "remove" });
        });
        if (focusCard?.key === key && focusCard.index === index) {
          nextFocus = { name, move, remove }[focusCard.control];
        }
        const controls = document.createElement("div");
        controls.className = "insurance-board-controls";
        controls.append(move, remove);
        card.append(name, controls);
        list.append(card);
      }
      const add = document.createElement("button");
      add.type = "button";
      add.className = "ds-button";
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
    nextFocus?.focus();
  }

  document.addEventListener("workspace-clinic-change", refresh);
  document.addEventListener("workspace-view-change", refresh);

  edit.addEventListener("click", () => {
    if (actions.hidden || save.disabled) return;
    original = catalog.get(selectedState);
    draft = structuredClone(original.rules);
    renderBoard();
    document.querySelector("#insurance-editor-scope").textContent = `Applies to ${stateNames[original.state]}.`;
    status.textContent = "";
    dialog.showModal();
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
    if (new Set(names.map(name => name.toLocaleLowerCase())).size !== names.length) {
      status.textContent = "An insurer appears more than once. Keep it under one scheduling rule.";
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
        status.textContent = error ? "Could not save the insurance rules. Try again." : "These rules changed. Reload the dashboard and try again.";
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
        return error ? [] : data || [];
      } catch {
        return [];
      }
    },
    setCatalog(rows) {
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
