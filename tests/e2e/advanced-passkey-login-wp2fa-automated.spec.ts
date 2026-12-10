import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHmac, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';

/**
 * Fully automated WP 2FA (TOTP) + passkey end-to-end tests. No human input.
 *
 * The suite creates its own administrator ("apf-e2e-2fa") enrolled in WP 2FA with a TOTP secret it
 * generates, so it can compute valid codes itself. Your real accounts and authenticator are never touched.
 * Everything it creates or changes (user, passkeys, plugin options) is removed or restored afterwards.
 *
 * Requires wp-cli access to the site under test (same machine) with WP 2FA and this plugin active:
 *
 *   PLAYWRIGHT_WP_ROOT="/path/to/wordpress" \
 *   [PLAYWRIGHT_WP_CLI=/usr/local/bin/wp] [PLAYWRIGHT_WP_MYSQL_SOCKET=/path/to/mysqld.sock] \
 *   [PLAYWRIGHT_BASE_URL=https://demo.local] \
 *   npx playwright test tests/e2e/advanced-passkey-login-wp2fa-automated.spec.ts
 *
 * Tests for the opt-in "Skip 2FA after a verified passkey" setting are skipped automatically when the
 * installed plugin build does not have it.
 *
 * Replay protection: WP 2FA accepts each TOTP step once. Before every code the suite clears the test user's
 * replay records so several logins can happen inside one 30-second step. Replay protection itself is not
 * what is under test here.
 */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const WP_ROOT = process.env.PLAYWRIGHT_WP_ROOT || '';
const WP_BIN = process.env.PLAYWRIGHT_WP_CLI || 'wp';
const WP_SOCKET = process.env.PLAYWRIGHT_WP_MYSQL_SOCKET || '';
const TEST_LOGIN = 'apf-e2e-2fa';
const TEST_PASSWORD = 'E2e-' + randomBytes(9).toString('hex') + '-Aa1';
const TEST_SECRET = base32Encode(randomBytes(20));

test.skip(!WP_ROOT, 'Set PLAYWRIGHT_WP_ROOT (and optionally PLAYWRIGHT_WP_CLI / PLAYWRIGHT_WP_MYSQL_SOCKET) to run these tests.');
test.describe.configure({ mode: 'serial' });

// ── TOTP (RFC 6238, SHA-1, 6 digits, 30 s) ──────────────────────────────────────────────────────────
function base32Encode(buffer: Buffer): string {
  let bits = '';
  for (const byte of buffer) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

function base32Decode(value: string): Buffer {
  let bits = '';
  for (const char of value.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(char).toString(2).padStart(5, '0');
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

function totp(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const binary = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
  return String(binary % 1_000_000).padStart(6, '0');
}

// ── wp-cli helpers ──────────────────────────────────────────────────────────────────────────────────
function wp(...args: string[]): string {
  const command = WP_SOCKET ? 'php' : WP_BIN;
  const prefix = WP_SOCKET ? ['-d', 'memory_limit=1024M', '-d', 'mysqli.default_socket=' + WP_SOCKET, WP_BIN] : [];
  const output = execFileSync(command, [...prefix, '--path=' + WP_ROOT, ...args], { encoding: 'utf8' });
  return output.trim().split('\n').pop() ?? '';
}

let userId = 0;
let featureAvailable = false;
let originalPolicyJson = '';
const originalOptions = new Map<string, string | null>();
const MANAGED_OPTIONS = ['advapafo_conditional_ui_enabled', 'advapafo_user_verification', 'advapafo_passkey_satisfies_second_factor'];

function setOption(name: string, value: string): void {
  wp('option', 'update', name, value);
}

function enrollTotp(): void {
  const enrolled = wp(
    'eval',
    '$u=get_user_by("id",' + userId + '); \\WP2FA\\Methods\\TOTP::set_user_totp_key("' + TEST_SECRET + '",$u); ' +
      '\\WP2FA\\Admin\\Helpers\\User_Helper::set_enabled_method_for_user("totp",$u); ' +
      '\\WP2FA\\Admin\\Helpers\\User_Helper::set_user_status($u); ' +
      'echo \\WP2FA\\Admin\\Helpers\\User_Helper::is_user_using_two_factor($u->ID) ? "yes" : "no";',
  );
  expect(enrolled, 'The test user was not enrolled in WP 2FA (TOTP).').toBe('yes');
}

function enrollEmail(): void {
  const enrolled = wp(
    'eval',
    '$u=get_user_by("id",' + userId + '); \\WP2FA\\Admin\\Helpers\\User_Helper::set_enabled_method_for_user("email",$u); ' +
      '\\WP2FA\\Admin\\Helpers\\User_Helper::set_nominated_email_for_user($u->user_email,$u); ' +
      '\\WP2FA\\Admin\\Helpers\\User_Helper::set_user_status($u); ' +
      'echo (\\WP2FA\\Admin\\Helpers\\User_Helper::get_enabled_method_for_user($u) === "email") ? "yes" : "no";',
  );
  expect(enrolled, 'The test user was not enrolled in WP 2FA (email).').toBe('yes');
}

function removeEnrollment(): void {
  wp(
    'eval',
    '$u=get_user_by("id",' + userId + '); \\WP2FA\\Admin\\Helpers\\User_Helper::remove_enabled_method_for_user($u); ' +
      '\\WP2FA\\Admin\\Helpers\\User_Helper::set_user_status($u);',
  );
}

/**
 * Put the test user in the state WP 2FA records for "enforced, not enrolled, must set up 2FA now".
 * WP 2FA caches each user's enforcement state, so changing the policy alone does not apply it; the state
 * WP 2FA itself would store is set directly as well.
 */
function enforceForAdministrators(): void {
  wp(
    'eval',
    '$H="\\\\WP2FA\\\\Admin\\\\Helpers\\\\User_Helper"; $u=get_user_by("id",' + userId + '); ' +
      '$p=get_option("wp_2fa_policy"); $p["enforcement-policy"]="all-users"; $p["grace-policy"]="no-grace-period"; update_option("wp_2fa_policy",$p); ' +
      '$H::set_user_state($H::USER_STATE_STATUSES["enforced"],$u); $H::set_user_enforced_instantly(true,$u);',
  );
  const enforced = wp(
    'eval',
    '$H="\\\\WP2FA\\\\Admin\\\\Helpers\\\\User_Helper"; $u=get_user_by("id",' + userId + '); echo ($H::is_enforced($u,true) && !$H::is_user_using_two_factor($u->ID)) ? "yes" : "no";',
  );
  expect(enforced, 'The test user is not in the enforced-but-not-enrolled state.').toBe('yes');
}

async function waitForAutosave(page: Page, optionName: string, trigger: () => Promise<void>): Promise<void> {
  // Match on the response's own JSON (multipart request bodies are unreliable to read over CDP).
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
  const payload = (await (await responsePromise).json()) as { success?: boolean };
  expect(payload.success, 'autosave request failed').toBe(true);
}

/** A valid code for "now", after clearing replay records so it can be used even if one was just accepted. */
function freshCode(): string {
  wp(
    'eval',
    'global $wpdb; $id=' + userId + '; delete_user_meta($id, WP_2FA_PREFIX."last_totp_step"); ' +
      '$wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_name LIKE %s", $wpdb->esc_like("_transient_wp_2fa_totp_claim_".$id."_")."%")); ' +
      '$wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_name LIKE %s", $wpdb->esc_like("_transient_timeout_wp_2fa_totp_claim_".$id."_")."%"));',
  );
  return totp(TEST_SECRET, Math.floor(Date.now() / 1000 / 30));
}

// ── browser helpers ─────────────────────────────────────────────────────────────────────────────────
const CHALLENGE = 'input#authcode';

async function submitPassword(page: Page): Promise<void> {
  await page.goto('/wp-login.php');
  await page.fill('#user_login', TEST_LOGIN);
  await page.fill('#user_pass', TEST_PASSWORD);
  await page.locator('#wp-submit').click({ force: true });
}

async function enterCode(page: Page, code: string): Promise<void> {
  await expect(page.locator(CHALLENGE), 'WP 2FA did not show its code screen.').toBeVisible({ timeout: 20_000 });
  await page.fill(CHALLENGE, code);
  await page.locator(CHALLENGE).press('Enter');
}

async function loginWithPasswordAndCode(page: Page): Promise<void> {
  await submitPassword(page);
  await enterCode(page, freshCode());
  await page.waitForURL(/\/wp-admin\//, { timeout: 30_000 });
}

async function expectLoggedInAsTestUser(page: Page): Promise<void> {
  await expect(page.locator('#wp-admin-bar-my-account')).toContainText(TEST_LOGIN);
}

async function addVirtualAuthenticator(page: Page, context: BrowserContext): Promise<void> {
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
}

/** Password (+ valid TOTP unless WP 2FA is off), register a passkey on a virtual authenticator, then sign out. */
async function registerPasskeyThenSignOut(page: Page, context: BrowserContext, needsCode = true): Promise<void> {
  if (needsCode) {
    await loginWithPasswordAndCode(page);
  } else {
    await submitPassword(page);
    await page.waitForURL(/\/wp-admin\//, { timeout: 30_000 });
  }
  await addVirtualAuthenticator(page, context);
  await page.goto('/wp-admin/profile.php');
  const registered = page.waitForResponse((r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes('advapafo_finish_registration'));
  await page.locator('#advapafo-passkey-register, #register-passkey-btn').first().click();
  expect((await registered).ok(), 'Passkey registration failed.').toBeTruthy();
  await page.goto('about:blank');
  await context.clearCookies();
}

type Outcome = 'signed-in' | 'wp-2fa-challenge' | 'message';

async function signInWithPasskey(page: Page): Promise<{ outcome: Outcome; message: string }> {
  await page.goto('/wp-login.php');
  const button = page.locator('#advapafo-signin-passkey, #passkey-login-btn').first();
  await expect(button, 'Passkey button is hidden (Conditional UI should be off for this suite).').toBeVisible();
  await button.click();

  const notice = page.locator('#login_error, #advapafo-login-notice, #advapafo-passkey-login-message, .advapafo-login-message').filter({ hasText: /\S/ }).first();
  const outcome = await Promise.race([
    page.waitForURL(/\/wp-admin\//, { timeout: 30_000 }).then(() => 'signed-in' as const),
    page.locator(CHALLENGE).waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'wp-2fa-challenge' as const),
    notice.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'message' as const),
  ]);
  const message = outcome === 'message' ? (await notice.innerText()).trim() : '';
  return { outcome, message };
}

// ── fixture ─────────────────────────────────────────────────────────────────────────────────────────
test.beforeAll(() => {
  const plugins = wp('plugin', 'list', '--status=active', '--field=name', '--format=csv');
  if (!/wp-2fa/.test(wp('eval', 'echo implode(",", get_option("active_plugins", array()));'))) {
    throw new Error('WP 2FA must be active on the site under test. Active plugin check: ' + plugins);
  }

  for (const name of MANAGED_OPTIONS) {
    originalOptions.set(name, wp('eval', 'echo get_option("' + name + '", "__unset__");'));
  }
  featureAvailable = wp('eval', 'echo method_exists("ADVAPAFO_Passkeys","passkey_satisfied_second_factor") ? "yes" : "no";') === 'yes';

  try {
    wp('user', 'delete', TEST_LOGIN, '--yes');
  } catch {
    // Not present from an earlier run.
  }
  userId = Number(wp('user', 'create', TEST_LOGIN, TEST_LOGIN + '@example.test', '--role=administrator', '--user_pass=' + TEST_PASSWORD, '--porcelain'));
  enrollTotp();
  originalPolicyJson = wp('option', 'get', 'wp_2fa_policy', '--format=json');

  setOption('advapafo_conditional_ui_enabled', '0');
  setOption('advapafo_user_verification', 'required');
  if (featureAvailable) setOption('advapafo_passkey_satisfies_second_factor', '0');

  // Paid Memberships Pro blocks an IP after 10 failed logins in 15 minutes, which back-to-back runs of this suite can hit.
  wp('eval', 'global $wpdb; $wpdb->query( "DELETE FROM {$wpdb->options} WHERE option_name LIKE \'\\\\_transient\\\\_pmpro\\\\_spam\\\\_activity\\\\_%\' OR option_name LIKE \'\\\\_transient\\\\_timeout\\\\_pmpro\\\\_spam\\\\_activity\\\\_%\'" );');
});

test.afterAll(() => {
  // Make sure WP 2FA is active again and its policy is exactly as it was, whatever a failed test left behind.
  try {
    wp('plugin', 'activate', 'wp-2fa');
  } catch {
    // Already active.
  }
  if (originalPolicyJson) {
    wp('option', 'update', 'wp_2fa_policy', originalPolicyJson, '--format=json');
  }
  if (userId) {
    wp(
      'eval',
      'global $wpdb; $id=' + userId + '; ' +
        '$wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->prefix}advapafo_credentials WHERE user_id=%d", $id)); ' +
        '$wpdb->query($wpdb->prepare("DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s", $wpdb->esc_like("_transient_wp_2fa_totp_claim_".$id."_")."%", $wpdb->esc_like("_transient_timeout_wp_2fa_totp_claim_".$id."_")."%"));',
    );
    wp('user', 'delete', String(userId), '--yes');
  }
  for (const [name, value] of originalOptions) {
    if (value === '__unset__') {
      wp('option', 'delete', name);
    } else if (value !== null) {
      setOption(name, value);
    }
  }
});

// ── tests ───────────────────────────────────────────────────────────────────────────────────────────
test.describe('WP 2FA (TOTP) with a password login', () => {
  test('a valid TOTP code completes the login', async ({ page }) => {
    await loginWithPasswordAndCode(page);
    await expectLoggedInAsTestUser(page);
  });

  test('an invalid code is rejected and does not log in', async ({ page }) => {
    await submitPassword(page);
    // A code from far outside WP 2FA's accepted window is deterministically wrong.
    await enterCode(page, totp(TEST_SECRET, Math.floor(Date.now() / 1000 / 30) + 1000));
    await expect(page).not.toHaveURL(/\/wp-admin\//);
    await expect(page.locator(CHALLENGE)).toBeVisible();
    expect((await page.context().cookies()).some((c) => c.name.startsWith('wordpress_logged_in_'))).toBeFalsy();
  });
});

test.describe('Passkey sign-in on an account with WP 2FA', () => {
  test('setting off: the passkey is accepted but 2FA is still required, with a clear message', async ({ page, context }) => {
    if (featureAvailable) setOption('advapafo_passkey_satisfies_second_factor', '0');
    await registerPasskeyThenSignOut(page, context);

    const { outcome, message } = await signInWithPasskey(page);
    expect(outcome).toBe('message');
    expect(message).toMatch(/additional step/i);

    // The documented fallback works: password, then the 2FA code.
    await loginWithPasswordAndCode(page);
    await expectLoggedInAsTestUser(page);
  });

  test('setting on + user verification: a verified passkey signs in without a 2FA code', async ({ page, context }) => {
    test.skip(!featureAvailable, 'This plugin build has no "Skip 2FA after a verified passkey" setting.');
    setOption('advapafo_passkey_satisfies_second_factor', '1');
    await registerPasskeyThenSignOut(page, context);

    const { outcome } = await signInWithPasskey(page);
    expect(outcome, 'A verified passkey should satisfy the second factor when the setting is on.').toBe('signed-in');
    await expectLoggedInAsTestUser(page);
  });

  test('setting on, but no user verification: 2FA is still required', async ({ page, context }) => {
    test.skip(!featureAvailable, 'This plugin build has no "Skip 2FA after a verified passkey" setting.');
    setOption('advapafo_passkey_satisfies_second_factor', '1');
    // "discouraged" makes Chrome skip user verification, so the signed assertion carries UV=0.
    setOption('advapafo_user_verification', 'discouraged');
    try {
      await registerPasskeyThenSignOut(page, context);
      const { outcome, message } = await signInWithPasskey(page);
      expect(outcome).toBe('message');
      expect(message).toMatch(/additional step/i);
    } finally {
      setOption('advapafo_user_verification', 'required');
    }
  });

  test('setting on: a password login is still challenged for a 2FA code', async ({ page }) => {
    test.skip(!featureAvailable, 'This plugin build has no "Skip 2FA after a verified passkey" setting.');
    setOption('advapafo_passkey_satisfies_second_factor', '1');
    await submitPassword(page);
    await expect(page.locator(CHALLENGE), 'Password logins must still get the 2FA challenge.').toBeVisible({ timeout: 20_000 });
    await enterCode(page, freshCode());
    await page.waitForURL(/\/wp-admin\//, { timeout: 30_000 });
    await expectLoggedInAsTestUser(page);
  });
});

test.describe('The "Skip 2FA after a verified passkey" switch', () => {
  test('the Advanced tab switch saves, persists across a reload, and can be turned off', async ({ page }) => {
    test.skip(!featureAvailable, 'This plugin build has no "Skip 2FA after a verified passkey" setting.');
    const OPTION = 'advapafo_passkey_satisfies_second_factor';
    setOption(OPTION, '0');

    await loginWithPasswordAndCode(page);
    const openAdvanced = async (): Promise<void> => {
      await page.goto('/wp-admin/options-general.php?page=advanced-passkey-login');
      const href = await page.locator('.advapafo-tabs .advapafo-tab:has-text("Advanced")').first().getAttribute('href');
      await page.goto(href ?? '/wp-admin/options-general.php?page=advanced-passkey-login&tab=advanced');
    };
    const toggle = () => page.locator('input[name="' + OPTION + '"]').first();
    const flip = (checked: boolean) =>
      waitForAutosave(page, OPTION, () =>
        toggle().evaluate((node, value) => {
          const input = node as HTMLInputElement;
          input.checked = Boolean(value);
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }, checked),
      );

    await openAdvanced();
    await expect(toggle()).not.toBeChecked();
    await flip(true);
    expect(wp('option', 'get', OPTION), 'The switch did not save "on".').toBe('1');

    await openAdvanced();
    await expect(toggle(), 'The switch did not persist across a page load.').toBeChecked();

    await flip(false);
    expect(wp('option', 'get', OPTION), 'The switch did not save "off".').toBe('0');
  });
});

test.describe('Account edge cases with the setting on', () => {
  test.beforeEach(() => {
    test.skip(!featureAvailable, 'This plugin build has no "Skip 2FA after a verified passkey" setting.');
    setOption('advapafo_passkey_satisfies_second_factor', '1');
  });

  test('not enrolled in 2FA (and not enforced): the passkey signs in normally', async ({ page, context }) => {
    await registerPasskeyThenSignOut(page, context);
    try {
      removeEnrollment();
      const { outcome } = await signInWithPasskey(page);
      expect(outcome).toBe('signed-in');
      await expectLoggedInAsTestUser(page);
    } finally {
      enrollTotp();
    }
  });

  // In this demo configuration WP 2FA lets an enforced-but-unenrolled administrator straight in (even with a
  // password), so this cannot assert "blocked". It asserts the invariant that matters for the setting: a
  // verified passkey never gets past WP 2FA where a password login would not. (WP 2FA's skip filter is only
  // consulted when it is about to show its code screen, which unenrolled users never reach.)
  test('enforced but not enrolled: a passkey is treated exactly like a password login', async ({ page, context }) => {
    await registerPasskeyThenSignOut(page, context);
    try {
      removeEnrollment();
      enforceForAdministrators();
      await submitPassword(page);
      const passwordReachedAdmin = await page.waitForURL(/\/wp-admin\//, { timeout: 8_000 }).then(() => true, () => false);

      await page.goto('about:blank');
      await context.clearCookies();
      enforceForAdministrators();
      const { outcome } = await signInWithPasskey(page);
      expect(outcome === 'signed-in', 'The passkey got past WP 2FA where a password login did not (or the reverse).').toBe(passwordReachedAdmin);
    } finally {
      wp('option', 'update', 'wp_2fa_policy', originalPolicyJson, '--format=json');
      enrollTotp();
    }
  });

  // WP 2FA also applies its skip filter on the grace-period reminder screen. Skipping there makes WP 2FA mark an
  // unenrolled user as "enforced instantly" and push them to setup, so the passkey must not skip for them.
  test('unenrolled user in a grace period: the passkey does not change their WP 2FA enforcement state', async ({ page, context }) => {
    const helper = '$H="\\\\WP2FA\\\\Admin\\\\Helpers\\\\User_Helper"; ';
    const enforcedInstantly = (): string =>
      wp('eval', helper + '$u=get_user_by("id",' + userId + '); echo $H::get_user_enforced_instantly($u) ? "1" : "0";').trim();

    await registerPasskeyThenSignOut(page, context);
    try {
      wp(
        'eval',
        helper + '$u=get_user_by("id",' + userId + '); $H::remove_enabled_method_for_user($u); ' +
          '$p=get_option("wp_2fa_policy"); $p["enforcement-policy"]="all-users"; $p["grace-policy"]="use-grace-period"; $p["grace-period"]=3; $p["grace-period-denominator"]="days"; update_option("wp_2fa_policy",$p); ' +
          '$H::set_user_state($H::USER_STATE_STATUSES["enforced"],$u); $H::set_user_enforced_instantly(false,$u); $H::set_grace_period(time()+3*DAY_IN_SECONDS,$u);',
      );
      expect(enforcedInstantly()).toBe('0');

      const { outcome } = await signInWithPasskey(page);
      expect(outcome, 'The passkey must not be treated as a satisfied second factor for an unenrolled user.').not.toBe('signed-in');
      expect(enforcedInstantly(), 'The passkey sign-in must not flip the user to "enforced instantly".').toBe('0');
    } finally {
      wp('option', 'update', 'wp_2fa_policy', originalPolicyJson, '--format=json');
      enrollTotp();
    }
  });

  // WP 2FA's own lockouts must still win over the skip filter.
  test('wrong-code lockout: a locked-out user is refused even with a verified passkey', async ({ page, context }) => {
    await registerPasskeyThenSignOut(page, context);
    try {
      wp('user', 'meta', 'update', String(userId), 'wp_2fa_second_factor_limit', '{"locked_until":' + (Math.floor(Date.now() / 1000) + 600) + '}', '--format=json');
      const { outcome } = await signInWithPasskey(page);
      expect(outcome, 'A user locked out for wrong 2FA codes must not get in with a passkey.').not.toBe('signed-in');
      const cookies = await context.cookies();
      expect(cookies.some((c) => c.name.startsWith('wordpress_logged_in_')), 'No logged-in cookie may be issued.').toBe(false);
    } finally {
      wp('user', 'meta', 'delete', String(userId), 'wp_2fa_second_factor_limit');
    }
  });

  // WP 2FA enforces this lock through core's wp_authenticate_user filter, which a passkey sign-in must honour too.
  for (const scenario of [
    { setting: '1', enrolled: true },
    { setting: '0', enrolled: false },
  ]) {
    test('grace-period account lock (setting ' + scenario.setting + ', ' + (scenario.enrolled ? 'enrolled' : 'not enrolled') + '): a locked account is refused with a passkey', async ({ page, context }) => {
      setOption('advapafo_passkey_satisfies_second_factor', scenario.setting);
      await registerPasskeyThenSignOut(page, context);
      try {
        if (!scenario.enrolled) {
          removeEnrollment();
        }
        wp('user', 'meta', 'update', String(userId), 'wp_2fa_is_locked', '1');
        const { outcome } = await signInWithPasskey(page);
        expect(outcome, 'A user whose account WP 2FA locked must not get in with a passkey.').not.toBe('signed-in');
        const cookies = await context.cookies();
        expect(cookies.some((c) => c.name.startsWith('wordpress_logged_in_')), 'No logged-in cookie may be issued.').toBe(false);
      } finally {
        wp('user', 'meta', 'delete', String(userId), 'wp_2fa_is_locked');
        enrollTotp();
      }
    });
  }

  test('email 2FA method: a verified passkey skips the code when on, and still needs it when off', async ({ page, context }) => {
    await registerPasskeyThenSignOut(page, context);
    try {
      enrollEmail();

      setOption('advapafo_passkey_satisfies_second_factor', '0');
      const off = await signInWithPasskey(page);
      expect(off.outcome, 'With the setting off, 2FA must still be required for the email method.').not.toBe('signed-in');

      await page.goto('about:blank');
      await context.clearCookies();
      setOption('advapafo_passkey_satisfies_second_factor', '1');
      const on = await signInWithPasskey(page);
      expect(on.outcome, 'A verified passkey should skip the email code when the setting is on.').toBe('signed-in');
      await expectLoggedInAsTestUser(page);
    } finally {
      enrollTotp();
    }
  });

  test('WP 2FA deactivated: the plugin and passkey sign-in work normally', async ({ page, context }) => {
    wp('plugin', 'deactivate', 'wp-2fa');
    try {
      await registerPasskeyThenSignOut(page, context, false);
      const { outcome } = await signInWithPasskey(page);
      expect(outcome).toBe('signed-in');
      await expectLoggedInAsTestUser(page);
    } finally {
      wp('plugin', 'activate', 'wp-2fa');
    }
  });
});
