import { expect, test } from '@playwright/test';
import { openWorkspace } from './workspace-fixture.mjs';

test('managers can find, correct and save multiple insurance duplicates on a full board', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1280, height: 768 });
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    const plans = ['Summit', 'Willow', 'Canyon', 'Lakeview', 'Beacon', 'Harbor', 'Pine', 'Cedar', 'Meridian', 'River'];
    const names = product => plans.map(plan => plan + ' ' + product);
    window.fixtureInsuranceRules = [{
      state: 'NY', revision: 0, rules: {
        inNetwork: names('Health'), outOfNetwork: names('Choice'),
        outOfNetworkWithBenefits: names('Plus'), consultOnly: names('Select'),
        doNotSchedule: names('Care')
      }
    }];
  });
  await openWorkspace(page, 'light', 'insurance-title');
  await page.locator('input[name="call-state"][value="NY"] + span').click();
  const edit = page.getByRole('button', { name: 'Edit insurance rules' });
  await edit.click();
  const dialog = page.locator('#insurance-editor');
  const save = dialog.getByText('Save insurance rules');
  const lanes = dialog.locator('.insurance-board-lane');
  const field = (lane, row) => lanes.nth(lane).locator('input').nth(row);
  await field(3, 9).fill('  summit HEALTH ');
  await field(4, 9).fill('Beacon Care');
  await save.click();
  const warning = dialog.locator('#insurance-duplicates');
  const jump = name => warning.getByRole('button', { name, exact: true });
  await expect(jump('Summit Health, In network · Row 1')).toBeFocused();
  await expect(warning.getByRole('button')).toHaveCount(4);
  await expect(dialog.locator('[aria-invalid=true]')).toHaveCount(4);
  await page.keyboard.press('Enter');
  await expect(field(0, 0)).toBeFocused();
  await expect(field(0, 0)).toBeInViewport();
  await page.setViewportSize({ width: 1024, height: 720 });
  await expect(save).toBeInViewport({ ratio: 1 });
  const before = await save.boundingBox();
  await jump('Summit Health, IVK consultation only · Row 10').click();
  await expect(field(3, 9)).toBeFocused();
  await expect(field(3, 9)).toBeInViewport();
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByText('Cancel')).toBeInViewport({ ratio: 1 });
  expect((await save.boundingBox()).y).toBe(before.y);
  const actions = lanes.nth(3).getByRole('button', { name: 'Actions for summit HEALTH', exact: true });
  await actions.press('Enter');
  await expect(lanes.nth(3).getByRole('combobox', { name: 'Move insurer' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(actions).toBeFocused();
  await expect(dialog).toBeVisible();
  await actions.press('Space');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/insurance-actions.png' });
  await lanes.nth(3).getByRole('combobox', { name: 'Move insurer' }).selectOption('outOfNetwork');
  await expect(jump('Summit Health, IVK consultation only · Row 10')).toHaveCount(0);
  await jump('Summit Health, Out of network · Schedule evaluation · Row 11').click();
  await expect(field(1, 10)).toBeFocused();
  await field(1, 10).fill('Summit Advantage');
  await expect(warning).not.toContainText('Summit Health');
  await expect(dialog.locator('[aria-invalid=true]')).toHaveCount(2);
  await jump('Beacon Care, Do not schedule evaluation · Row 10').click();
  await field(4, 9).press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await expect(lanes.nth(4).getByRole('button', { name: 'Actions for Beacon Care' }).last()).toBeFocused();
  await page.keyboard.press('Enter');
  await lanes.nth(4).getByRole('button', { name: 'Remove insurer' }).press('Enter');
  await expect(warning).toBeHidden();
  await expect(dialog.locator('[aria-invalid=true]')).toHaveCount(0);
  await save.click();
  await expect(edit).toBeFocused();
  await edit.click();
  await expect(field(1, 10)).toHaveValue('Summit Advantage');
  await expect(lanes.nth(4).locator('input')).toHaveCount(9);
});

test('insurance conflict keeps a keyboard-accessible copy of the unsaved rules', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureConflict = 'dashboard_insurance_rules';
    window.fixtureInsuranceRules = [{
      state: 'NY', revision: 0, rules: {
        inNetwork: ['Example Health'], outOfNetwork: [],
        outOfNetworkWithBenefits: [], consultOnly: [], doNotSchedule: []
      }
    }];
  });
  await openWorkspace(page, 'light', 'insurance-title');
  await page.locator('input[name="call-state"][value="NY"] + span').click();
  await page.getByRole('button', { name: 'Edit insurance rules' }).click();
  const editor = page.getByRole('dialog');
  const field = editor.locator('.insurance-board input').first();
  await field.fill('Example Health Plus');
  await editor.getByRole('button', { name: 'Save insurance rules' }).click();
  await expect(editor.getByRole('status')).toContainText('Copy your draft before reloading');
  await expect(editor.getByText('View draft for copying')).toBeFocused();
  await page.keyboard.press('Enter');
  const snapshot = editor.getByRole('textbox', { name: 'Draft insurance rules' });
  await expect(snapshot).toHaveValue(/In network\nExample Health Plus/);
  await expect(field).toHaveValue('Example Health Plus');
  if (process.env.RENUE_UX_SCREENSHOTS) await editor.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/insurance-conflict.png' });
});

test('manager read failures identify published fallbacks and unavailable editors', async ({ page }) => {
  await page.addInitScript(() => {
    window.fixtureStaffRole = 'manager';
    window.fixtureFailedReads = ['dashboard_insurance_rules', 'clinic_opening_hours', 'clinic_treatment_prices'];
  });
  await openWorkspace(page, 'light', 'insurance-title');
  await expect(page.locator('#insurance-edit-availability')).toContainText('The published rules are shown');
  await expect(page.getByRole('button', { name: 'Edit insurance rules' })).toBeHidden();
  if (process.env.RENUE_UX_SCREENSHOTS) await page.screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/insurance-read-failure.png' });
  await page.getByRole('link', { name: 'Manage clinic data' }).click();
  await expect(page.locator('#manage-clinic-hours-status')).toContainText('Staff may see published hours');
  await expect(page.locator('#treatment-pricing-status')).toContainText('Could not load treatment pricing');
  if (process.env.RENUE_UX_SCREENSHOTS) await page.locator('[data-workspace-view="manage-clinic-data-title"]').screenshot({ path: process.env.RENUE_UX_SCREENSHOTS + '/clinic-hours-and-pricing-read-failure.png' });
});
