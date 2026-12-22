import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { openSignIn, openWorkspace } from './workspace-fixture.mjs';

const clinic = (page, id) => page.locator(`input[name="call-state"][value="${id}"] + span`);
const treatment = (page, id) => page.locator(`[data-treatment-guide="${id}"]`);

test('a manager can update the selected clinic and see the same contact across tools', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'hours-title');
  const manage = page.getByRole('link', { name: 'Manage clinic data' });
  const edit = page.getByRole('button', { name: 'Edit Chelsea contact' });
  await expect(edit).toBeHidden();
  await clinic(page, 'NY').click();
  await manage.click();
  await page.getByLabel('Clinic to manage').selectOption('CHELSEA');
  await expect(page.locator('input[name=call-state][value=NY]')).toBeChecked();
  await expect(page.locator('#clinic-management-selected')).toHaveText('Chelsea');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/clinic-picker.png' });
  await expect(page.getByRole('button', { name: /^Edit .* contact$/ })).toHaveCount(1);
  await expect(page.locator('#clinic-management-insurance-scope')).toContainText('New Hyde Park and Chelsea');
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Edit clinic contact' });
  await expect(dialog.getByLabel('Phone number')).toHaveValue('212-555-0103');
  await dialog.getByLabel('Phone number').fill('212-555-0199');
  await dialog.getByLabel('Address').fill('200 Example Avenue, Chelsea');
  await dialog.getByRole('button', { name: 'Save contact' }).click();
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(page.locator('#manage-clinic-contacts')).toContainText('200 Example Avenue, Chelsea');
  await clinic(page, 'CHELSEA').click();
  await expect(page.locator('#context-phone')).toHaveText('212-555-0199');

  await page.getByLabel('Workspace view').selectOption('advisor');
  await page.keyboard.press('Escape');
  await expect(manage).toBeHidden();
  await expect(page).toHaveURL(/#insurance-title$/);
  await page.getByRole('link', { name: 'Hours & contacts' }).click();
  await expect(page.locator('#hours-list')).toContainText('200 Example Avenue, Chelsea');
  await expect(edit).toBeHidden();
  await page.getByRole('link', { name: 'Messages', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Selected message' })).toContainText('212-555-0199');
  await page.getByRole('link', { name: 'Travel & transport' }).click();
  await page.locator('#travel-origin').fill('10001');
  await page.getByRole('button', { name: 'Find directions' }).click();
  await expect(page.getByRole('link', { name: /^Open directions to Chelsea/ }))
    .toHaveAttribute('href', /destination=200\+Example\+Avenue/);
});

test('clinic opening hours update both advisor displays and hide editing in advisor view', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'hours-title');
  await page.clock.setFixedTime(new Date('2026-11-17T16:00:00Z'));
  await clinic(page, 'CHELSEA').click();
  await expect(page.locator('#fab-hours')).toContainText('Closed');
  await page.getByRole('link', { name: 'Manage clinic data' }).click();
  await page.getByLabel('Clinic to manage').selectOption('CHELSEA');
  const edit = page.locator('[data-edit-clinic-hours="CHELSEA"]');
  await edit.click();
  const dialog = page.getByRole('dialog');
  const tuesday = dialog.getByRole('switch', { name: 'Tuesday open' });
  await expect(tuesday).not.toBeChecked();
  await expect(dialog.getByLabel('Tuesday opens')).toBeHidden();
  await tuesday.check();
  await dialog.getByLabel('Tuesday opens').fill('11:00');
  await dialog.getByLabel('Tuesday closes').fill('10:00');
  await dialog.getByRole('button', { name: 'Save opening hours' }).click();
  await expect(dialog.getByRole('status')).toContainText('Closing time must be after opening time');
  await dialog.getByLabel('Tuesday closes').fill('15:30');
  await dialog.getByRole('button', { name: 'Save opening hours' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('#fab-hours')).toHaveText('Tue 11:00 AM-3:30 PM');

  await page.getByLabel('Workspace view').selectOption('advisor');
  await page.keyboard.press('Escape');
  await expect(edit).toBeHidden();
  await page.getByRole('link', { name: 'Hours & contacts' }).click();
  await expect(page.locator('#hours-list [data-weekday="Tuesday"]')).toContainText('11:00 AM - 3:30 PM');
});

test('owners can change access and must confirm deleting another account', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'owner'; });
  await openWorkspace(page, 'dark', 'manage-users-title');
  const morgan = page.getByRole('row', { name: /morgan@example.test/ });
  await morgan.getByRole('button', { name: 'Change access for Morgan' }).click();
  const access = page.getByRole('dialog', { name: 'Change access level' });
  await access.getByLabel('Access level').selectOption('manager');
  await access.getByRole('button', { name: 'Save access' }).click();
  await expect(morgan).toContainText('Manager');
  await expect(page.getByRole('button', { name: 'Delete for Alex' })).toHaveCount(0);

  const confirm = page.getByRole('dialog', { name: 'Delete staff account' });
  await morgan.getByRole('button', { name: 'Delete for Morgan' }).click();
  await expect(confirm).toContainText('morgan@example.test');
  await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(morgan).toBeVisible();
  await morgan.getByRole('button', { name: 'Delete for Morgan' }).click();
  await confirm.getByRole('button', { name: 'Delete account' }).click();
  await expect(morgan).toHaveCount(0);
});

test('managers can invite an advisor and see pending setup', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'advisor-hours-title');
  const invitations = page.locator('#advisor-invitations .advisor-invitations');
  await expect(invitations).toBeHidden();
  const manageUsers = page.getByRole('link', { name: 'Manage users' });
  await manageUsers.click();
  await expect(page).toHaveURL(/#manage-users-title$/);
  await expect(page.getByRole('row', { name: /morgan@example.test/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete for Morgan' })).toHaveCount(0);
  await invitations.getByLabel('Work email').fill('future-advisor@example.test');
  await invitations.getByRole('button', { name: 'Invite advisor' }).click();
  await expect(invitations.getByRole('status')).toHaveText('Invitation sent.');
  await expect(invitations.getByRole('listitem')).toContainText('future-advisor@example.test');
  await expect(invitations.getByRole('listitem')).toContainText('Awaiting setup');

  await page.getByLabel('Workspace view').selectOption('advisor');
  await page.keyboard.press('Escape');
  await expect(invitations).toBeHidden();
  await expect(manageUsers).toBeHidden();
  await expect(page).toHaveURL(/#insurance-title$/);
});

test('managers can link an existing schedule and add an advisor account to the roster', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'advisor-hours-title');
  const taylor = page.getByRole('row', { name: /Taylor/ });
  await taylor.getByRole('button', { name: 'Link account for Taylor' }).click();
  const link = page.getByRole('dialog', { name: 'Link account for Taylor' });
  await link.getByLabel('Advisor email').fill('taylor@example.test');
  if (process.env.RENUE_UX_SCREENSHOTS) await link.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/link-advisor-actions.png' });
  await link.getByRole('button', { name: 'Link account' }).click();
  await expect(link).toBeHidden();
  await expect(taylor).toContainText('9:15 AM – 5:30 PM');
  await expect(taylor.getByRole('button', { name: 'Link account for Taylor' })).toHaveCount(0);

  const addButton = page.getByRole('button', { name: 'Add advisor', exact: true });
  await addButton.click();
  const add = page.getByRole('dialog', { name: 'Add advisor' });
  await add.getByLabel('Advisor email').fill('unknown@example.test');
  await add.getByRole('button', { name: 'Add advisor', exact: true }).click();
  await expect(add.getByRole('status')).toContainText('No existing advisor account');
  await add.getByLabel('Advisor email').fill('jordan@example.test');
  if (process.env.RENUE_UX_SCREENSHOTS) await add.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/add-advisor-actions.png' });
  await add.getByRole('button', { name: 'Add advisor', exact: true }).click();
  const hours = page.getByRole('dialog', { name: 'Edit Jordan’s hours' });
  await expect(hours).toBeVisible();
  const jordan = page.getByRole('row', { name: /Jordan/ });
  await expect(jordan).toContainText('Hours need to be set');
  await expect(hours.getByRole('switch', { name: 'Monday working' })).not.toBeChecked();
  await hours.getByRole('switch', { name: 'Monday working' }).check();
  await hours.getByLabel('Monday start').fill('09:00');
  await hours.getByLabel('Monday end').fill('17:00');
  await hours.getByRole('button', { name: 'Save hours' }).click();
  await expect(hours).toBeHidden();
  await expect(jordan).toContainText('9:00 AM – 5:00 PM');
  await expect(jordan).not.toContainText('Hours need to be set');

  await page.getByLabel('Workspace view').selectOption('advisor');
  await page.keyboard.press('Escape');
  await expect(addButton).toBeHidden();
});

test('a manager can edit Chelsea IV ketamine pricing for the treatment guide', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'dark');
  await page.getByRole('link', { name: 'Manage clinic data' }).click();
  await page.getByLabel('Clinic to manage').selectOption('CHELSEA');
  const edit = page.getByRole('button', { name: 'Edit Chelsea prices' });
  await edit.click();
  const dialog = page.getByRole('dialog', { name: 'Edit Chelsea prices' });
  await expect(dialog.getByLabel('Chelsea opening sale (USD)')).toHaveValue('400');
  await dialog.getByLabel('Chelsea opening sale (USD)').fill('425.50');
  await dialog.getByRole('button', { name: 'Save prices' }).click();
  await expect(dialog).toBeHidden();
  await expect(edit).toBeFocused();
  await expect(page.locator('#treatment-pricing-table').getByRole('row', { name: /Chelsea/ }))
    .toContainText('$425.50');
  await page.getByRole('link', { name: 'Treatment guide' }).click();
  await clinic(page, 'CHELSEA').click();
  await expect(page.locator('.guide-facts')).toContainText('$425.50 per session');
  await clinic(page, 'NJ').click();
  await expect(page.locator('.guide-facts')).toContainText('$475 per session');
  await expect(page.locator('.guide-facts')).not.toContainText('$425.50');
});

test('managers can switch between management and advisor views', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'messages-title');
  const nav = page.getByRole('navigation', { name: 'Workspace tools' });
  const mode = page.getByLabel('Workspace view');
  await expect(page).toHaveURL(/#insurance-title$/);
  await expect(nav.getByRole('link').first()).toHaveText('Manage templates');
  await expect(nav.getByRole('link', { name: 'Messages', exact: true })).toBeHidden();
  await expect(nav.getByRole('link', { name: 'Voicemail scripts', exact: true })).toBeHidden();
  await page.keyboard.press('Control+k');
  await page.locator('#workspace-search').fill('Clinic callback');
  await expect(page.locator('#workspace-search-items').getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await nav.getByRole('link', { name: 'Advisor hours' }).click();
  await expect(page.getByRole('button', { name: 'Edit hours for Morgan' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit hours for Morgan' }).click();
  const hours = page.getByRole('dialog', { name: /Edit Morgan/ });
  const monday = hours.getByRole('switch', { name: 'Monday working' });
  const start = hours.getByLabel('Monday start');
  await expect(hours.getByRole('switch', { name: 'Sunday working' })).not.toBeChecked();
  await expect(hours.getByLabel('Sunday start')).toBeHidden();
  await expect(start).toHaveValue('10:00');
  await monday.click();
  await expect(start).toBeHidden();
  await monday.click();
  await expect(start).toHaveValue('10:00');
  await hours.getByRole('button', { name: 'Cancel' }).click();
  await expect(mode).toHaveValue('manager');
  await mode.selectOption('advisor');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Edit hours for Morgan' })).toHaveCount(0);
  await expect(nav.getByRole('link').first()).toHaveText('Insurance');
  await expect(nav.getByRole('link', { name: 'Voicemail scripts', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: 'Messages', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Selected message' })).toBeVisible();

  await mode.selectOption('manager');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/#insurance-title$/);
  await nav.getByRole('link', { name: 'Advisor hours' }).click();
  await expect(page.getByRole('button', { name: 'Edit hours for Morgan' })).toBeVisible();
});

test('staff sign-in, password visibility and sign-out keep the workspace gated', async ({ page }) => {
  await openSignIn(page, 'light');
  await expect(page.locator('.workspace-shell')).toBeHidden();
  const password = page.locator('#sign-in-password');
  await password.fill('fixture-only');
  await page.getByRole('button', { name: 'Show password' }).click();
  await expect(password).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide password' }).click();
  await expect(password).toHaveAttribute('type', 'password');
  await page.getByRole('textbox', { name: 'Email' }).fill('alex@example.test');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('#staff-account')).toHaveText('Alex · Advisor');
  const account = page.getByRole('button', { name: 'Account options' });
  await account.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#workspace-account-menu')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#workspace-account-menu')).toBeHidden();
  await expect(account).toBeFocused();
  await account.click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('.workspace-shell')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Staff sign-in' })).toBeVisible();
});

test('guide keeps clinic pricing, treatment selection and browser history', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openWorkspace(page, 'light');
  await clinic(page, 'CHELSEA').click();
  await expect(page.locator('#context-phone')).toHaveText('212-555-0103');
  await expect(page.locator('.guide-facts')).toContainText('$400 per session');
  await clinic(page, 'NJ').click();
  await expect(page.locator('.guide-facts')).toContainText('$475 per session');
  await expect(page.locator('.guide-facts')).not.toContainText('$400');
  await clinic(page, 'FL').click();
  await expect(page.locator('.guide-facts')).toContainText('No IVK pricing listed');
  await treatment(page, 'spravato').click();
  await expect(treatment(page, 'spravato')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.guide-facts')).toContainText('Observation');
  await treatment(page, 'tms').click();
  await expect(page.locator('.guide-heading h3')).toContainText('TMS');
  await page.getByRole('button', { name: 'Clinic insurance rules' }).click();
  await expect(page).toHaveURL(/#insurance-title$/);
  await page.goBack();
  await expect(page.locator('.guide-heading h3')).toContainText('TMS');
  await page.goForward();
  await expect(page.locator('#workspace-view-title')).toHaveText('Insurance');
  expect(errors).toEqual([]);
});

test('search shortcut and workspace preferences survive navigation and reload', async ({ page }) => {
  await openWorkspace(page, 'light');
  await clinic(page, 'CHELSEA').click();
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.getByRole('button', { name: 'Account options' }).click();
  const themeSwitch = page.getByRole('switch', { name: 'Dark mode' });
  await themeSwitch.focus();
  await page.keyboard.press('Space');
  await expect(themeSwitch).toBeChecked();
  await page.keyboard.press('Escape');
  await page.locator('#workspace-main').focus();
  await page.keyboard.press('Slash');
  const search = page.locator('#workspace-search');
  await expect(search).toBeFocused();
  await search.fill('Spravato');
  const palette = page.getByRole('dialog', { name: 'Search workspace' });
  await expect(palette).toBeVisible();
  await expect(search).toHaveRole('combobox');
  await palette.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(palette.getByRole('group', { name: 'Suggested for intake' })).toBeVisible();
  await expect(palette.getByRole('button', { name: 'Clear search' })).toBeHidden();
  await search.fill('Spravato');
  await expect(page.locator('[data-workspace-view="treatment-title"]')).toBeVisible();
  await expect(palette.getByRole('option').first()).toHaveText(/Spravato.*Treatment guide/);
  await expect(palette.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(palette.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowUp');
  await expect(palette.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(page.locator('#workspace-main')).toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(search).toBeFocused();
  await search.fill('Spravato');
  await page.keyboard.press('Enter');
  await expect(palette).toBeHidden();
  await expect(treatment(page, 'spravato')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('#sidebar-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('input[value="CHELSEA"]')).toBeChecked();
});

test('messages keep the existing sort choices, card drag and selected preview', async ({ page }) => {
  await openWorkspace(page, 'dark', 'messages-title');
  const sort = page.locator('#message-sort');
  const cards = page.locator('#messages-grid [data-select-message]');
  await expect(cards.first()).toBeVisible();
  await expect(sort).toHaveValue('default');
  await expect(cards.first()).toHaveAttribute('draggable', 'true');
  const second = await cards.nth(1).textContent();
  await cards.first().dragTo(cards.nth(1));
  await expect(cards.first()).toHaveText(second);
  await cards.first().click();
  await expect(cards.first()).toHaveAttribute('aria-pressed', 'true');
  await sort.selectOption('most-copied');
  await expect(page.locator('#messages-grid [draggable]')).toHaveCount(0);
  await sort.selectOption('default');
  await expect(cards.first()).toHaveText(second);
});

test('message personalisation keeps the modal and clipboard action', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWorkspace(page, 'light', 'messages-title');
  const copy = page.getByRole('button', { name: 'Personalise & copy' });
  await copy.click();
  await expect(page.locator('#toast')).toHaveText('Select a clinic at the top to use its phone number.');
  await clinic(page, 'CHELSEA').click();
  await copy.click();
  const form = page.getByRole('dialog', { name: 'Personalise message' });
  await expect(form).toBeVisible();
  await expect(form.getByLabel('Patient name')).toBeFocused();
  await form.getByLabel('Patient name').fill('Test Patient');
  await form.getByRole('button', { name: 'Copy Message' }).click();
  await expect(form).toBeHidden();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('Hi Test Patient,');
  expect(copied).toContain('Alex');
});

test('Insurance keeps clinic-specific rules, filters and Florida service guidance', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await openWorkspace(page, 'light', 'insurance-title');
  const find = page.getByRole('searchbox', { name: 'Find an insurer' });
  await expect(page.getByText('Select a clinic in the call location picker')).toBeVisible();
  await clinic(page, 'CHELSEA').click();
  await find.fill('Fidelis');
  await expect(page.locator('#insurance-search-status')).toContainText('match');
  await expect(page.getByRole('cell').first().getByText('Fidelis Medicaid / UHC Medicaid', { exact: true })).toBeVisible();
  await expect(page.getByRole('cell').first().locator('li:visible').filter({ hasNotText: /Fidelis/i })).toHaveCount(0);
  await find.clear();
  await clinic(page, 'FL').click();
  await expect(page.getByRole('button', { name: 'TMS', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'SPR', exact: true }).click();
  await expect(page.getByRole('button', { name: 'SPR', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Tricare — go TMS route')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
});

test('clinic contact copy buttons work independently from the phone link', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openWorkspace(page, 'dark');
  const phoneCopy = page.getByRole('button', { name: 'Copy clinic phone number' });
  const addressCopy = page.getByRole('button', { name: 'Copy clinic address' });
  await expect(phoneCopy).toBeHidden();
  await expect(addressCopy).toBeHidden();
  await clinic(page, 'CHELSEA').click();
  await expect(page.locator('#context-phone')).toHaveAttribute('href', 'tel:2125550103');
  await phoneCopy.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('212-555-0103');
  await addressCopy.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('100 Example Avenue, Chelsea');
});

test('Voicemail scripts remain selectable, read aloud, and free of copy controls', async ({ page }) => {
  await openWorkspace(page, 'dark', 'voicemail-title');
  const scripts = page.locator('[data-select-voicemail]');
  const selected = page.getByRole('article', { name: 'Selected voicemail' });
  await expect(scripts.nth(1)).toBeVisible();
  await scripts.nth(1).click();
  await expect(scripts.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(selected.getByText('Read aloud', { exact: true })).toBeVisible();
  await expect(selected.locator('.voicemail-body')).not.toBeEmpty();
  await expect(selected.getByRole('button', { name: /copy/i })).toHaveCount(0);
});

test('Resources filter and provide direct links', async ({ page }) => {
  await openWorkspace(page, 'dark', 'resources-title');
  const cards = page.locator('#resources-list article');
  await expect(cards.first()).toBeVisible();
  await page.locator('#resource-category').selectOption('Education');
  await expect(cards.first().locator('.resource-tags')).toContainText('Education');
  await expect(cards.first().getByRole('link', { name: 'Open link' })).toHaveAttribute('href', /^https:\/\//);
  await expect(cards.first().getByRole('button', { name: 'Copy link' })).toHaveCount(0);
  await page.locator('#resource-search').fill('zz-no-matches');
  await expect(page.getByText('No matching resources', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(cards.first()).toBeVisible();
});

test('Hours, contacts and advisor schedules keep clinic context and permissions', async ({ page }) => {
  await openWorkspace(page, 'light', 'hours-title');
  await clinic(page, 'CHELSEA').click();
  await expect(page.locator('#hours-list')).toContainText('Chelsea');
  await expect(page.locator('#hours-list [aria-current="date"]')).toContainText('Monday');
  await page.locator('#company-emails summary').click();
  await expect(page.getByRole('link', { name: 'intake@example.test' })).toBeVisible();
  await page.getByRole('link', { name: 'Advisor hours' }).click();
  await expect(page.getByRole('rowheader', { name: 'Alex You' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit hours for/ })).toHaveCount(0);
});

test('Travel routes, financing and Vitamins retain their existing controls', async ({ page }) => {
  await openWorkspace(page, 'dark', 'travel-title');
  await page.locator('#travel-origin').fill('10001');
  await page.locator('#travel-mode').selectOption('transit');
  await page.getByRole('button', { name: 'Find directions' }).click();
  await expect(page.getByRole('link', { name: /^Open directions to Chelsea/ })).toHaveAttribute('href', /origin=10001.*travelmode=transit/);
  await page.getByRole('link', { name: 'Financing' }).click();
  await expect(page.getByRole('button', { name: 'Copy CareCredit link' })).toBeVisible();
  await page.getByRole('link', { name: 'Vitamins & IV' }).click();
  await page.locator('#menu-sort').selectOption('price-low');
  const prices = (await page.locator('.treatment-price').allTextContents()).map(text => Number(text.slice(1)));
  expect(prices.length).toBeGreaterThan(1);
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
  await page.getByRole('button', { name: 'Expand descriptions' }).click();
  await expect(page.locator('.vitamin-card details').first()).toHaveAttribute('open', '');
});

test('Template management keeps both editor dialogs and the community tab', async ({ page }) => {
  await openWorkspace(page, 'light', 'templates-title');
  const newTemplate = page.getByRole('button', { name: 'New template' });
  await newTemplate.click();
  let editor = page.getByRole('dialog', { name: 'New template' });
  await expect(editor.getByLabel('Template text')).toBeVisible();
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Voicemail scripts', exact: true }).click();
  await newTemplate.click();
  editor = page.getByRole('dialog', { name: 'New template' });
  await expect(editor.getByLabel('Template text')).toBeVisible();
  await editor.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Community' }).click();
  await expect(page.getByRole('heading', { name: 'Template library' })).toBeVisible();
});

for (const theme of ['light', 'dark']) {
  for (const viewport of [{ width: 1440, height: 1000 }, { width: 1024, height: 768 }]) {
    test(`Treatment Guide ${theme} at ${viewport.width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize(viewport);
      await openWorkspace(page, theme);
      await clinic(page, 'CHELSEA').click();
      await expect(page.locator('.guide-facts')).toContainText('$400 per session');
      await expect(page.locator('#context-phone')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(viewport.width);
      const name = `treatment-${theme}-${viewport.width}.png`;
      if (process.platform === 'darwin') {
        await expect(page).toHaveScreenshot(name, { fullPage: true });
      } else {
        await page.screenshot({ path: testInfo.outputPath(name), fullPage: true });
      }
    });
  }
}

test('resource edits refresh the list and workspace search and are hidden in advisor view', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureDashboardResources = [{
      id: 1, revision: 0, title: 'Example form', category: 'Forms',
      url: 'https://example.test/form.pdf', format: 'pdf', stage: '', note: 'Original instructions'
    }];
  });
  await openWorkspace(page, 'light', 'resources-title');
  await page.getByRole('button', { name: 'Edit resource' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit resource' });
  await dialog.getByLabel('Title').fill('Updated handover form');
  await dialog.getByLabel('Notes').fill('Give this to the scheduling team');
  await dialog.getByRole('button', { name: 'Save resource' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Updated handover form' })).toBeVisible();
  await page.locator('#workspace-search-trigger').click();
  await page.locator('#workspace-search').fill('scheduling team');
  await page.getByRole('option', { name: /Updated handover form/ }).click();
  await expect(page.getByRole('heading', { name: 'Updated handover form' })).toBeVisible();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('button', { name: 'Edit resource' })).toHaveCount(0);
  await page.reload();
  await page.locator('#staff-sign-in input[name=email]').fill('alex@example.test');
  await page.locator('#sign-in-password').fill('fixture-only');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.locator('#workspace-view-mode')).toHaveValue('advisor');
  await expect(page.getByRole('button', { name: 'Edit resource' })).toHaveCount(0);
});

test('managers can add resources, archive them from search, and restore them', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureDashboardResources = [];
  });
  await openWorkspace(page, 'light', 'resources-title');
  await page.getByRole('button', { name: 'Add resource' }).click();
  const add = page.getByRole('dialog', { name: 'Add resource' });
  await add.getByLabel('Title').fill('Scheduling checklist');
  await add.getByLabel('Link', { exact: true }).fill('https://example.test/checklist');
  await add.getByRole('button', { name: 'Save resource' }).click();
  const heading = page.getByRole('heading', { name: 'Scheduling checklist' });
  await expect(heading).toBeVisible();

  await page.getByRole('button', { name: 'Edit resource' }).click();
  await page.getByRole('button', { name: 'Archive resource' }).click();
  await page.locator('#resource-confirm').getByRole('button', { name: 'Archive resource' }).click();
  await expect(heading).toBeHidden();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Scheduling checklist');
  await expect(page.getByRole('option', { name: /Scheduling checklist/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Show archived' }).click();
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'Manage archived resource' }).click();
  await page.getByRole('button', { name: 'Restore resource' }).click();
  await page.locator('#resource-confirm').getByRole('button', { name: 'Restore resource' }).click();
  await expect(heading).toBeHidden();
  await page.getByRole('button', { name: 'Show active' }).click();
  await expect(heading).toBeVisible();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Scheduling checklist');
  await expect(page.getByRole('option', { name: /Scheduling checklist/ })).toBeVisible();
});

test('managers can move New York insurers between scheduling rules and search the saved result', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureInsuranceRules = [{
      state: 'NY', revision: 0, rules: {
        inNetwork: ['Example Health'], outOfNetwork: [],
        outOfNetworkWithBenefits: [], consultOnly: [], doNotSchedule: []
      }
    }];
  });
  await openWorkspace(page, 'light', 'insurance-title');
  await clinic(page, 'NY').click();
  await page.getByRole('button', { name: 'Edit insurance rules' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit insurance rules' });
  await expect(dialog).toContainText('New Hyde Park and Chelsea');
  await dialog.getByRole('button', { name: 'Actions for Example Health' }).click();
  await dialog.getByRole('combobox', { name: 'Move insurer' }).selectOption('consultOnly');
  await expect(dialog.getByRole('button', { name: 'Actions for Example Health' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Add insurer to IVK consultation only' }).click();
  await dialog.getByLabel('New insurer name', { exact: true }).fill('New Example Plan');
  await dialog.getByRole('button', { name: 'Save insurance rules' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.insurance-table tbody td').last()).toContainText('Example Health');

  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('New Example Plan');
  const matches = page.getByRole('option', { name: /New Example Plan.*IVK consultation/ });
  await expect(matches).toHaveCount(2);
  await matches.filter({ hasText: 'Chelsea' }).click();
  await expect(page.locator('.insurance-table tbody td').last()).toContainText('New Example Plan');
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('button', { name: 'Edit insurance rules' })).toBeHidden();
  await expect(page.locator('.insurance-table tbody td').last()).toContainText('New Example Plan');
});

test('a manager can preview and save a shared default message for advisor search', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'templates-title');
  await page.getByRole('button', { name: 'Edit shared message: Initial Follow-Up' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit shared message' });
  await editor.getByLabel('Title').fill('Shared scheduling follow-up');
  await editor.getByLabel('Clinic').selectOption('CHELSEA');
  const message = editor.getByLabel('Message', { exact: true });
  await message.fill('Hi @pat');
  await expect(editor.getByRole('option', { name: /Patient name/ })).toBeVisible();
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-message-draft.png' });
  await message.press('Enter');
  await expect(message).toHaveValue('Hi @patient');
  await message.fill('Hi @patient, your appointment is @appointment.');
  await editor.getByRole('button', { name: 'Preview as advisor' }).click();
  await expect(message).toBeHidden();
  await expect(editor.locator('.shared-message-preview')).toHaveText('Hi Sam, your appointment is Tuesday at 2:00 PM.');
  await expect(editor.getByRole('heading', { name: 'Shared scheduling follow-up' })).toBeVisible();
  await expect(editor.getByLabel('Advisor preview')).toContainText('Visible to advisors for Chelsea.');
  if (process.env.RENUE_UX_SCREENSHOTS) await editor.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-message.png' });
  await editor.getByRole('button', { name: 'Save shared message' }).click();
  await expect(editor).toBeHidden();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('heading', { name: 'Shared default messages' })).toBeHidden();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Shared scheduling follow-up');
  await page.getByRole('option', { name: /Shared scheduling follow-up.*Chelsea/ }).click();
  await expect(page.getByRole('article', { name: 'Selected message' })).toContainText('Shared scheduling follow-up');
});

test('bulk advisor hours can be mixed with individual days before saving', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'advisor-hours-title');
  await page.getByRole('button', { name: 'Edit hours for Morgan' }).click();
  const dialog = page.getByRole('dialog', { name: /Edit Morgan/ });
  await dialog.getByText('Apply hours to multiple days').click();
  await dialog.getByRole('button', { name: 'Select weekdays' }).click();
  await dialog.getByLabel('Start time', { exact: true }).fill('09:00');
  await dialog.getByLabel('End time', { exact: true }).fill('17:00');
  await dialog.getByRole('button', { name: 'Apply hours', exact: true }).click();
  await expect(dialog.getByRole('switch', { name: 'Thursday working' })).toBeChecked();
  await expect(dialog.getByLabel('Thursday start')).toHaveValue('09:00');
  await expect(dialog.getByRole('switch', { name: 'Saturday working' })).not.toBeChecked();
  await dialog.getByLabel('Friday start').fill('07:00');
  await dialog.getByLabel('Friday end').fill('15:00');
  await dialog.getByRole('button', { name: 'Save hours' }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Morgan' }) });
  await expect(row).toContainText('9:00 AM');
  await expect(row).toContainText('7:00 AM');
});

test('manager template management creates shared messages and separates advisor contributions', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'templates-title');
  await expect(page.getByRole('heading', { name: 'My messages' })).toBeHidden();
  await page.getByRole('button', { name: 'New shared message' }).click();
  const editor = page.getByRole('dialog', { name: 'New shared message' });
  await editor.getByLabel('Title').fill('Shared intake follow-up');
  await editor.getByLabel('Message', { exact: true }).fill('Hi @patient, thank you for calling.');
  await editor.getByRole('button', { name: 'Save shared message' }).click();
  await expect(page.getByRole('button', { name: 'Edit shared message: Shared intake follow-up' })).toBeVisible();

  await page.getByRole('button', { name: 'Advisor contributions' }).click();
  await expect(page.getByText('No staff contributions to show.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Company default/ })).toHaveCount(0);
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('button', { name: 'Community' })).toBeVisible();
  await page.getByRole('button', { name: /Company default/ }).click();
  await expect(page.locator('#community-template-list').getByText('Shared intake follow-up', { exact: true })).toBeVisible();
});

test('shared voicemail scripts are editable in Manager view and searchable in Advisor view', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'templates-title');
  await page.getByRole('button', { name: 'Voicemail scripts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My voicemail scripts' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit shared voicemail script: Online Form' })).toBeVisible();
  await page.getByRole('button', { name: 'New shared voicemail script' }).click();
  const editor = page.getByRole('dialog', { name: 'New shared voicemail script' });
  await editor.getByLabel('Title').fill('Shared callback script');
  await editor.getByLabel('Script', { exact: true }).fill('This is @me from Renue Wellness.');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-voicemail-draft.png' });
  await editor.getByRole('button', { name: 'Preview as advisor' }).click();
  await expect(editor.locator('.shared-message-preview')).toHaveText('This is Alex from Renue Wellness.');
  await expect(editor.getByLabel('Advisor preview')).toContainText('Visible to advisors for all clinics.');
  await expect(editor.locator('.voicemail-body p')).toBeVisible();
  if (process.env.RENUE_UX_SCREENSHOTS) await editor.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-voicemail.png' });
  await editor.getByRole('button', { name: 'Save shared voicemail script' }).click();
  await expect(editor).toBeHidden();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('heading', { name: 'Shared default voicemail scripts' })).toBeHidden();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Shared callback script');
  await page.getByRole('option', { name: /Shared callback script/ }).click();
  await expect(page.getByRole('article', { name: 'Selected voicemail' })).toContainText('This is Alex from Renue Wellness.');
});

test('managers can add, archive and restore a clinic across the workspace', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'manage-clinic-data-title');
  await page.getByRole('button', { name: 'Add clinic' }).click();
  const dialog = page.getByRole('dialog', { name: 'Add clinic' });
  await dialog.getByLabel('Clinic name').fill('Test Clinic');
  await dialog.getByLabel('Address').fill('100 Test Avenue');
  await dialog.getByLabel('Phone number').fill('212-555-0190');
  await dialog.getByLabel('Insurance rules').selectOption('NJ');
  await dialog.getByRole('button', { name: 'Add clinic' }).click();
  await expect(page.getByLabel('Clinic to manage')).toHaveValue('CLINIC-FIXTURE');
  await expect(page.getByRole('button', { name: 'Edit opening hours for Test Clinic' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit Test Clinic prices' })).toBeVisible();
  await clinic(page, 'CLINIC-FIXTURE').click();
  await expect(page.locator('#context-address')).toHaveText('100 Test Avenue');
  await page.getByRole('button', { name: 'Edit Test Clinic contact' }).click();
  const profile = page.getByRole('dialog', { name: 'Edit clinic contact' });
  await profile.getByLabel('Clinic name').fill('Updated Test Clinic');
  await profile.getByLabel('Insurance rules').selectOption('FL');
  await profile.getByLabel('Local time zone').selectOption('America/Chicago');
  await profile.getByRole('button', { name: 'Save contact' }).click();
  await expect(clinic(page, 'CLINIC-FIXTURE')).toHaveText('FL · Updated Test Clinic');
  await expect(page.locator('.clock-label')).toHaveText('Updated Test Clinic');

  page.once('dialog', confirmation => confirmation.accept());
  await page.getByRole('button', { name: 'Archive clinic' }).click();
  await expect(clinic(page, 'CLINIC-FIXTURE')).toHaveCount(0);
  await expect(page.locator('#context-address')).not.toHaveText('100 Test Avenue');
  await expect(page.locator('#clinic-management-insurance-link')).toBeHidden();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Test Clinic');
  await expect(page.locator('#workspace-search-items').getByRole('option')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Restore clinic' }).click();
  await expect(clinic(page, 'CLINIC-FIXTURE')).toBeVisible();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Test Clinic');
  await expect(page.getByRole('option', { name: /Test Clinic.*Hours/ })).toBeVisible();
});

test('managers can save inline treatment guide content for advisor search', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'treatment-title');
  await page.getByRole('button', { name: /^Edit Summary:/ }).click();
  const editor = page.locator('.guide-inline-editor');
  await editor.getByLabel('Summary').fill('Updated scheduling reference');
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toBeHidden();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('button', { name: /^Edit Summary:/ })).toBeHidden();
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Updated scheduling reference');
  await page.getByRole('option', { name: /IV ketamine/ }).click();
  await expect(page.locator('#treatment-guide-content')).toContainText('Updated scheduling reference');
});

test('shared detail edits reach advisor contacts and resource links', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'manage-clinic-data-title');
  await page.getByRole('button', { name: 'Edit Company website' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Company website').fill('https://updated.example.test');
  if (process.env.RENUE_UX_SCREENSHOTS) await dialog.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-link-actions.png' });
  await dialog.getByRole('button', { name: 'Save link' }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Edit Intake support' }).click();
  await dialog.getByLabel('Email address').fill('updated-intake@example.test');
  if (process.env.RENUE_UX_SCREENSHOTS) await dialog.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-email-actions.png' });
  await dialog.getByRole('button', { name: 'Save email' }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole('button', { name: 'Edit Access-A-Ride phone' }).click();
  await expect(dialog.getByRole('button', { name: 'Save number' })).toBeVisible();
  if (process.env.RENUE_UX_SCREENSHOTS) await dialog.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/shared-phone-actions.png' });
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.getByLabel('Workspace view').selectOption('advisor');
  await page.getByRole('link', { name: 'Hours & contacts' }).click();
  await page.locator('#company-emails summary').click();
  await expect(page.getByRole('link', { name: 'updated-intake@example.test' })).toBeVisible();
  await page.getByRole('link', { name: 'Resources', exact: true }).click();
  await expect(page.locator('#resources-list a[href="https://updated.example.test"]')).toBeVisible();
});

test('Managers can preview and save an IV catalog item for Advisor view and search', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'vitamins-title');
  await clinic(page, 'CHELSEA').click();
  const chelsea = page.locator('input[name="call-state"][value="CHELSEA"]');
  await expect(chelsea).toBeChecked();
  await page.getByRole('button', { name: 'Edit Immunity', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit Immunity' });
  await expect(editor).toHaveAccessibleDescription(/Paramus, NJ Vitamins & IV menu/);
  await expect(editor.locator('#vitamin-editor-scope')).toBeInViewport();
  await editor.getByLabel('Name', { exact: true }).fill('Updated Immunity');
  await editor.getByLabel('Price (USD)').fill('205.50');
  await editor.getByLabel('Summary').fill('Updated catalog summary');
  await editor.getByLabel('Ingredients').fill('Example ingredient');
  await editor.getByLabel('Benefits').fill('Example benefit');
  await expect(editor.getByLabel('Advisor preview')).toBeVisible();
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/vitamins-editor.png' });
  await expect(editor.locator('#vitamin-editor-preview')).toContainText('Example ingredient');
  await editor.getByRole('button', { name: 'Save item' }).click();
  await expect(editor).toBeHidden();
  await expect(chelsea).toBeChecked();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('button', { name: 'Edit Updated Immunity', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Example benefit');
  await page.getByRole('option', { name: /Updated Immunity/ }).click();
  await expect(page.locator('#vitamin-grid')).toContainText('Updated Immunity');
  await expect(page.locator('#vitamin-grid')).toContainText('Updated catalog summary');
});

test('manager edits financing guidance twice as plain text', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'financing-title');
  const edit = page.getByRole('button', { name: 'Edit CareCredit', exact: true });
  const dialog = page.getByRole('dialog');
  for (const value of ['First draft', '<b>Updated</b>']) {
    await edit.click();
    await expect(dialog.getByRole('group', { name: 'Guidance shown to advisors' })).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Application link' })).toBeVisible();
    await dialog.getByLabel('What it is').fill(value);
    await expect(dialog.locator('.template-toolbar button').first()).toHaveText('Save guidance');
    if (process.env.RENUE_UX_SCREENSHOTS) await dialog.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/financing-actions.png' });
    await dialog.getByText('Save guidance').click();
    await expect(page.getByText(value, { exact: false }).first()).toBeVisible();
  }
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(edit).toBeHidden();
  await expect(page.getByText('<b>Updated</b>').first()).toBeVisible();
});

test('manager edits travel guidance twice as plain text', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'travel-title');
  const edit = page.getByRole('button', { name: 'Edit Access-A-Ride', exact: true });
  const dialog = page.getByRole('dialog');
  for (const value of ['First draft', '<b>Updated</b>']) {
    await edit.click();
    await dialog.getByLabel('Coverage').fill(value);
    await expect(dialog.locator('.template-toolbar button').first()).toHaveText('Save guidance');
    if (process.env.RENUE_UX_SCREENSHOTS) await dialog.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/travel-actions.png' });
    await dialog.getByText('Save guidance').click();
    await expect(page.getByText(value, { exact: false }).first()).toBeVisible();
  }
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(edit).toBeHidden();
  await expect(page.getByText('<b>Updated</b>').first()).toBeVisible();
});

test('archive keeps the resource draft through cancellation and a failed write', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureFailedWrite = 'dashboard_resources';
    window.fixtureDashboardResources = [{
      id: 1, revision: 0, title: 'Original', category: 'Forms', url: 'https://example.test', note: '', stage: '', format: ''
    }];
  });
  await openWorkspace(page, 'light', 'resources-title');
  await page.getByRole('button', { name: 'Edit resource' }).click();
  const editor = page.locator('#resource-editor');
  const archive = editor.getByRole('button', { name: 'Archive resource' });
  const confirmation = page.locator('#resource-confirm');
  await editor.getByLabel('Title').fill('Draft');
  await archive.click();
  await expect(confirmation).toContainText('staff search');
  await expect(confirmation.getByText('Keep editing')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(archive).toBeFocused();
  await page.keyboard.press('Enter');
  await confirmation.getByText('Discard edits and archive').click();
  await expect(editor.getByRole('status')).toContainText('Could not save');
  await expect(editor.getByLabel('Title')).toHaveValue('Draft');
  await expect(archive).toBeFocused();
  await page.evaluate(() => { window.fixtureFailedWrite = null; });
  await archive.click();
  await confirmation.getByText('Discard edits and archive').click();
  await expect(page.getByRole('button', { name: 'Show archived' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Original', exact: true })).toBeVisible();
});

test('guide actions stay visible and all dismissal paths protect changes', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureFailedWrite = 'dashboard_treatment_guides';
  });
  await openWorkspace(page, 'light', 'treatment-title');
  const edit = page.getByRole('button', { name: /^Edit Summary:/ });
  await edit.click();
  const editor = page.locator('.guide-inline-editor');
  const summary = editor.getByLabel('Summary');
  const save = editor.getByRole('button', { name: 'Save', exact: true });
  const confirm = page.locator('#guide-discard');
  await expect(summary).toBeFocused();
  const original = await summary.inputValue();
  await summary.fill('Draft');
  await page.keyboard.press('Escape');
  await expect(confirm.getByText('Keep editing')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(summary).toBeFocused();
  await editor.getByText('Cancel', { exact: true }).click();
  await confirm.getByText('Keep editing').click();
  await expect(summary).toHaveValue('Draft');
  await expect(save).toBeInViewport({ ratio: 1 });
  await save.click();
  await expect(editor.getByRole('status')).toContainText('Could not save');
  await expect(save).toBeFocused();
  await expect(summary).toHaveValue('Draft');
  await editor.getByText('Cancel').click();
  await confirm.getByText('Discard changes').click();
  await expect(edit).toBeFocused();
  await edit.click();
  await expect(summary).toHaveValue(original);
  await summary.fill('Another edit');
  await summary.fill(original);
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await expect(edit).toBeFocused();
});

for (const [view, editorName, fieldName, linkLabel, settingName] of [
  ['financing', 'Edit CareCredit', 'What it is', 'Open CareCredit link settings for all clinics', 'Edit CareCredit link'],
  ['financing', 'Edit Advance Care', 'What it is', 'Open Advance Care link settings for all clinics', 'Edit Advance Care link'],
  ['travel', 'Edit Access-A-Ride', 'Coverage', 'Open Access-A-Ride link and phone settings for all clinics', 'Edit Access-A-Ride link']
]) {
  test(`manager settings shortcut preserves the ${editorName} draft`, async ({ page, context }, testInfo) => {
    await context.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
    const stub = fileURLToPath(new URL('./supabase-fixture.js', import.meta.url));
    await context.route('**/cdn.jsdelivr.net/**/supabase.js', route =>
      route.fulfill({ path: stub, contentType: 'application/javascript' }));
    await context.route('https://*.supabase.co/**', route => route.abort());
    await openWorkspace(page, 'light', `${view}-title`);
    if (view === 'treatment') await clinic(page, 'CHELSEA').click();
    const edit = page.getByRole('button', { name: editorName, exact: true });
    await edit.click();
    const editor = page.getByRole('dialog');
    const draft = editor.getByLabel(fieldName);
    await expect(draft).toBeFocused();
    await draft.fill('Unsaved fixture draft');
    if (view === 'financing') {
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
    } else {
      await page.keyboard.press('Shift+Tab');
    }
    const link = editor.getByRole('link', { name: `${linkLabel} (opens in a new tab)`, exact: true });
    await expect(link).toBeFocused();
    await editor.screenshot({ path: testInfo.outputPath('editor.png') });
    const opened = page.waitForEvent('popup');
    await page.keyboard.press('Enter');
    const settings = await opened;
    await settings.locator('#staff-sign-in input[name=email]').fill('alex@example.test');
    await settings.locator('#sign-in-password').fill('fixture-only');
    await settings.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(settings).toHaveURL(/#manage-clinic-data-title$/);
    if (view === 'treatment') {
      await expect(settings.getByRole('heading', { name: settingName, exact: true })).toBeFocused();
      await expect(settings.getByLabel('Clinic to manage')).toHaveValue('CHELSEA');
      await expect(settings.getByRole('button', { name: 'Edit Chelsea prices' })).toBeVisible();
    } else {
      await expect(settings.getByRole('button', { name: settingName, exact: true })).toBeFocused();
      if (view === 'travel') {
        await settings.keyboard.press('Tab');
        await expect(settings.getByRole('button', { name: 'Edit Access-A-Ride phone' })).toBeFocused();
      }
    }
    await settings.close();
    await expect(editor).toBeVisible();
    await expect(link).toBeFocused();
    await expect(draft).toHaveValue('Unsaved fixture draft');
  });
}

test('company template deletion confirms, recovers from failure and removes advisor defaults', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'templates-title');
  for (const [tab, label] of [['Messages', 'Initial Follow-Up'], ['Voicemail scripts', 'Online Form']]) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    const row = page.getByRole('button', { name: new RegExp('Edit shared .*: ' + label) });
    await row.click();
    const editor = page.getByRole('dialog', { name: /Edit shared/ });
    const remove = editor.getByRole('button', { name: 'Delete template' });
    await remove.click();
    const confirm = page.getByRole('dialog', { name: 'Delete company template' });
    await expect(confirm.getByRole('button', { name: 'Keep editing' })).toBeFocused();
    await expect(confirm).toContainText(label);
    if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/template-deletion.png' });
    await page.keyboard.press('Escape');
    await expect(remove).toBeFocused();
    await page.evaluate(t => { window.fixtureFailedWrite = t; }, tab === 'Messages' ? 'dashboard_shared_messages' : 'dashboard_shared_voicemails');
    await remove.click();
    await confirm.getByRole('button', { name: 'Delete template' }).click();
    await expect(editor.getByRole('status')).toContainText('Could not delete');
    await page.evaluate(() => { window.fixtureFailedWrite = null; });
    await remove.click();
    await confirm.getByRole('button', { name: 'Delete template' }).click();
    await expect(row).toBeHidden();
  }
  await page.getByLabel('Workspace view').selectOption('advisor');
  await page.getByRole('button', { name: 'Search workspace' }).click();
  await page.locator('#workspace-search').fill('Initial Follow-Up');
  await expect(page.getByRole('option', { name: /Initial Follow-Up/ })).toHaveCount(0);
  await page.locator('#workspace-search').fill('Online Form');
  await expect(page.getByRole('option', { name: /Online Form/ })).toHaveCount(0);
});

test('persisted template tombstones hide bundled templates on load', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureSharedVoicemails = [{ message_key: 'voicemail-online-form', title: 'Online Form', body: 'Deleted script', deleted: true }];
  });
  await openWorkspace(page, 'light', 'templates-title');
  await page.getByRole('button', { name: 'Voicemail scripts', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Edit shared voicemail script: Online Form' })).toHaveCount(0);
});

test('contextual guide editing exposes existing facts and preserves unrelated sections', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'treatment-title');
  await treatment(page, 'spravato').click();
  const guide = page.locator('#treatment-guide-content');
  const before = await guide.locator('.guide-sections').innerText();
  const facts = guide.getByRole('button', { name: /^Edit At-a-glance note:/ });
  await facts.click();
  const editor = page.locator('.guide-inline-editor');
  await expect(editor.getByLabel('Summary')).toHaveCount(0);
  await editor.getByLabel('At-a-glance note').fill('Synthetic advisor reference.');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/guide-section.png' });
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(facts).toBeFocused();
  await expect(guide.locator('.guide-sections')).toHaveText(before, { useInnerText: true });
  await guide.locator('.guide-sections article').first().locator('p button').click();
  const section = page.locator('.guide-inline-editor');
  await expect(section.getByRole('textbox')).toHaveCount(1);
  await section.getByRole('textbox').fill('Synthetic appointment workflow.');
  await section.getByRole('button', { name: 'Save' }).click();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(facts).toBeHidden();
  await expect(guide).toContainText('Synthetic advisor reference.');
  await expect(guide).toContainText('Synthetic appointment workflow.');
});

test('price notes save and clear independently of clinic prices', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixturePriceNotes = { FL: 'Unpriced clinics do not show this.' };
  });
  await openWorkspace(page, 'light', 'manage-clinic-data-title');
  await page.getByLabel('Clinic to manage').selectOption('CHELSEA');
  const edit = page.getByRole('button', { name: 'Edit Chelsea pricing note' });
  const dialog = page.getByRole('dialog', { name: 'Edit Chelsea pricing note' });
  await edit.click();
  await expect(dialog.getByLabel('Standard price (USD)')).toBeHidden();
  await dialog.getByLabel('Advisor pricing note').fill('Synthetic pricing guidance.');
  await page.evaluate(() => { window.fixtureFailedWrite = 'clinic_treatment_prices'; });
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(dialog.getByRole('status')).toContainText('Could not save the pricing note');
  await page.evaluate(() => { window.fixtureFailedWrite = null; });
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(edit).toBeFocused();
  await page.getByRole('link', { name: 'Treatment guide' }).click();
  await clinic(page, 'CHELSEA').click();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.locator('.guide-quick-reference')).toContainText('Synthetic pricing guidance.');
  await expect(page.locator('.guide-quick-reference')).toContainText('$400 per session');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/pricing-note.png' });
  await clinic(page, 'FL').click();
  await expect(page.locator('.guide-price-note')).toHaveCount(0);
  await page.getByLabel('Workspace view').selectOption('manager');
  await page.getByRole('link', { name: 'Manage clinic data' }).click();
  await page.getByLabel('Clinic to manage').selectOption('CHELSEA');
  await edit.click();
  await expect(dialog.getByLabel('Advisor pricing note')).toHaveValue('Synthetic pricing guidance.');
  await dialog.getByLabel('Advisor pricing note').fill('   ');
  await dialog.getByRole('button', { name: 'Save note' }).click();
  await expect(edit).toHaveText('Add note');
});

test('new transport entries reach advisors without changing legacy cards', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'travel-title');
  const add = page.getByRole('button', { name: 'Add transport entry' });
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'Add transport entry' });
  await dialog.getByLabel('Title').fill('Synthetic shuttle');
  await dialog.getByLabel('Coverage').fill('Synthetic county residents.');
  await dialog.getByLabel('Booking instructions').fill('Book ahead.');
  await dialog.getByLabel('Eligibility').fill('Fixture eligibility.');
  await dialog.getByLabel('Website').fill('https://example.test/ride');
  await dialog.getByLabel('Email').fill('ride@example.test');
  await dialog.getByLabel('Telephone or mobile').fill('+1 212-555-0100');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/transport-add.png' });
  await page.evaluate(() => { window.fixtureFailedWrite = 'dashboard_transport_entries'; });
  await dialog.getByRole('button', { name: 'Save entry' }).click();
  await expect(dialog.getByRole('status')).toContainText('Could not save');
  await page.evaluate(() => { window.fixtureFailedWrite = null; });
  await dialog.getByRole('button', { name: 'Save entry' }).click();
  const edit = page.getByRole('button', { name: 'Edit Synthetic shuttle' });
  await expect(edit).toBeFocused();
  await edit.click();
  const reopened = page.getByRole('dialog', { name: 'Edit Synthetic shuttle' });
  await expect(reopened.getByLabel('Booking instructions')).toHaveValue('Book ahead.');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/transport-edit.png' });
  await reopened.getByLabel('Booking instructions').fill('Book one day ahead.');
  await reopened.getByRole('button', { name: 'Save entry' }).click();
  await expect(edit).toBeFocused();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('heading', { name: 'Synthetic shuttle' })).toBeVisible();
  await expect(page.getByText('Book one day ahead.')).toBeVisible();
  const card = page.getByRole('article').filter({ hasText: 'Synthetic shuttle' });
  await expect(card.getByRole('link', { name: 'Website' })).toHaveAttribute('href', 'https://example.test/ride');
  await expect(card.getByRole('link', { name: 'Email' })).toHaveAttribute('href', 'mailto:ride@example.test');
  await expect(card.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+12125550100');
  await expect(page.getByRole('heading', { name: 'Access-A-Ride' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'MASS' })).toBeVisible();
  await expect(add).toBeHidden();
  await expect(edit).toBeHidden();
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/transport-entry.png', fullPage: true });
  await page.getByLabel('Workspace view').selectOption('manager');
  await edit.click();
  page.once('dialog', confirm => confirm.accept());
  await page.getByRole('button', { name: 'Archive entry' }).click();
  await expect(edit).toBeHidden();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('heading', { name: 'Synthetic shuttle' })).toBeHidden();
});

test('managers add and archive financing and vitamins while advisors retain published controls', async ({ page }) => {
  await page.addInitScript(() => { window.fixtureStaffRole = 'manager'; });
  await openWorkspace(page, 'light', 'financing-title');
  await expect(page.getByRole('button', { name: 'Copy CareCredit link' })).toBeHidden();
  await page.getByRole('button', { name: 'Add financing option' }).click();
  const finance = page.getByRole('dialog', { name: 'Add financing option' });
  await finance.getByLabel('Title').fill('Synthetic financing');
  await finance.getByLabel('What it is').fill('Fixture description');
  await finance.getByLabel('Terms').fill('Fixture terms');
  await finance.getByLabel('Website').fill('https://example.test/financing');
  await finance.getByRole('button', { name: 'Save entry' }).click();
  const financingEdit = page.getByRole('button', { name: 'Edit Synthetic financing' });
  await expect(financingEdit).toBeFocused();
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/financing-manager.png' });
  await financingEdit.click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Archive entry' }).click();
  await expect(financingEdit).toBeHidden();
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('button', { name: 'Copy CareCredit link' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Synthetic financing' })).toBeHidden();

  await page.getByLabel('Workspace view').selectOption('manager');
  await page.getByRole('link', { name: 'Vitamins & IV' }).click();
  await page.getByRole('button', { name: 'Add menu item' }).click();
  const vitamin = page.getByRole('dialog', { name: 'Add menu item' });
  const preview = vitamin.getByLabel('Advisor preview');
  await expect(preview).toContainText('Enter a name');
  await vitamin.getByLabel('Name', { exact: true }).fill('Synthetic vitamin');
  await vitamin.getByLabel('Price (USD)').fill('120');
  await vitamin.getByLabel('Summary').fill('Fixture summary');
  const ingredients = vitamin.getByLabel('Ingredients');
  await ingredients.fill('Example ingredient');
  await ingredients.press('Enter');
  await expect(ingredients).toHaveValue('');
  await expect(preview).toContainText('$120');
  await expect(preview).toContainText('Example ingredient');
  await vitamin.getByRole('button', { name: 'Remove Example ingredient' }).click();
  await expect(preview).not.toContainText('Example ingredient');
  await vitamin.getByRole('button', { name: 'Save item' }).click();
  const vitaminEdit = page.getByRole('button', { name: 'Edit Synthetic vitamin' });
  await expect(vitaminEdit).toBeFocused();
  await vitaminEdit.click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Archive item' }).click();
  await expect(vitaminEdit).toBeHidden();
});

test('resource actions follow the selected workspace mode', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureDashboardResources = [{ id: 1, revision: 0, title: 'Synthetic resource', url: 'https://example.test/form.pdf', category: 'Forms', format: 'pdf', stage: '', note: '' }];
  });
  await openWorkspace(page, 'light', 'resources-title');
  await expect(page.getByRole('button', { name: 'Edit resource' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open PDF' })).toBeHidden();
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/resources-manager.png' });
  await page.getByLabel('Workspace view').selectOption('advisor');
  await expect(page.getByRole('link', { name: 'Open PDF' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit resource' })).toBeHidden();
});

test('desktop clinic selector remains readable after scroll and zoom', async ({ page, browserName }) => {
  const name = 'Chelsea Synthetic Regional Wellness and Patient Support Centre for Extended Clinic Names';
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.addInitScript(clinicName => {
    window.fixtureStaffRole = 'manager';
    window.fixtureClinicNames = { CHELSEA: clinicName };
  }, name);
  await openWorkspace(page, 'light', 'manage-clinic-data-title');
  await page.evaluate(() => { document.documentElement.style.zoom = '125%'; });
  const picker = page.getByLabel('Clinic to manage');
  await picker.selectOption('CHELSEA');
  await expect(page.locator('#clinic-management-selected')).toHaveText(name);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await picker.evaluate(element => element.scrollIntoView({ block: 'start' }));
  await expect(picker).toBeInViewport({ ratio: 1 });
  const unobscured = await picker.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(rect.left + 8, rect.top + rect.height / 2));
  });
  expect(unobscured).toBe(true);
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/clinic-zoom-' + browserName + '.png' });
});
