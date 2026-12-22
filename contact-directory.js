/* Renue Wellness Dashboard
 * Original design and development by J Mc Intyre, 2026.
 * See AUTHORS.md for project attribution and release verification.
 */

let organizationContacts = null;

async function fetchClinicDirectory(client) {
  const result = await client.from("clinic_contacts").select("clinic_id, name, address, phone, state, time_zone, archived");
  if (result.error?.code !== "42703") return { ...result, supportsLifecycle: !result.error };
  return client.from("clinic_contacts").select("clinic_id, name, address, phone");
}

async function fetchContactDirectory(client) {
  const [organization, clinics, emails] = await Promise.all([
    client.from("organization_contacts")
      .select("fax, website_url, carecredit_url, advance_care_url, access_a_ride_url, access_a_ride_phone").single(),
    fetchClinicDirectory(client),
    client.from("company_email_contacts").select("id, label, email").order("sort_order").order("id")
  ]);
  for (const result of [organization, clinics, emails]) {
    if (result.error) throw result.error;
  }
  const clinicsById = new Map(clinics.data.map((clinic) => [clinic.clinic_id, clinic]));
  if (!Object.keys(defaultClinicLocations).every((id) => clinicsById.has(id))) {
    throw new Error("The contact directory is missing a clinic.");
  }
  return { organization: organization.data, clinicsById, emails: emails.data, supportsLifecycle: clinics.supportsLifecycle };
}

const clinicNumberMention = /(?<![\w@.+-])@clinic[ -]number(?![\w@-])/i;

function selectedClinicPhone(clinicId = selectedLocationId) {
  return clinicLocations[clinicId]?.phone;
}

function resolveContactReferences(body, clinicId = selectedLocationId) {
  if (!organizationContacts) return body;
  const links = {
    website: organizationContacts.website_url,
    advancecare: organizationContacts.advance_care_url
  };
  return body
    .replace(new RegExp(clinicNumberMention.source, "gi"), () => selectedClinicPhone(clinicId) || "[Select a clinic for its phone number]")
    .replace(/\{\{org:(website|advancecare)\}\}/g, (_, key) => links[key])
    .replace(/(?<![\w@.+-])@(renuesite|advancecare)(?![\w@-])/gi, (_, key) =>
      links[key.toLowerCase() === "renuesite" ? "website" : "advancecare"])
    .replace(/(?<![\w@.+-])@(NY|NJ|FL|CHELSEA)-number(?![\w@-])/gi, (_, id) =>
      clinicLocations[id.toUpperCase()].phone);
}

function applyContactDirectory({ organization, clinicsById, emails }) {
  organizationContacts = organization;
  for (const id of Object.keys(clinicLocations)) {
    if (!clinicsById.has(id)) delete clinicLocations[id];
  }
  for (const [id, row] of clinicsById) {
    const defaults = defaultClinicLocations[id];
    if (!defaults && (!row.state || !row.time_zone)) continue;
    clinicLocations[id] = {
      state: row.state || defaults.state,
      timeZone: row.time_zone || defaults.timeZone,
      hoursName: defaults?.hoursName || id,
      name: row.name, address: row.address, phone: row.phone, archived: Boolean(row.archived)
    };
  }
  refreshWorkingClinics();
  for (const template of messageTemplates) {
    if (template.locationId) template.subtitle = clinicLocations[template.locationId]?.name || template.subtitle;
  }

  renderOrganizationContacts();
  document.querySelector(".email-count").textContent = emails.length + (emails.length === 1 ? " contact" : " contacts");

  const emailRows = emails.map(({ label, email }) => {
    const row = document.createElement("tr");
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    const cell = document.createElement("td");
    const link = document.createElement("a");
    link.href = "mailto:" + email;
    link.textContent = email;
    cell.append(link);
    row.append(heading, cell);
    return row;
  });
  document.querySelector(".company-email-table tbody").replaceChildren(...emailRows);
  renderHours();
  renderInsuranceTable();
  updateHeroTime();
  renderResources();
  document.dispatchEvent(new Event("workspace-data-ready"));
}


function createClinicContactEditor(client) {
  const list = document.querySelector("#manage-clinic-contacts");
  const dialog = document.querySelector("#clinic-contact-editor");
  const form = document.querySelector("#clinic-contact-form");
  const profile = form.querySelector("#clinic-profile-fields");
  const profileFields = ["name", "state", "time_zone"];
  const phone = form.elements.phone;
  const address = form.elements.address;
  const status = form.querySelector("[role=status]");
  const save = form.querySelector("[type=submit]");
  const cancel = form.querySelector("[data-cancel-clinic-contact]");
  let directory = null;
  let original = null;
  let saving = false;
  let revision = 0;

  const lifecycle = document.querySelector("#clinic-lifecycle-actions");
  const lifecycleStatus = document.querySelector("#clinic-lifecycle-status");
  const create = document.querySelector("#clinic-create");
  const archive = document.querySelector("#clinic-archive");
  const createDialog = document.querySelector("#clinic-create-dialog");
  const createForm = createDialog.querySelector("form");
  const createStatus = createForm.querySelector("[role=status]");
  const createSubmit = createForm.querySelector('[type="submit"]');
  const createCancel = createForm.querySelector("[data-cancel-create-clinic]");
  let lifecycleSaving = false;

  function renderLifecycle() {
    lifecycle.hidden = !directory?.supportsLifecycle;
    const clinic = clinicLocations[managedClinicId()];
    archive.textContent = clinic?.archived ? "Restore clinic" : "Archive clinic";
    archive.disabled = lifecycleSaving || (!clinic?.archived && activeClinicEntries().length <= 1);
    create.disabled = lifecycleSaving;
  }

  async function saveLifecycle(rpc, params, feedback, adding) {
    if (!directory?.supportsLifecycle || lifecycleSaving) return;
    const currentDirectory = directory;
    lifecycleSaving = createSubmit.disabled = createCancel.disabled = true;
    renderLifecycle();
    feedback.textContent = "Saving…";
    try {
      const { data, error } = await client.rpc(rpc, params);
      if (currentDirectory !== directory) return;
      if (error || !data) {
        feedback.textContent = error?.code === "PT409" ? "Keep at least one active clinic." : "Could not save the clinic. Try again.";
        return;
      }
      if (adding) {
        clinicSchedules.set(data.clinic_id, Array(7).fill(null));
        ivkPrices ??= new Map(Object.entries(legacyIvkPricing));
        ivkPrices.set(data.clinic_id, { clinic_id: data.clinic_id });
      }
      directory.clinicsById.set(data.clinic_id, data);
      applyContactDirectory(directory);
      clinicManagementPicker.value = data.clinic_id;
      clinicManagementPicker.dispatchEvent(new Event("change"));
      document.querySelector("#travel-results").hidden = true;
      renderMessages();
      renderVoicemails();
      createDialog.close();
      feedback.textContent = "";
      showToast(adding ? "Clinic added." : data.archived ? "Clinic archived." : "Clinic restored.");
    } catch {
      if (currentDirectory === directory) feedback.textContent = "Could not save the clinic. Try again.";
    } finally {
      lifecycleSaving = createSubmit.disabled = createCancel.disabled = false;
      renderLifecycle();
    }
  }

  create.addEventListener("click", () => {
    createForm.reset();
    createStatus.textContent = "";
    createDialog.showModal();
  });
  createCancel.addEventListener("click", () => createDialog.close());
  createDialog.addEventListener("cancel", event => { if (lifecycleSaving) event.preventDefault(); });
  createForm.addEventListener("submit", event => {
    event.preventDefault();
    const params = Object.fromEntries([...new FormData(createForm)].map(([key, value]) => [key, value.trim()]));
    if (!params.clinic_name || !params.clinic_address || !/^(1)?\d{10}$/.test(params.clinic_phone.replace(/\D/g, ""))) {
      createStatus.textContent = "Enter a clinic name, complete address, and US phone number.";
      return;
    }
    void saveLifecycle("create_dashboard_clinic", params, createStatus, true);
  });
  archive.addEventListener("click", () => {
    const id = managedClinicId();
    const clinic = clinicLocations[id];
    if (!clinic.archived && !window.confirm(`Archive ${clinic.name}? Staff will no longer see this clinic in the workspace. You can restore it here.`)) return;
    void saveLifecycle("set_dashboard_clinic_archived", { target_id: id, archive_clinic: !clinic.archived }, lifecycleStatus, false);
  });

  function renderContacts() {
    renderLifecycle();
    list.innerHTML = directory ? [directory.clinicsById.get(managedClinicId())].filter(Boolean).map(clinic => `
      <article class="ds-card manage-clinic-contact">
        <div>
          <h4>${escapeHtml(clinic.name)}</h4>
          <p>${escapeHtml(clinic.phone)}</p>
          <p>${escapeHtml(clinic.address)}</p>
        </div>
        <button class="ds-button" type="button" data-edit-clinic="${escapeHtml(clinic.clinic_id)}"
          aria-label="Edit ${escapeHtml(clinic.name)} contact">Edit</button>
      </article>`).join("") : "";
  }

  clinicManagementPicker.addEventListener("change", renderContacts);

  list.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-edit-clinic]");
    if (!edit) return;
    original = directory?.clinicsById.get(edit.dataset.editClinic);
    if (!original) return;
    document.querySelector("#clinic-contact-editor-name").textContent = original.name;
    profile.hidden = !directory.supportsLifecycle;
    profile.disabled = profile.hidden;
    form.elements.name.value = original.name;
    form.elements.state.value = clinicLocations[original.clinic_id].state;
    form.elements.time_zone.value = clinicLocations[original.clinic_id].timeZone;
    phone.value = original.phone;
    address.value = original.address;
    status.textContent = "";
    dialog.showModal();
  });
  cancel.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", (event) => {
    if (saving) event.preventDefault();
  });

  function setSaving(value) {
    saving = value;
    save.disabled = value;
    cancel.disabled = value;
    profile.disabled = profile.hidden || value;
    phone.readOnly = value;
    address.readOnly = value;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!directory || !original || saving) return;
    const values = { phone: phone.value.trim(), address: address.value.trim() };
    if (!values.address || !/^[+\d().\s-]+$/.test(values.phone) ||
        !/^(1)?\d{10}$/.test(values.phone.replace(/\D/g, ""))) {
      status.textContent = "Enter a US phone number and a complete address.";
      return;
    }

    if (!profile.hidden) {
      for (const field of profileFields) values[field] = form.elements[field].value.trim();
      if (!values.name || !values.state || !values.time_zone) {
        status.textContent = "Enter a clinic name, state, and time zone.";
        return;
      }
    }

    const request = revision;
    setSaving(true);
    status.textContent = "Saving…";
    try {
      let query = client.from("clinic_contacts").update(values).eq("clinic_id", original.clinic_id);
      for (const field of Object.keys(values)) {
        query = original[field] == null ? query.is(field, null) : query.eq(field, original[field]);
      }
      const columns = profile.hidden ? "clinic_id, name, phone, address" : "clinic_id, name, phone, address, state, time_zone";
      const { data, error } = await query.select(columns).maybeSingle();
      if (request !== revision) return;
      if (error) throw error;
      if (!data) {
        status.textContent = "The contact could not be updated. Reload the dashboard and check for newer details.";
        return;
      }

      const travelChanged = original.address !== data.address || original.name !== data.name;
      directory.clinicsById.set(data.clinic_id, { ...directory.clinicsById.get(data.clinic_id), ...data });
      applyContactDirectory(directory);
      renderMessages();
      renderVoicemails();
      if (travelChanged) document.querySelector("#travel-results").hidden = true;
      dialog.close();
      clinicManagementPicker.dispatchEvent(new Event("change"));
      list.querySelector(`[data-edit-clinic="${CSS.escape(data.clinic_id)}"]`)?.focus({ preventScroll: true });
      showToast("Clinic contact saved.");
    } catch {
      if (request === revision) status.textContent = "Could not save the clinic contact. Try again.";
    } finally {
      if (request === revision) setSaving(false);
    }
  });

  return (userId, role, contacts) => {
    ++revision;
    directory = userId && ["manager", "owner"].includes(role) ? contacts : null;
    original = null;
    dialog.close();
    createDialog.close();
    lifecycleStatus.textContent = "";
    setSaving(false);
    renderContacts();
  };
}

function renderOrganizationContacts() {
  const organization = organizationContacts;
  financingClientLinks.carecredit.url = organization.carecredit_url;
  financingClientLinks.advancecare.url = organization.advance_care_url;
  for (const resource of resources) {
    resource.url = resolveContactReferences(resource.sourceUrl ??= resource.url);
  }

  document.querySelector("#organization-fax").textContent = organization.fax;
  const transportSite = document.querySelector("#access-a-ride-link");
  transportSite.hidden = !guidanceWebsite(organization.access_a_ride_url);
  if (transportSite.hidden) transportSite.removeAttribute("href");
  else transportSite.href = organization.access_a_ride_url;
  const transportPhone = document.querySelector("#access-a-ride-phone");
  transportPhone.textContent = organization.access_a_ride_phone;
  transportPhone.hidden = !guidancePhone(organization.access_a_ride_phone);
  if (transportPhone.hidden) transportPhone.removeAttribute("href");
  else transportPhone.href = "tel:" + guidancePhone(organization.access_a_ride_phone);
  renderResources();
}
