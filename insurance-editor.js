function createInsuranceEditor(client) {
  const actions = document.querySelector("#insurance-management-actions");
  const edit = document.querySelector("#insurance-edit");
  const dialog = document.querySelector("#insurance-editor");
  const form = dialog.querySelector("form");
  const rule = form.elements.rule;
  const insurers = form.elements.insurers;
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

  function storeCurrentRule() {
    draft[activeRule] = insurers.value.split("\n").map(name => name.trim()).filter(Boolean);
  }

  document.addEventListener("workspace-clinic-change", refresh);
  document.addEventListener("workspace-view-change", refresh);

  edit.addEventListener("click", () => {
    if (actions.hidden || save.disabled) return;
    original = catalog.get(selectedState);
    draft = structuredClone(original.rules);
    rule.replaceChildren(...labels
      .filter(([key]) => key !== "outOfNetworkWithBenefits" || original.state === "NY")
      .map(([key, label]) => new Option(label, key)));
    activeRule = rule.value;
    insurers.value = draft[activeRule].join("\n");
    document.querySelector("#insurance-editor-scope").textContent = `Applies to ${stateNames[original.state]}.`;
    status.textContent = "";
    dialog.showModal();
  });

  rule.addEventListener("change", () => {
    storeCurrentRule();
    activeRule = rule.value;
    insurers.value = draft[activeRule].join("\n");
    status.textContent = "";
  });

  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => {
    if (save.disabled) event.preventDefault();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!original || actions.hidden || save.disabled) return;
    storeCurrentRule();
    const names = Object.values(draft).flat();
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
    save.disabled = cancel.disabled = rule.disabled = insurers.disabled = true;
    status.textContent = "Saving…";
    try {
      const { data, error } = await client.from("dashboard_insurance_rules")
        .update({ rules: draft, revision: original.revision + 1 })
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
      save.disabled = cancel.disabled = rule.disabled = insurers.disabled = false;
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
