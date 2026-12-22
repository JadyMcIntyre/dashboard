(() => {
  const staff = { user: { id: 'test-advisor' } };
  let onAuthState;
  const data = {
    staff_profiles: { display_name: 'Alex', role: window.fixtureStaffRole || 'advisor' },
    company_email_contacts: [{ id: 1, label: 'Intake support', email: 'intake@example.test' }],
    advisor_invitations: [],
    dashboard_shared_messages: window.fixtureSharedMessages || [],
    dashboard_shared_voicemails: window.fixtureSharedVoicemails || [],
    dashboard_treatment_guides: [],
    dashboard_financing: [],
    dashboard_travel: [],
    dashboard_financing_entries: [],
    dashboard_custom_vitamins: [],
    dashboard_transport_entries: window.fixtureTransportEntries || [],
    dashboard_vitamin_menu: [],
    dashboard_resources: window.fixtureDashboardResources || [],
    dashboard_insurance_rules: window.fixtureInsuranceRules || [],
    staff_accounts: [
      { user_id: 'test-advisor', display_name: 'Alex', email: 'alex@example.test', role: window.fixtureStaffRole || 'advisor' },
      { user_id: 'test-colleague', display_name: 'Morgan', email: 'morgan@example.test', role: 'advisor' }
    ],
    advisor_roster: [
      { id: 1, name: 'Alex', user_id: 'test-advisor', advisor_weekly_hours: [{ weekday: 1, starts_at: '08:30', ends_at: '17:30' }] },
      { id: 2, name: 'Morgan', user_id: 'test-colleague', advisor_weekly_hours: [{ weekday: 1, starts_at: '10:00', ends_at: '19:00' }] },
      { id: 3, name: 'Taylor', user_id: null, advisor_weekly_hours: [{ weekday: 1, starts_at: '09:15', ends_at: '17:30' }] }
    ],
    organization_contacts: {
      id: true, fax: '212-555-0100', website_url: 'https://renue.example.test',
      carecredit_url: 'https://carecredit.example.test', advance_care_url: 'https://advance-care.example.test',
      access_a_ride_url: 'https://transport.example.test', access_a_ride_phone: '212-555-0101'
    },
    clinic_opening_hours: [
      { clinic_id: 'CHELSEA', schedule: [['10:00', '18:30'], ['09:30', '20:30'], null, ['12:00', '20:30'], ['09:30', '20:30'], null, null] }
    ],
    clinic_treatment_prices: [
      ['NY', 500, 450, null], ['CHELSEA', 500, 450, 400],
      ['NJ', 525, 475, null], ['FL', null, null, null]
    ].map(([clinic_id, standard_price, promotional_price, offer_price]) =>
      ({ clinic_id, treatment: 'ivk', standard_price, promotional_price, offer_price, advisor_note: window.fixturePriceNotes?.[clinic_id] ?? null })),
    clinic_contacts: [['NY', 'New Hyde Park'], ['CHELSEA', 'Chelsea'], ['NJ', 'Paramus'], ['FL', 'Crestview']]
      .map(([clinic_id, name], index) => ({ clinic_id, name: window.fixtureClinicNames?.[clinic_id] || name, state: clinic_id === 'CHELSEA' ? 'NY' : clinic_id,
        time_zone: clinic_id === 'FL' ? 'America/Chicago' : 'America/New_York', address: '100 Example Avenue, ' + name, phone: '212-555-010' + (index + 2) }))
  };
  window.supabase = {
    createClient: () => ({
      auth: {
        onAuthStateChange(callback) {
          onAuthState = callback;
          queueMicrotask(() => callback('INITIAL_SESSION', null));
        },
        async signInWithPassword() {
          onAuthState('SIGNED_IN', staff);
          return { error: null };
        },
        async signOut() {
          onAuthState('SIGNED_OUT', null);
          return { error: null };
        }
      },
      functions: {
        async invoke(name, { body }) {
          if (name === 'delete-staff-account') {
            data.staff_accounts = data.staff_accounts.filter(account => account.user_id !== body.user_id);
            return { error: null };
          }
          if (name !== 'invite-advisor') return { error: new Error('Unexpected function') };
          data.advisor_invitations.push({ email: body.email, status: 'pending' });
          return { data: { code: 'invited' }, error: null };
        }
      },
      from(table) {
        const response = { data: structuredClone(data[table] || []), error: null };
        if (table === 'dashboard_resources' && !window.fixtureDashboardResources) {
          response.error = { code: 'PGRST205' };
        }
        if (window.fixtureFailedReads?.includes(table)) response.error = { code: "fixture" };
        let changes;
        let insert;
        const filters = new Map();
        const query = {
          select: () => query,
          update(values) { changes = values; return query; },
          insert(values) { insert = values; return query; },
          eq(key, value) { filters.set(key, value); return query; },
          order: () => query,
          not: () => query,
          is(key, value) { filters.set(key, value); return query; }, in: () => query, neq: () => query, or: () => query,
          async upsert(shifts) {
            if (table !== 'advisor_weekly_hours') return response;
            for (const { advisor_id, ...shift } of shifts) {
              const hours = data.advisor_roster.find(advisor => advisor.id === advisor_id).advisor_weekly_hours;
              const index = hours.findIndex(entry => entry.weekday === shift.weekday);
              if (index < 0) hours.push(shift);
              else hours[index] = shift;
            }
            return { error: null };
          },
          async maybeSingle() {
            if (changes && window.fixtureConflict === table) return { data: null, error: null };
            if ((changes || insert) && window.fixtureFailedWrite === table) return { data: null, error: { code: "fixture" } };
            if (['dashboard_shared_messages', 'dashboard_shared_voicemails', 'dashboard_treatment_guides', 'dashboard_financing', 'dashboard_travel', 'dashboard_vitamin_menu'].includes(table) && insert) {
              const row = { revision: 0, ...insert };
              data[table].push(row);
              return { data: { ...row }, error: null };
            }
            if (['dashboard_transport_entries', 'dashboard_financing_entries', 'dashboard_custom_vitamins'].includes(table) && insert) {
              const row = { id: crypto.randomUUID(), revision: 0, ...insert };
              data[table].push(row);
              return { data: { ...row }, error: null };
            }
            if (table === 'dashboard_resources' && insert) {
              const id = Math.max(0, ...data[table].map(row => row.id)) + 1;
              const row = { id, revision: 0, archived: false, ...insert };
              data[table].push(row);
              return { data: { ...row }, error: null };
            }
            if (!['clinic_contacts', 'clinic_treatment_prices', 'clinic_opening_hours', 'dashboard_resources', 'dashboard_insurance_rules', 'dashboard_shared_messages', 'dashboard_shared_voicemails', 'dashboard_treatment_guides', 'organization_contacts', 'company_email_contacts', 'dashboard_financing', 'dashboard_travel', 'dashboard_transport_entries', 'dashboard_financing_entries', 'dashboard_custom_vitamins', 'dashboard_vitamin_menu'].includes(table) || !changes) return response;
            const records = Array.isArray(data[table]) ? data[table] : [data[table]];
            const row = records.find(clinic =>
              [...filters].every(([key, value]) => key === 'schedule' ? JSON.stringify(clinic[key]) === value : clinic[key] === value)
            );
            if (row) Object.assign(row, changes);
            return { data: row ? { ...row } : null, error: null };
          },
          single: async () => response,
          then: (resolve, reject) => Promise.resolve(response).then(resolve, reject)
        };
        return query;
      },
      async rpc(name, args) {
        if (name === 'save_guidance_and_contacts') {
          if (window.fixtureFailedWrite === args.guide_table) return { data: null, error: { code: 'fixture' } };
          const rows = data[args.guide_table];
          const row = rows.find(item => item.card === args.guide_card);
          if ((row?.revision ?? null) !== args.expected_revision ||
              Object.entries(args.previous).some(([key, value]) => data.organization_contacts[key] !== value)) {
            return { data: null, error: { code: '40001' } };
          }
          const result = { card: args.guide_card, paragraphs: args.guide_paragraphs, revision: row ? row.revision + 1 : 0 };
          if (row) Object.assign(row, result);
          else rows.push(result);
          Object.assign(data.organization_contacts, args.details);
          return { data: { ...result }, error: null };
        }
        if (name === 'archive_transport_entry') {
          const row = data.dashboard_transport_entries.find(item => item.id === args.entry_id && item.revision === args.expected_revision);
          if (row) Object.assign(row, { archived: true, revision: row.revision + 1 });
          return { data: Boolean(row), error: null };
        }
        if (name === 'create_dashboard_clinic') {
          const row = {
            clinic_id: 'CLINIC-FIXTURE', name: args.clinic_name, address: args.clinic_address,
            phone: args.clinic_phone, state: args.clinic_state, time_zone: args.clinic_time_zone, archived: false
          };
          data.clinic_contacts.push(row);
          data.clinic_opening_hours.push({ clinic_id: row.clinic_id, schedule: Array(7).fill(null) });
          data.clinic_treatment_prices.push({ clinic_id: row.clinic_id, treatment: 'ivk' });
          return { data: { ...row }, error: null };
        }
        if (name === 'set_dashboard_clinic_archived') {
          const row = data.clinic_contacts.find(clinic => clinic.clinic_id === args.target_id);
          row.archived = args.archive_clinic;
          return { data: { ...row }, error: null };
        }
        if (name === 'list_staff_accounts') return { data: structuredClone(data.staff_accounts), error: null };
        if (name === 'change_staff_access') {
          data.staff_accounts.find(account => account.user_id === args.target_id).role = args.new_role;
          return { error: null };
        }
        if (name !== 'assign_advisor_roster') return { data: null, error: null };
        const accounts = {
          'jordan@example.test': { name: 'Jordan', user_id: 'test-jordan' },
          'taylor@example.test': { name: 'Taylor', user_id: 'test-taylor' }
        };
        const account = accounts[args.account_email];
        if (!account) return { data: null, error: { code: 'PT404' } };
        const roster = data.advisor_roster;
        if (args.roster_id === null) {
          const id = roster.length + 1;
          roster.push({ ...account, id, advisor_weekly_hours: [] });
          return { data: id, error: null };
        }
        const row = roster.find(advisor => advisor.id === args.roster_id && !advisor.user_id);
        if (!row) return { data: null, error: { code: 'PT409' } };
        row.user_id = account.user_id;
        return { data: row.id, error: null };
      }
    })
  };
})();
