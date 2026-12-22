function createSharedDetailsEditor(client) {
  const panel = document.querySelector("#shared-details");
  const details = panel.querySelector("#shared-organization-details");
  const emails = panel.querySelector("#shared-email-details");
  const dialog = panel.querySelector("dialog");
  const form = dialog.querySelector("form");
  const label = form.elements.label;
  const input = form.elements.value;
  const status = form.querySelector("[role=status]");
  const save = form.querySelector('[type="submit"]');
  const cancel = form.querySelector("[data-cancel-shared-detail]");
  const entries = [
    ["fax", "Shared fax", "tel"],
    ["website_url", "Company website", "url"],
    ["carecredit_url", "CareCredit link", "url"],
    ["advance_care_url", "Advance Care link", "url"],
    ["access_a_ride_url", "Access-A-Ride link", "url"],
    ["access_a_ride_phone", "Access-A-Ride phone", "tel"]
  ];
  let directory;
  let selected;
  let revision = 0;

  function row(key, title, value, type, emailRow = null) {
    const wrapper = document.createElement("div");
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    const button = document.createElement("button");
    term.textContent = title;
    description.textContent = value;
    button.className = "ds-button";
    button.type = "button";
    button.textContent = "Edit";
    if (!emailRow) button.dataset.sharedSetting = key;
    button.setAttribute("aria-label", "Edit " + title);
    button.addEventListener("click", () => {
      if (save.disabled) return;
      selected = { key, value, emailRow };
      dialog.querySelector("h3").textContent = "Edit " + title;
      form.querySelector("[data-shared-value-label]").textContent = emailRow ? "Email address" : title;
      label.closest("label").hidden = !emailRow;
      label.disabled = !emailRow;
      label.required = Boolean(emailRow);
      label.value = emailRow?.label || "";
      save.textContent = emailRow ? "Save email" : {
        tel: "Save number", url: "Save link"
      }[type];
      input.type = type;
      input.maxLength = type === "url" ? 2048 : type === "tel" ? 40 : 254;
      input.value = value;
      status.textContent = "";
      dialog.showModal();
    });
    wrapper.append(term, description, button);
    return wrapper;
  }

  function render() {
    panel.hidden = !directory;
    details.replaceChildren(...(directory ? entries.map(([key, title, type]) =>
      row(key, title, directory.organization[key], type)) : []));
    emails.replaceChildren(...(directory ? directory.emails.map(entry =>
      row("email", entry.label, entry.email, "email", entry)) : []));
  }

  document.addEventListener("organization-contacts-changed", render);
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (save.disabled) event.preventDefault(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!directory || !selected || save.disabled) return;
    const { key, value: previous, emailRow } = selected;
    const value = input.value.trim();
    const purpose = label.value.trim();
    if (!value || (emailRow && !purpose) ||
        (input.type === "url" && !/^https?:\/\//i.test(value)) ||
        (input.type === "tel" && (!/^[+\d(). -]+$/.test(value) || !/^1?\d{10}$/.test(value.replace(/\D/g, ""))))) {
      status.textContent = "Enter a valid value before saving.";
      return;
    }

    const request = revision;
    save.disabled = cancel.disabled = true;
    status.textContent = "Saving…";
    try {
      const query = emailRow
        ? client.from("company_email_contacts").update({ label: purpose, email: value })
          .eq("id", emailRow.id).eq("label", emailRow.label).eq("email", previous).select("id,label,email")
        : client.from("organization_contacts").update({ [key]: value }).eq("id", true).eq(key, previous).select(key);
      const { data, error } = await query.maybeSingle();
      if (request !== revision) return;
      if (error || !data) {
        status.textContent = error ? "Could not save the detail. Try again." : "This detail changed. Reload and try again.";
        return;
      }
      if (emailRow) Object.assign(emailRow, data);
      else Object.assign(directory.organization, data);
      applyContactDirectory(directory);
      document.dispatchEvent(new Event("organization-contacts-changed"));
      renderMessages();
      renderVoicemails();
      dialog.close();
      render();
      showToast("Shared detail saved.");
    } catch {
      if (request === revision) status.textContent = "Could not save the detail. Try again.";
    } finally {
      if (request === revision) save.disabled = cancel.disabled = false;
    }
  });

  return (role, contacts) => {
    ++revision;
    directory = ["manager", "owner"].includes(role) ? contacts : null;
    selected = null;
    dialog.close();
    save.disabled = cancel.disabled = false;
    render();
  };
}
