import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Regression for "1.3.0 breaks Nextend social login": a social login that establishes its own
// session after the OAuth callback must remain logged in while this plugin is active.
// Requires Nextend Social Login with the Google provider enabled and "tested" (dummy credentials
// are fine) and a subscriber whose email is MOCK_EMAIL. Google itself is mocked: the browser leg
// via route interception, the server-side token/userinfo calls via a temporary mu-plugin.
const WP_ROOT = process.env.PLAYWRIGHT_WP_ROOT || '/Users/markbest/Local Sites/demo/app/public';
const MOCK_EMAIL = process.env.PLAYWRIGHT_NSL_EMAIL || 'nsl-mock@example.test';
const MU_DIR = join(WP_ROOT, 'wp-content', 'mu-plugins');
const MU_FILE = join(MU_DIR, 'advapafo-e2e-mock-google.php');

const MOCK_GOOGLE_MU_PLUGIN = `<?php
add_filter(
	'pre_http_request',
	function ( $pre, $args, $url ) {
		$ok = static function ( array $body ) {
			return array(
				'headers'  => array( 'content-type' => 'application/json' ),
				'body'     => wp_json_encode( $body ),
				'response' => array( 'code' => 200, 'message' => 'OK' ),
				'cookies'  => array(),
				'filename' => null,
			);
		};
		if ( false !== strpos( $url, 'oauth2.googleapis.com/token' ) ) {
			return $ok( array( 'access_token' => 'mock-token', 'token_type' => 'Bearer', 'expires_in' => 3600 ) );
		}
		if ( false !== strpos( $url, 'googleapis.com/oauth2/v2/userinfo' ) ) {
			return $ok(
				array(
					'id'          => '1234567890',
					'email'       => '${MOCK_EMAIL}',
					'name'        => 'Nsl Mock',
					'given_name'  => 'Nsl',
					'family_name' => 'Mock',
				)
			);
		}
		return $pre;
	},
	10,
	3
);
`;

test.describe('Nextend Social Login compatibility', () => {
  test.afterEach(() => {
    rmSync(MU_FILE, { force: true });
  });

  test('session established by Nextend after the OAuth callback persists', async ({ page }) => {
    test.skip(!existsSync(WP_ROOT), 'WordPress root not found; set PLAYWRIGHT_WP_ROOT.');

    mkdirSync(MU_DIR, { recursive: true });
    writeFileSync(MU_FILE, MOCK_GOOGLE_MU_PLUGIN);

    // Chromium does not let route handlers intercept a redirect hop in a navigation, so follow
    // Nextend's redirect to Google manually (sharing the page's cookie jar) and play Google's part.
    const start = await page.context().request.get('/wp-login.php?loginSocial=google', { maxRedirects: 0 });
    expect(start.status()).toBe(302);
    const auth = new URL(start.headers()['location']);
    expect(auth.hostname).toBe('accounts.google.com');

    const callback = new URL(auth.searchParams.get('redirect_uri') ?? '');
    callback.searchParams.set('code', 'mock-code');
    callback.searchParams.set('state', auth.searchParams.get('state') ?? '');
    await page.goto(callback.toString());
    await page.waitForLoadState('load');

    const cookies = await page.context().cookies();
    expect(
      cookies.some((c) => c.name.startsWith('wordpress_logged_in_')),
      'Social login did not leave the visitor with a logged-in cookie.',
    ).toBeTruthy();

    await page.goto('/');
    await expect(page.locator('body'), 'The front end does not recognise the visitor as logged in.').toHaveClass(/\blogged-in\b/);
  });
});
