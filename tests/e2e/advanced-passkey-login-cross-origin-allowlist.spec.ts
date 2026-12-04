import { expect, test, type Page, type TestInfo } from '@playwright/test';

const ADMIN_USERNAME = process.env.PLAYWRIGHT_ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.PLAYWRIGHT_ADMIN_PASS || 'admin';
const SETTINGS_PAGE_PATH = '/wp-admin/options-general.php?page=advanced-passkey-login';

const SELECTORS = {
  wpUserLogin: '#user_login',
  wpUserPass: '#user_pass',
  wpSubmit: '#wp-submit',
  advancedTab: '.advapafo-tabs .advapafo-tab:has-text("Advanced")',
  allowlistToggle: 'input[name="advapafo_cross_origin_allowlist_enabled"]',
  allowlistTextarea: 'textarea[name="advapafo_cross_origin_allowed_origins"]',
  signalApiToggle: 'input[name="advapafo_signal_api_enabled"]',
  rpIdInput: 'input[name="advapafo_rp_id"]',
};

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'screenshot';
}

async function captureEvidenceScreenshot(page: Page, testInfo: TestInfo, label: string, options: { selector?: string; fullPage?: boolean } = {}): Promise<void> {
  if (process.env.PLAYWRIGHT_EVIDENCE_SCREENSHOTS !== '1') return;
  const screenshotPath = testInfo.outputPath(`evidence-${slugify(label)}.png`);
  try {
    if (options.selector) {
      await page.locator(options.selector).first().scrollIntoViewIfNeeded({ timeout: 1_500 }).catch(() => undefined);
    }
    await page.screenshot({ path: screenshotPath, fullPage: options.fullPage ?? false, timeout: 5_000 });
  } catch (error) {
    testInfo.annotations.push({ type: 'evidence-screenshot-skipped', description: `${label}: ${String(error)}` });
  }
}

function annotateRisk(description: string): void {
  test.info().annotations.push({ type: 'risk', description });
}

async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/wp-login.php');
  await page.fill(SELECTORS.wpUserLogin, ADMIN_USERNAME);
  await page.fill(SELECTORS.wpUserPass, ADMIN_PASSWORD);
  await page.locator(SELECTORS.wpSubmit).waitFor({ state: 'visible' });
  await page.locator('form#loginform').evaluate((form) => {
    (form as HTMLFormElement).requestSubmit();
  });
  await page.waitForURL(/\/wp-admin\//, { timeout: 15_000 });
}

async function openAdvancedTab(page: Page): Promise<void> {
  await page.goto(SETTINGS_PAGE_PATH);
  const advancedTab = page.locator(SELECTORS.advancedTab).first();
  const advancedHref = await advancedTab.getAttribute('href');
  if (advancedHref) {
    await page.goto(advancedHref);
  } else {
    await advancedTab.click({ force: true });
  }
  await expect(page.locator(SELECTORS.allowlistTextarea).first()).toBeVisible();
}

async function waitForAutosave(page: Page, optionName: string, trigger: () => Promise<void>): Promise<void> {
  // Matching via resp.request().postData() is unreliable over CDP for multipart/form-data bodies
  // (observed hangs even though the response itself arrives with success:true), so match on the
  // response's own JSON content instead.
  const responsePromise = page.waitForResponse(async (resp) => {
    if (!resp.url().includes('admin-ajax.php')) return false;
    try {
      const json = (await resp.json()) as { data?: { option_name?: string } };
      return json?.data?.option_name === optionName;
    } catch {
      return false;
    }
  }, { timeout: 15_000 });
  await trigger();
  const response = await responsePromise;
  expect(response.ok(), 'autosave request should return 2xx').toBeTruthy();
  const payload = (await response.json()) as { success?: boolean };
  expect(payload.success, `autosave failed: ${JSON.stringify(payload)}`).toBe(true);
}

async function setCheckbox(page: Page, selector: string, checked: boolean): Promise<void> {
  const checkbox = page.locator(selector).first();
  await expect(checkbox).toHaveCount(1);
  const optionName = await checkbox.evaluate((node) => (node as HTMLInputElement).name);
  await waitForAutosave(page, optionName, async () => {
    await checkbox.evaluate((node, shouldCheck) => {
      const input = node as HTMLInputElement;
      input.checked = Boolean(shouldCheck);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, checked);
  });
}

async function fillTextarea(page: Page, selector: string, value: string): Promise<void> {
  const field = page.locator(selector).first();
  const currentValue = await field.inputValue();
  if (currentValue === value) {
    // Autosave intentionally skips no-op saves; avoid waiting forever for a request that will never fire.
    return;
  }
  const optionName = await field.evaluate((node) => (node as HTMLTextAreaElement).name);
  await waitForAutosave(page, optionName, async () => {
    await field.fill(value);
    await field.blur();
  });
}

test.describe('advanced-passkey-login cross-origin allowlist + Signal API settings', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page);
    await openAdvancedTab(page);
    // Conditional UI's background begin_login/last-used-hint polling on wp-login.php otherwise
    // competes with the autosave requests this spec waits on, causing flaky network-matching.
    const conditionalToggle = page.locator('input[name="advapafo_conditional_ui_enabled"]').first();
    if (await conditionalToggle.isChecked()) {
      await waitForAutosave(page, 'advapafo_conditional_ui_enabled', async () => {
        await conditionalToggle.evaluate((node) => {
          const input = node as HTMLInputElement;
          input.checked = false;
          input.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });
    }
    // Start from a known-clean state so sanitization assertions are not polluted by a prior run.
    await fillTextarea(page, SELECTORS.allowlistTextarea, '');
  });

  test('sanitizes the allowlisted origins textarea: strips invalid/non-HTTPS entries, trims trailing slashes, dedupes', async ({ page }, testInfo) => {
    annotateRisk('Cross-origin allowlist sanitization: non-HTTPS/malformed origins must never be persisted, since they gate a security-relevant check');

    await setCheckbox(page, SELECTORS.allowlistToggle, true);

    const rawInput = [
      'https://good-one.example.com',
      'https://good-one.example.com/',
      'http://insecure.example.com',
      'not-a-url',
      '   ',
      'https://another-example.org',
      'javascript:alert(1)',
    ].join('\n');

    await fillTextarea(page, SELECTORS.allowlistTextarea, rawInput);
    await captureEvidenceScreenshot(page, testInfo, 'allowlist textarea after save', { selector: SELECTORS.allowlistTextarea });

    // Reload to confirm the sanitized value is what was actually persisted, not just what's left in the live DOM.
    await page.reload();
    await expect(page.locator(SELECTORS.allowlistTextarea).first()).toBeVisible();

    const persistedValue = await page.locator(SELECTORS.allowlistTextarea).first().inputValue();
    const persistedLines = persistedValue.split('\n').map((line) => line.trim()).filter((line) => line !== '');

    expect(persistedLines, 'Non-HTTPS origin must be stripped').not.toContain('http://insecure.example.com');
    expect(persistedLines, 'Malformed non-URL value must be stripped').not.toContain('not-a-url');
    expect(persistedLines, 'javascript: pseudo-scheme must never be persisted').not.toContain('javascript:alert(1)');
    expect(persistedLines, 'Trailing-slash duplicate should be normalized and deduped').toEqual([
      'https://good-one.example.com',
      'https://another-example.org',
    ]);

    await expect(page.locator(SELECTORS.allowlistToggle).first(), 'Allowlist toggle should remain ON after reload').toBeChecked();
  });

  test('allowlist toggle can be disabled independently without clearing the saved origins', async ({ page }) => {
    annotateRisk('Toggling the allowlist off should not silently destroy the configured origins list (recoverable misconfiguration)');

    await setCheckbox(page, SELECTORS.allowlistToggle, true);
    await fillTextarea(page, SELECTORS.allowlistTextarea, 'https://partner.example.com');
    await setCheckbox(page, SELECTORS.allowlistToggle, false);

    await page.reload();
    await expect(page.locator(SELECTORS.allowlistToggle).first()).not.toBeChecked();
    const persistedValue = await page.locator(SELECTORS.allowlistTextarea).first().inputValue();
    expect(persistedValue.trim(), 'Origins list should be preserved while the toggle is off, so re-enabling does not require re-entry').toBe('https://partner.example.com');
  });

  test('Allowlisted origins textarea matches the styled input/select design (regression for unstyled browser-default textarea)', async ({ page }) => {
    annotateRisk('UI regression: Advanced settings textarea previously had zero custom CSS and rendered as an unstyled browser-default control');

    const textarea = page.locator(SELECTORS.allowlistTextarea).first();
    await expect(textarea).toBeVisible();

    const referenceInput = page.locator(SELECTORS.rpIdInput).first();
    await expect(referenceInput).toBeVisible();

    const [textareaStyle, inputStyle] = await Promise.all([
      textarea.evaluate((node) => {
        const style = window.getComputedStyle(node as HTMLElement);
        return { borderRadius: style.borderRadius, minHeight: parseFloat(style.minHeight || '0'), borderColor: style.borderColor };
      }),
      referenceInput.evaluate((node) => {
        const style = window.getComputedStyle(node as HTMLElement);
        return { borderRadius: style.borderRadius, borderColor: style.borderColor };
      }),
    ]);

    expect(textareaStyle.borderRadius, 'Textarea should share the rounded-corner styling used by text inputs, not the browser default square corner').toBe(inputStyle.borderRadius);
    expect(textareaStyle.borderRadius, 'Textarea border-radius should not be the unstyled browser default of 0px').not.toBe('0px');
    expect(textareaStyle.borderColor, 'Textarea border color should match the design system, not the browser default').toBe(inputStyle.borderColor);
    expect(textareaStyle.minHeight, 'Textarea should be sized for multi-line origin entry, not a cramped single-row default').toBeGreaterThanOrEqual(150);
  });

  test('Signal API sync toggle persists independently of the cross-origin allowlist', async ({ page }) => {
    annotateRisk('Signal API is a separate opt-in destructive-capable feature; its state must not be coupled to the allowlist toggle');

    await setCheckbox(page, SELECTORS.signalApiToggle, true);
    await page.reload();
    await expect(page.locator(SELECTORS.signalApiToggle).first()).toBeChecked();
    await expect(page.locator(SELECTORS.allowlistToggle).first(), 'Enabling Signal API should not implicitly enable the cross-origin allowlist').not.toBeChecked();

    await setCheckbox(page, SELECTORS.signalApiToggle, false);
    await page.reload();
    await expect(page.locator(SELECTORS.signalApiToggle).first()).not.toBeChecked();
  });
});
