import { expect, test, type BrowserContext } from '@playwright/test';

/**
 * Manual-assist end-to-end test: real "Continue with Google" through Nextend Social Login.
 *
 * Google blocks fully automated sign-in (and a TOTP code can't be generated without the account's
 * secret), so the test opens a visible Chrome on the site's login page, clicks Nextend's Google
 * button and waits while a person completes the Google sign-in/consent and, if the account has
 * two-factor authentication (WP 2FA) enabled, enters the 2FA code. Everything else is automated:
 * the visitor must land in wp-admin as the linked WordPress account and stay logged in after a reload.
 *
 * Requires a public HTTPS URL for the site (for example a Local Live Link) with Nextend's Google provider
 * verified and enabled for that URL, and the Google account linked to the WordPress account.
 * Skipped unless PLAYWRIGHT_LIVE_LINK_URL is set.
 *
 *   PLAYWRIGHT_LIVE_LINK_URL=https://example.localsite.io \
 *   PLAYWRIGHT_LIVE_LINK_USER=... PLAYWRIGHT_LIVE_LINK_PASS=... \
 *   npx playwright test tests/e2e/advanced-passkey-login-nextend-google-live.spec.ts
 *
 * Optional:
 *   PLAYWRIGHT_EXPECT_USER   WordPress account the Google account is linked to (default "admin").
 *   PLAYWRIGHT_EXPECT_2FA    "challenge" (a 2FA screen must appear) or "bypass" (it must not); unset = either.
 *   PLAYWRIGHT_GOOGLE_SIGNIN_TIMEOUT_MS  Time allowed for the manual steps (default 360000).
 *   PLAYWRIGHT_GOOGLE_DRY_RUN=1          Stop at Google's sign-in page (headless, no person needed).
 */
const LIVE_URL = (process.env.PLAYWRIGHT_LIVE_LINK_URL || '').replace(/\/+$/, '');
const LIVE_USER = process.env.PLAYWRIGHT_LIVE_LINK_USER || '';
const LIVE_PASS = process.env.PLAYWRIGHT_LIVE_LINK_PASS || '';
const EXPECT_USER = process.env.PLAYWRIGHT_EXPECT_USER || 'admin';
const EXPECT_2FA = process.env.PLAYWRIGHT_EXPECT_2FA || '';
const DRY_RUN = process.env.PLAYWRIGHT_GOOGLE_DRY_RUN === '1';
const VIRTUAL_UV = process.env.PLAYWRIGHT_VIRTUAL_UV !== '0';
const SIGN_IN_TIMEOUT_MS = Number(process.env.PLAYWRIGHT_GOOGLE_SIGNIN_TIMEOUT_MS) || 360_000;

// Playwright's httpCredentials option breaks the cross-origin redirect to Google, so the Live Link's
// basic-auth header is added by a route that only matches the Live Link origin (never sent to Google).
const liveAuthorization = LIVE_USER ? 'Basic ' + Buffer.from(LIVE_USER + ':' + LIVE_PASS).toString('base64') : '';

async function authenticateLiveLink(context: BrowserContext): Promise<void> {
  if (!liveAuthorization) {
    return;
  }
  await context.route(LIVE_URL + '/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), authorization: liveAuthorization } }),
  );
}

test.skip(!LIVE_URL, 'Set PLAYWRIGHT_LIVE_LINK_URL to a public HTTPS URL to run the real Google sign-in test.');

test.use({
  baseURL: LIVE_URL || undefined,
  channel: 'chrome',
  headless: DRY_RUN,
  ignoreHTTPSErrors: true,
  launchOptions: {
    args: ['--disable-blink-features=AutomationControlled'],
    ignoreDefaultArgs: ['--enable-automation'],
  },
});

test('Continue with Google on wp-login.php establishes a session that persists', async ({ page, context }, testInfo) => {
  test.setTimeout(SIGN_IN_TIMEOUT_MS + 120_000);
  await authenticateLiveLink(context);

  // 0. Record the plugin version under test from the public login page (no admin login needed).
  const loginHtml = await (await context.request.get('/wp-login.php', { headers: liveAuthorization ? { authorization: liveAuthorization } : {} })).text();
  const version = /advapafo-login\.js\?ver=([0-9a-z.\-]+)/i.exec(loginHtml)?.[1] ?? 'unknown';
  testInfo.annotations.push({ type: 'plugin-under-test', description: 'advanced-passkey-login ' + version });

  // 1. Open the login page (the same entry a visitor uses) and click Nextend's Google button.
  await page.goto('/wp-login.php?redirect_to=' + encodeURIComponent(LIVE_URL + '/wp-admin/'));
  await page.bringToFront();
  const googleButton = page.locator('a[data-plugin="nsl"][data-provider="google"]').first();
  await expect(googleButton, 'The Nextend "Continue with Google" button is missing from wp-login.php.').toBeVisible();

  // Nextend may open Google in a popup or in the same window depending on its settings.
  const popupPromise = page.waitForEvent('popup', { timeout: 8_000 }).catch(() => null);
  await googleButton.click();
  const popup = await popupPromise;
  const googlePage = popup ?? page;

  await expect(googlePage, 'Nextend did not send the browser to Google.').toHaveURL(/accounts\.google\.com/, { timeout: 30_000 });
  await googlePage.bringToFront();

  if (DRY_RUN) {
    await expect(googlePage.getByLabel(/email or phone/i)).toBeVisible({ timeout: 30_000 });
    expect(googlePage.url()).toContain(encodeURIComponent(LIVE_URL + '/wp-login.php?loginSocial=google'));
    return;
  }

  // 2. Manual step: Google sign-in and consent in the popup.
  console.log('\n>>> ACTION REQUIRED (1/2): sign in to Google in the popup window (' + SIGN_IN_TIMEOUT_MS / 1000 + 's limit).\n');

  // 3. Land either in wp-admin (no second factor) or on the WP 2FA challenge.
  const adminUrl = /\/wp-admin\//;
  const challenge = page.locator('body.wp-2fa-login, input#authcode');
  const outcome = await Promise.race([
    page.waitForURL(adminUrl, { timeout: SIGN_IN_TIMEOUT_MS }).then(() => 'bypass' as const),
    challenge.first().waitFor({ state: 'visible', timeout: SIGN_IN_TIMEOUT_MS }).then(() => 'challenge' as const),
  ]);
  testInfo.annotations.push({ type: 'second-factor', description: outcome });
  console.log('\nSecond factor after Google sign-in: ' + outcome + '\n');

  if (EXPECT_2FA) {
    expect(outcome, 'Unexpected second-factor behaviour after Google sign-in.').toBe(EXPECT_2FA);
  }

  if (outcome === 'challenge') {
    // A TOTP code can't be generated without the account's secret, so a person enters it.
    await page.bringToFront();
    console.log('>>> ACTION REQUIRED (2/2): enter your 2FA code in the Chrome window and submit it.\n');
    await page.waitForURL(adminUrl, { timeout: SIGN_IN_TIMEOUT_MS });
  }

  // 4. In wp-admin: the session must belong to the linked account and survive a reload.
  const cookies = await context.cookies();
  expect(cookies.some((cookie) => cookie.name.startsWith('wordpress_logged_in_')), 'No logged-in cookie after sign-in.').toBeTruthy();
  await expect(page.locator('#wp-admin-bar-my-account')).toContainText(EXPECT_USER);
  await page.reload();
  await expect(page, 'Session was lost after a reload.').toHaveURL(adminUrl);
  await expect(page.locator('#wp-admin-bar-my-account')).toContainText(EXPECT_USER);
});

// Baseline: the same account, signing in with a password, must be challenged by WP 2FA. This shows the
// second factor is live, so a "bypass" in the Google test above is specific to the social-login route.
test('password login is challenged by WP 2FA (baseline)', async ({ page, context }, testInfo) => {
  test.skip(DRY_RUN, 'Needs a person to enter the 2FA code.');
  test.setTimeout(SIGN_IN_TIMEOUT_MS + 120_000);
  await authenticateLiveLink(context);

  await page.goto('/wp-login.php?redirect_to=' + encodeURIComponent(LIVE_URL + '/wp-admin/'));
  await page.bringToFront();
  await page.fill('#user_login', process.env.PLAYWRIGHT_ADMIN_USER || 'admin');
  await page.fill('#user_pass', process.env.PLAYWRIGHT_ADMIN_PASS || 'admin');
  await page.locator('#wp-submit').click({ force: true });

  const challenge = page.locator('body.wp-2fa-login, input#authcode');
  await expect(challenge.first(), 'WP 2FA did not challenge the password login.').toBeVisible({ timeout: 30_000 });
  testInfo.annotations.push({ type: 'second-factor', description: 'challenge' });

  // A TOTP code can't be generated without the account's secret, so a person enters it.
  console.log('\n>>> ACTION REQUIRED: enter your 2FA code in the Chrome window and submit it (' + SIGN_IN_TIMEOUT_MS / 1000 + 's limit).\n');
  await page.waitForURL(/\/wp-admin\//, { timeout: SIGN_IN_TIMEOUT_MS });
  await expect(page.locator('#wp-admin-bar-my-account')).toContainText(EXPECT_USER);
});

// Passkey sign-in on a site that also has WP 2FA (and Nextend) active, for an account with 2FA enabled.
// A virtual authenticator stands in for the passkey. The test records what the visitor experiences:
//   signed-in           passkey accepted and no second factor asked for
//   wp-2fa-challenge    WP 2FA's code screen was shown
//   message             the login screen showed a message (text is printed and annotated)
// Set PLAYWRIGHT_EXPECT_PASSKEY_2FA to one of those to make the test assert it.
//
// Scenario matrix (flip the options with wp-cli between runs):
//   setting off                                          -> message           (passkey accepted, 2FA still required)
//   advapafo_passkey_satisfies_second_factor=1, UV       -> signed-in         (verified passkey stands in for 2FA)
//   same setting, advapafo_user_verification=discouraged -> message           (assertion without UV never skips 2FA)
// Note: a virtual authenticator without UV capability (PLAYWRIGHT_VIRTUAL_UV=0) makes Chrome refuse
// the usernameless request, so use the "discouraged" policy to get an assertion without UV instead.
// PLAYWRIGHT_VIRTUAL_UV=0 is kept for experiments only.
// Requires the passkey button to be visible, so turn the plugin's "Conditional UI" setting off first.
test('passkey sign-in with WP 2FA and Nextend active', async ({ page, context }, testInfo) => {
  test.skip(DRY_RUN, 'Needs a person to enter the 2FA code for the initial password login.');
  test.setTimeout(SIGN_IN_TIMEOUT_MS + 180_000);
  await authenticateLiveLink(context);

  const adminUrl = /\/wp-admin\//;
  const challenge = page.locator('body.wp-2fa-login, input#authcode');

  // 1. Password login to register a passkey (WP 2FA asks for the TOTP code, entered by a person).
  await page.goto('/wp-login.php');
  await page.bringToFront();
  await page.fill('#user_login', process.env.PLAYWRIGHT_ADMIN_USER || 'admin');
  await page.fill('#user_pass', process.env.PLAYWRIGHT_ADMIN_PASS || 'admin');
  await page.locator('#wp-submit').click({ force: true });
  await expect(challenge.first()).toBeVisible({ timeout: 30_000 });
  console.log('\n>>> ACTION REQUIRED: enter your 2FA code in the Chrome window and submit it (' + SIGN_IN_TIMEOUT_MS / 1000 + 's limit).\n');
  await page.waitForURL(adminUrl, { timeout: SIGN_IN_TIMEOUT_MS });

  // 2. Register a passkey on a virtual authenticator.
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: VIRTUAL_UV, isUserVerified: VIRTUAL_UV, automaticPresenceSimulation: true },
  });
  await page.goto('/wp-admin/profile.php');
  const registered = page.waitForResponse((r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes('advapafo_finish_registration'));
  await page.locator('#advapafo-passkey-register, #register-passkey-btn').first().click();
  expect((await registered).ok(), 'Passkey registration failed.').toBeTruthy();

  // 3. Sign out (fresh session, same virtual authenticator) and sign in with the passkey.
  await page.goto('about:blank');
  await context.clearCookies();
  await page.goto('/wp-login.php');
  const passkeyButton = page.locator('#advapafo-signin-passkey, #passkey-login-btn').first();
  await expect(passkeyButton, 'Passkey button is hidden; turn the plugin\'s Conditional UI setting off for this test.').toBeVisible();

  const finishLogin = page
    .waitForResponse((r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes('advapafo_finish_login'), { timeout: 30_000 })
    .catch(() => null);
  await passkeyButton.click();
  const finishResponse = await finishLogin;
  const finishInfo = finishResponse
    ? 'finish_login: HTTP ' + finishResponse.status() + ', ' + (finishResponse.headers()['content-type'] ?? 'no content-type')
    : 'finish_login: no request was made (the browser refused the passkey request)';
  console.log('\n' + finishInfo + '\n');
  testInfo.annotations.push({ type: 'finish-login-response', description: finishInfo });

  // 4. What does the visitor experience?
  const notice = page.locator('#login_error, #advapafo-login-notice, #advapafo-passkey-login-message, .advapafo-login-message').filter({ hasText: /\S/ }).first();
  const outcome = await Promise.race([
    page.waitForURL(adminUrl, { timeout: 30_000 }).then(() => 'signed-in' as const),
    challenge.first().waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'wp-2fa-challenge' as const),
    notice.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'message' as const),
  ]);
  testInfo.annotations.push({ type: 'passkey-with-2fa', description: outcome });
  console.log('Passkey sign-in outcome: ' + outcome);

  if (outcome === 'message') {
    const text = (await notice.innerText()).trim();
    testInfo.annotations.push({ type: 'message-text', description: text });
    console.log('Message shown: "' + text + '"\n');
  }

  const expected = process.env.PLAYWRIGHT_EXPECT_PASSKEY_2FA;
  if (expected) {
    expect(outcome, 'Unexpected passkey + 2FA behaviour.').toBe(expected);
  }

  if (outcome === 'wp-2fa-challenge') {
    console.log('>>> ACTION REQUIRED: enter your 2FA code to finish the passkey sign-in.\n');
    await page.waitForURL(adminUrl, { timeout: SIGN_IN_TIMEOUT_MS });
  }
});
