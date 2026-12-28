import { test, expect } from './helpers/browser';
import {
  profileInspectionEnvelope,
  removeInspectionProfile,
  seedInspectionProfile,
  type SeededInspectionProfile,
} from './helpers/bridge';

test.describe('real-engine profile contents inspection', () => {
  let seeded: SeededInspectionProfile;
  let browserInvokes: Array<{ cmd?: string; args?: { args?: string[] } }>;

  test.beforeEach(async ({ request, page }) => {
    seeded = await seedInspectionProfile(request);
    browserInvokes = [];
    // From the start, because the app reads the saves as soon as it can.
    page.on('request', (requestEvent) => {
      if (!requestEvent.url().endsWith('/api/invoke') || requestEvent.method() !== 'POST') return;
      try {
        browserInvokes.push(requestEvent.postDataJSON());
      } catch {
        // Non-JSON browser traffic is irrelevant to the bridge command boundary.
      }
    });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.getByTestId('intent-setup').click();
    await expect(page.getByTestId('setup-flow')).toBeVisible();
  });

  test.afterEach(async ({ request }) => {
    if (seeded) await removeInspectionProfile(request, seeded);
  });

  test('shows what the real engine reads in a save, in the list and behind its page', async ({ page, request }) => {
    expect(seeded.name).toMatch(/^ci-profile-inspection-[a-z0-9-]+$/);
    const expected = await profileInspectionEnvelope(request, seeded.path);
    const card = page.getByTestId(`profile-card-${seeded.name}`);
    await expect(card).toBeVisible({ timeout: 15_000 });
    // The list has the apps before anything is opened, and nothing looks at the computer for it.
    await expect(card).toContainText(`${expected.data.apps.length} app`);
    expect(browserInvokes.some((entry) => entry.cmd === 'endstate_exec' && entry.args?.args?.[0] === 'apply')).toBe(false);
    const inspectionInvokes = browserInvokes.filter((entry) =>
      entry.cmd === 'endstate_exec' && entry.args?.args?.[0] === 'profile',
    );
    expect(inspectionInvokes.some((entry) => entry.args?.args?.[1] === '--json' && entry.args.args[2] === 'inspect' && entry.args.args[3] === seeded.path)).toBe(true);

    await card.getByRole('button').first().click();
    await page.getByRole('button', { name: 'About this save' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(seeded.path);
    if (expected.data.profile.capturedAt === null) await expect(dialog).toContainText('The file does not say when');
    const settings = dialog.getByText(/^Settings of apps, /);
    if (await settings.count() > 0) await settings.click();
    for (const row of expected.data.settingsApps.filter(({ associationStatus }) => associationStatus === 'not_in_profile')) {
      await expect(dialog.getByRole('listitem').filter({ hasText: row.displayName })).toContainText('Its app is not in this save');
    }
  });
});
