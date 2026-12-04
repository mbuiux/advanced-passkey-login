import { expect, test, type Page, type TestInfo } from '@playwright/test';

const ADMIN_USERNAME = process.env.PLAYWRIGHT_ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.PLAYWRIGHT_ADMIN_PASS || 'admin';

const SELECTORS = {
  wpUserLogin: '#user_login',
  wpUserPass: '#user_pass',
  wpSubmit: '#wp-submit',
  advancedTab: '.advapafo-tabs .advapafo-tab:has-text("Advanced")',
  conditionalToggle: 'input[name="advapafo_conditional_ui_enabled"]',
  passkeyLoginButton: ['#advapafo-signin-passkey', '#passkey-login-btn'],
  loginErrorNotice: ['#advapafo-login-notice', '#advapafo-passkey-login-message', '.passkey-error-notice'],
};

function annotateRisk(description: string): void {
  test.info().annotations.push({ type: 'risk', description });
}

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

function isAjaxActionRequest(request: { url(): string; method(): string; postData(): string | null }, action: string): boolean {
  const postBody = request.postData() ?? '';
  const hasUrlEncodedAction = postBody.includes(`action=${action}`);
  const hasFormDataAction = postBody.includes('name="action"') && postBody.includes(action);
  return (
    request.method() === 'POST' &&
    request.url().includes('/wp-admin/admin-ajax.php') &&
    (hasUrlEncodedAction || hasFormDataAction)
  );
}

async function firstVisibleLocator(page: Page, selectors: string[]) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    if (await locator.count()) {
      return locator;
    }
  }
  return page.locator(selectors[0]).first();
}

async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/wp-login.php');
  await page.fill(SELECTORS.wpUserLogin, ADMIN_USERNAME);
  await page.fill(SELECTORS.wpUserPass, ADMIN_PASSWORD);
  const submit = page.locator(SELECTORS.wpSubmit);
  await submit.waitFor({ state: 'visible' });
  await submit.click({ force: true });
  await page.waitForURL(/\/wp-admin\/?(?:index\.php)?(?:\?.*)?$/);
}

async function logoutFromWordPress(page: Page): Promise<void> {
  await page.goto('/wp-login.php?action=logout');
  const confirmLogout = page.getByRole('link', { name: /log out/i });
  if (await confirmLogout.count()) {
    await confirmLogout.first().click();
  }
  await page.waitForURL(/\/wp-login\.php(?:\?.*)?$/);
}

async function setConditionalUi(page: Page, enabled: boolean): Promise<void> {
  await page.goto('/wp-admin/options-general.php?page=advanced-passkey-login');
  const advancedTab = page.locator(SELECTORS.advancedTab).first();
  const advancedHref = await advancedTab.getAttribute('href');
  if (advancedHref) {
    await page.goto(advancedHref);
  } else {
    await advancedTab.click({ force: true });
  }

  const toggle = page.locator(SELECTORS.conditionalToggle).first();
  if ((await toggle.isChecked()) !== enabled) {
    // Matching via resp.request().postData() is unreliable over CDP for multipart/form-data bodies;
    // match on the response's own JSON content instead.
    const responsePromise = page.waitForResponse(async (resp) => {
      if (!resp.url().includes('admin-ajax.php')) return false;
      try {
        const json = (await resp.json()) as { data?: { option_name?: string } };
        return json?.data?.option_name === 'advapafo_conditional_ui_enabled';
      } catch {
        return false;
      }
    }, { timeout: 15_000 });
    await toggle.evaluate((node, shouldCheck) => {
      const input = node as HTMLInputElement;
      input.checked = Boolean(shouldCheck);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, enabled);
    await responsePromise;
  }
}

/** Patches navigator.credentials.get for the *next* call only so background Conditional UI
 * probing on page load doesn't interfere with a later, explicit test-driven call. */
async function stubCredentialsGetRejection(page: Page, errorName: string, errorMessage: string): Promise<void> {
  await page.evaluate(
    ({ name, message }) => {
      const originalCredentials = navigator.credentials;
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          ...originalCredentials,
          get: async () => {
            throw new DOMException(message, name);
          },
        },
      });
    },
    { name: errorName, message: errorMessage },
  );
}

test.describe('advanced-passkey-login login failure UX', () => {
  test('explicit button click: NotAllowedError now shows a recovery message instead of staying blank', async ({ page }, testInfo) => {
    annotateRisk('Regression guard: NotAllowedError covers timeouts/no-matching-credential/blocked attempts, not just user cancellation; the login screen must never go silent on a real failure');

    await loginAsAdmin(page);
    await setConditionalUi(page, false);
    await logoutFromWordPress(page);

    await page.goto('/wp-login.php');
    await stubCredentialsGetRejection(page, 'NotAllowedError', 'The operation either timed out or was not allowed.');

    const passkeyLoginButton = await firstVisibleLocator(page, SELECTORS.passkeyLoginButton);
    await expect(passkeyLoginButton, 'Passkey sign-in button is missing on wp-login.php.').toBeVisible();
    await passkeyLoginButton.click();

    const errorNotice = await firstVisibleLocator(page, SELECTORS.loginErrorNotice);
    await expect(errorNotice, 'A failed passkey sign-in must always show a message, even for NotAllowedError.').toBeVisible({ timeout: 10_000 });
    await expect(errorNotice, 'Message should be the login-failure wording, not raw/blank.').not.toHaveText('');
    await captureEvidenceScreenshot(page, testInfo, 'NotAllowedError now shows a message', { selector: '#login' });
  });

  test('explicit button click: a non-NotAllowedError failure shows the generic friendly error', async ({ page }, testInfo) => {
    annotateRisk('Non-cancellation failures (e.g. a thrown generic Error) must still be surfaced to the user');

    await loginAsAdmin(page);
    await setConditionalUi(page, false);
    await logoutFromWordPress(page);

    await page.goto('/wp-login.php');
    await page.evaluate(() => {
      const originalCredentials = navigator.credentials;
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          ...originalCredentials,
          get: async () => {
            throw new Error('Simulated authenticator transport failure');
          },
        },
      });
    });

    const passkeyLoginButton = await firstVisibleLocator(page, SELECTORS.passkeyLoginButton);
    await passkeyLoginButton.click();

    const errorNotice = await firstVisibleLocator(page, SELECTORS.loginErrorNotice);
    await expect(errorNotice, 'A non-NotAllowedError failure must show a message.').toBeVisible({ timeout: 10_000 });
    await expect(errorNotice, 'Raw internal error text should not leak to the user.').not.toContainText(/Simulated authenticator transport failure/);
    await captureEvidenceScreenshot(page, testInfo, 'generic error shows friendly message', { selector: '#login' });
  });

  test('Conditional UI: background probing failure before a credential is chosen stays silent', async ({ page }) => {
    annotateRisk('Conditional UI runs automatically on page load/focus; a benign "nothing available yet" failure must not interrupt the user with an error on every page load');

    await loginAsAdmin(page);
    await setConditionalUi(page, true);
    await logoutFromWordPress(page);

    await page.addInitScript(() => {
      const originalCredentials = navigator.credentials;
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          ...originalCredentials,
          get: async () => {
            throw new DOMException('No matching credential available.', 'NotAllowedError');
          },
        },
      });
    });

    await page.goto('/wp-login.php');
    await page.waitForTimeout(1_500);

    for (const selector of SELECTORS.loginErrorNotice) {
      await expect(page.locator(selector), `${selector} should not be visible from a background Conditional UI probe failure.`).not.toBeVisible();
    }
  });

  test('Conditional UI: a credential is chosen but the server rejects it — error must now be surfaced (previously swallowed silently)', async ({ page }, testInfo) => {
    annotateRisk('Core regression test: before the fix, any failure in finishLoginRequest() after Conditional UI returned a credential was swallowed with zero visible error');

    await loginAsAdmin(page);
    await setConditionalUi(page, true);
    await logoutFromWordPress(page);

    // A fabricated (not real) assertion is submitted; the real server will naturally reject it
    // during WebAuthn verification, which is sufficient to exercise the finishLoginRequest failure path.
    await page.addInitScript(() => {
      const originalCredentials = navigator.credentials;
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          ...originalCredentials,
          get: async (options: CredentialRequestOptions | undefined) => {
            if (!options || options.mediation !== 'conditional') {
              throw new DOMException('Unsupported in this stub.', 'NotSupportedError');
            }
            const bytes = (n: number) => new Uint8Array(Array.from({ length: n }, (_, i) => i % 256)).buffer;
            return {
              id: 'stub-credential-id',
              rawId: bytes(16),
              type: 'public-key',
              response: {
                clientDataJSON: bytes(32),
                authenticatorData: bytes(37),
                signature: bytes(64),
                userHandle: bytes(8),
              },
              getClientExtensionResults: () => ({}),
              toJSON: () => {
                throw new Error('toJSON unsupported in this stub, forcing manual buffer fallback');
              },
            };
          },
        },
      });
    });

    await page.goto('/wp-login.php');

    // Wait for the finish_login round-trip to actually complete before inspecting the DOM,
    // rather than relying purely on expect()'s own polling/timeout for timing.
    await page.waitForResponse((resp) => isAjaxActionRequest(resp.request(), 'advapafo_finish_login'), { timeout: 15_000 }).catch(() => undefined);

    const errorNotice = await firstVisibleLocator(page, SELECTORS.loginErrorNotice);
    await expect(errorNotice, 'When Conditional UI returns a credential but the server rejects it, an error message must be shown (regression for the silent-failure bug).').toBeVisible({ timeout: 15_000 });
    await expect(errorNotice, 'The error message must not be empty.').not.toHaveText('');
    await captureEvidenceScreenshot(page, testInfo, 'conditional UI finish failure now surfaced', { selector: '#login' });
  });

  test('Conditional UI request omits allowCredentials instead of sending an empty array (Safari/WebKit compatibility)', async ({ page }) => {
    annotateRisk('Root-cause regression test for the Safari Conditional UI bug: some WebKit versions reject an explicit empty allowCredentials list for discoverable-credential-only requests, while Chromium tolerates it. The fix must omit the key entirely.');

    await loginAsAdmin(page);
    await setConditionalUi(page, true);
    await logoutFromWordPress(page);

    await page.addInitScript(() => {
      (window as unknown as { __capturedGetOptions?: unknown }).__capturedGetOptions = undefined;
      const originalCredentials = navigator.credentials;
      Object.defineProperty(navigator, 'credentials', {
        configurable: true,
        value: {
          ...originalCredentials,
          get: async (options: CredentialRequestOptions | undefined) => {
            (window as unknown as { __capturedGetOptions?: unknown }).__capturedGetOptions = options;
            throw new DOMException('Stubbed to short-circuit after capturing the request shape.', 'NotAllowedError');
          },
        },
      });
    });

    await page.goto('/wp-login.php');
    await page.waitForTimeout(1_500);

    const hasAllowCredentialsKey = await page.evaluate(() => {
      const captured = (window as unknown as { __capturedGetOptions?: { publicKey?: Record<string, unknown> } }).__capturedGetOptions;
      if (!captured || !captured.publicKey) {
        return 'no-capture';
      }
      return Object.prototype.hasOwnProperty.call(captured.publicKey, 'allowCredentials') ? 'present' : 'absent';
    });

    expect(hasAllowCredentialsKey, 'Conditional UI must have attempted navigator.credentials.get at least once.').not.toBe('no-capture');
    expect(hasAllowCredentialsKey, 'allowCredentials must be omitted entirely for Conditional UI requests, not set to an empty array.').toBe('absent');
  });
});
