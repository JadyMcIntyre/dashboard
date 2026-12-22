import { expect, test } from '@playwright/test';
import { openWorkspace } from './workspace-fixture.mjs';

test('managers can find, correct and save multiple insurance duplicates on a full board', async ({ page }) => {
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
  await lanes.nth(3).getByLabel('Move summit HEALTH', { exact: true }).selectOption('outOfNetwork');
  await expect(jump('Summit Health, IVK consultation only · Row 10')).toHaveCount(0);
  await jump('Summit Health, Out of network · Schedule evaluation · Row 11').click();
  await expect(field(1, 10)).toBeFocused();
  await field(1, 10).fill('Summit Advantage');
  await expect(warning).not.toContainText('Summit Health');
  await expect(dialog.locator('[aria-invalid=true]')).toHaveCount(2);
  await jump('Beacon Care, Do not schedule evaluation · Row 10').click();
  await field(4, 9).press('Tab');
  await page.keyboard.press('Tab');
  await expect(lanes.nth(4).getByLabel('Remove Beacon Care').last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(warning).toBeHidden();
  await expect(dialog.locator('[aria-invalid=true]')).toHaveCount(0);
  await save.click();
  await expect(edit).toBeFocused();
  await edit.click();
  await expect(field(1, 10)).toHaveValue('Summit Advantage');
  await expect(lanes.nth(4).locator('input')).toHaveCount(9);
});
