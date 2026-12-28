=== Advanced Passkeys for Secure Login ===
Contributors: wppasskey, mbuiux
Tags: passkeys, webauthn, passwordless, login, two-factor
Requires at least: 6.0
Tested up to: 7.2
Stable tag: 1.5.2
Requires PHP: 8.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Add passwordless WebAuthn passkey login with Face ID, Touch ID, Windows Hello, and hardware keys—plus WooCommerce, EDD, and opt-in WP 2FA support.

== Description ==

Passwords are the single biggest security liability for your WordPress site. They get leaked, reused, and exploited by automated brute-force attacks every single day. While standard Two-Factor Authentication (2FA) adds a layer of safety, typing in temporary codes from SMS or authenticator apps introduces workflow friction that hurts user adoption and slows down your team.

**Advanced Passkeys for Secure Login** brings fast, phishing-resistant login to WordPress using the official **FIDO2 / WebAuthn** standard. Tested up to **WordPress 7.2**, it combines native Gutenberg blocks, ready-to-use WooCommerce and membership integrations, an opt-in **WP 2FA skip setting**, and **code-managed configuration** for agencies and developers.

Users register a secure passkey once using their device's built-in biometric sensor (Face ID, Touch ID, Windows Hello), device PIN, or a hardware security key (like a YubiKey). Future sign-ins bypass traditional password fields and cut credential-theft risk.

=== Out-of-the-Box WooCommerce, Membership & LMS Integrations ===
Don't settle for basic plugins that only support the default `wp-login.php` screen. Advanced Passkeys features dependency-aware integration modules that automatically add passkey login cards, shortcodes, and **native Gutenberg blocks** to your existing platform ecosystem:
- **WooCommerce** (Customer account & checkout login + account details prompt)
- **Easy Digital Downloads (EDD)** (Customer login & account management)
- **MemberPress** & **Paid Memberships Pro (PMPro)** (Member portal protection)
- **LearnDash** (Instant student sign-in to prevent account sharing)
- **Ultimate Member** & **BuddyBoss** (Biometric profiles for communities)
- **Gravity Forms** (Protected frontend user-registration flows)

=== What Sets Advanced Passkeys Apart ===
- **Skip Redundant WP 2FA Codes (Opt-In):** When enabled, a user-verified passkey (Face ID, Touch ID, Windows Hello, or PIN) skips the extra WP 2FA prompt. Password sign-ins still require 2FA, and unverified passkeys never skip it.
- **Native Gutenberg Blocks + Shortcodes:** Ships with core editor blocks and shortcodes—plus dedicated login cards for WooCommerce, EDD, MemberPress, PMPro, LearnDash, Ultimate Member, BuddyBoss, and Gravity Forms.
- **Code-Managed Policies (`wp-config.php`):** Lock settings in version control via `ADVAPAFO_SETTINGS` or the `advapafo_local_configuration` filter, with a clear **Managed via code** badge in wp-admin.
- **Privacy-Safe Audit Log:** Track logins and authenticator usage with pseudonymized user hashes and masked IP addresses—raw IPs are never stored.
- **Multisite-Ready Table Provisioning:** Dynamically partitions tables via `$wpdb->prefix` and automatically provisions tables for existing and new sites on network activation.

=== Why Smart Site Owners Choose Passkeys ===
- **Strong Phishing Resistance:** Passkeys are cryptographically bound to your specific domain name. A fake login page or copycat site cannot reuse a passkey issued for your real site.
- **Reduce Brute-Force Risk:** Passkey login does not rely on a static password being typed into the login form, reducing exposure to automated password-guessing attacks.
- **Painless Cross-Device Sync:** Works natively with iCloud Keychain, Google Password Manager, and 1Password for reliable cross-device access across desktop, mobile, and tablet.

=== Enterprise-Grade Security, Built on WebAuthn Level 3 ===
Advanced Passkeys for Secure Login tracks the WebAuthn Level 3 specification closely so your site benefits from modern browser security protections:
- **Cross-Origin Embed Allowlist:** Passkey ceremonies started from inside a cross-origin iframe are rejected by default, with an admin-configurable allowlist for trusted HTTPS origins.
- **Optional WebAuthn Signal API Sync:** Keep a user's browser and password manager informed when a passkey is revoked or an account name changes, so stale entries don't linger in autofill suggestions (off by default).
- **Always-Visible Sign-In Feedback:** If a passkey sign-in attempt doesn't complete—a timeout, a mismatched device, or a rejected request—the login screen clearly tells the user what happened.
- **Modern Credential Tracking:** Every passkey records Backup Eligible and Backup State status (whether it can sync across devices), and attestation defaults conservatively to avoid trusting unverified hardware claims.
- **Broad Browser Compatibility:** Conditional UI (passkey autofill) and sign-in requests follow native serialization APIs across Safari/WebKit, Chrome, Edge, and Firefox.

== Features ==

- **One-Click Passwordless Authentication:** Adds a native, highly visible "Sign in with Passkey" button directly to your core WordPress login screens.
- **Conditional UI Autofill Support:** Offers optional browser-native passkey autofill prompts when a user focuses on the username field.
- **Opt-In WP 2FA Bypass:** Verified passkey sign-ins can skip redundant WP 2FA prompts (`advapafo_passkey_satisfies_second_factor` filter included for developers).
- **Cross-Origin Embed Allowlist:** Blocks passkey ceremonies from unexpected cross-origin iframes by default, with an admin-configurable allowlist for trusted HTTPS origins.
- **Optional WebAuthn Signal API Sync:** Strictly opt-in syncing that keeps a user's browser/password manager aware of revoked credentials and account-name changes.
- **Clear Sign-In Failure Messaging:** Plain-language feedback when a passkey sign-in doesn't complete.
- **Ecosystem-Aware Gutenberg Blocks & Shortcodes:** Automatically registers matching frontend login cards and components for active third-party plugins.
- **High-Yield Admin Nudge Notices:** Built-in dashboard reminders guide eligible users to secure their accounts with a passkey.
- **Granular Role-Based Security Policies:** Configure exactly which user roles can use biometric authentication (default: Administrators only).
- **Developer-Managed Overrides:** Manage passkey settings in PHP using the `advapafo_local_configuration` filter or the `ADVAPAFO_SETTINGS` constant.
- **Theme Template Customization:** Override the login button template via `/advanced-passkeys/login/button.php` inside your child theme.
- **Advanced Analytics Dashboard & Full Audit Log:** Live Authenticator Overview card, Last Login trail, and a searchable, sortable, filterable paginated login-activity log.
- **Privacy-Safe Activity Logging:** Uses pseudonymized user references and masked IP addresses—disable logging anytime from Settings > Advanced Passkeys > Advanced.
- **Hardened Brute-Force Rate Limiting:** Strict local connection limits backed by automated daily cleanup crons.
- **Multisite Network Provisioning:** Dynamic table partitioning and automatic provisioning across WordPress Multisite networks.
- **Clean Uninstall:** Removes all plugin tables and `advapafo_*` options on deletion.

== Installation ==

= Automatic installation =

1. In your WordPress dashboard, navigate to **Plugins > Add New**.
2. Search for **Advanced Passkeys for Secure Login**.
3. Click **Install Now** and then click **Activate**.
4. Navigate to **Settings > Advanced Passkeys** to fine-tune your security configuration.

= Manual installation =

1. Download the plugin ZIP archive file from WordPress.org.
2. In your dashboard, go to **Plugins > Add New > Upload Plugin** and choose the downloaded file.
3. Click **Activate**.
4. Navigate to **Settings > Advanced Passkeys** to get started.

= Quick Start Onboarding Guide =

1. Head to **Settings > Advanced Passkeys** — confirm passkeys are enabled and review your allowed user roles.
2. Navigate directly to **Users > Your Profile** and register your first passkey.
3. Sign out of your dashboard to confirm the secure **Sign in with Passkey** button appears below the password form.
4. *Pro Tip:* Register a secondary backup passkey (such as a mobile device or physical hardware key) to ensure you have a fallback access path.

= Local Development & Staging Environments =

The official WebAuthn protocol strictly mandates a secure connection context (HTTPS) in production. To protect your site, the plugin blocks live passkey validation over unsecured HTTP web connections.

If you are a developer testing locally on a development server environment without a local SSL certificate installed, you can bypass this security restriction by defining this helper flag inside your local `wp-config.php` file:

`define( 'ADVAPAFO_ALLOW_HTTP', true );` *(Warning: Never define this configuration constant on a live production environment!)*

== Frequently Asked Questions ==

= Does this replace standard WordPress passwords entirely? =

No. Passkeys function as a high-security alternative login method. Users retain their standard WordPress password as a fallback authentication method if their passkey device is missing or unavailable.

= Does this work with two-factor authentication (2FA) plugins such as WP 2FA? =

Yes, with a choice. By default a passkey sign-in is treated like any other first step, so a 2FA plugin that is enforced for the account still asks for its code and the sign-in cannot finish on the passkey alone (the login screen explains that an additional step is needed). If a passkey verified with a fingerprint, face or device PIN is acceptable as two factors on your site, turn on "Skip 2FA after a verified passkey" in the Advanced tab. For WP 2FA, a verified passkey sign-in then skips its extra code. Password and social sign-ins are unaffected and still get the 2FA challenge, and a passkey that was not user-verified never skips 2FA. Developers can adjust the decision with the `advapafo_passkey_satisfies_second_factor` filter, or call `ADVAPAFO_Passkeys::passkey_satisfied_second_factor( $user )` from another 2FA integration.

= Does this plugin require an active SSL Certificate (HTTPS)? =

Yes, in live production environments. Secure biometric authentication requires an encrypted HTTPS context to communicate safely with authenticators. To preview features locally via standard HTTP, please refer to the local development instructions outlined in the Installation section.

= Can developers manage passkey policies directly in code? =

Yes, seamlessly. Agency teams and developers can manage the plugin's complete option array using the centralized `advapafo_local_configuration` filter or the global `ADVAPAFO_SETTINGS` PHP array constant. Setting your policy in code locks the matching WordPress admin dashboard control, displaying a clear **Managed via code** status flag to prevent configuration drift.

= Which major browsers, platforms, and biometric devices are supported? =

Any operating system and browser that supports modern WebAuthn standards (supported by all primary vendors since 2022). This covers Apple Safari, Google Chrome, Mozilla Firefox, and Microsoft Edge across macOS, iOS, Windows Hello biometrics, Android fingerprint scanners, and physical FIDO2/U2F keys like YubiKeys.

= Can I restrict passkey creation to specific user roles? =

Yes. Navigate to **Settings > Advanced Passkeys > Eligible Roles** to limit access. The plugin defaults to Administrators only, and you can enable passkey access for Subscribers, Customers, or custom membership roles as needed.

= Which dynamic shortcodes are packaged with the plugin? =

**Global Core Shortcodes:**
- `[advapafo_login_button]` — Renders the standalone passkey login button.
- `[advapafo_register_button]` — Places a passkey enrollment trigger on any frontend layout.
- `[advapafo_passkey_profile]` — Displays a full credential management table for logged-in profiles.
- `[advapafo_passkey_prompt]` — Embeds an interactive onboarding registration area.

**Ecosystem Integration Shortcodes:** (Automatically responsive when companion plugins are active)
- `[advapafo_woocommerce_login]`
- `[advapafo_edd_login]`
- `[advapafo_memberpress_login]`
- `[advapafo_ultimate_member_login]`
- `[advapafo_learndash_login]`
- `[advapafo_buddyboss_login]`
- `[advapafo_gravityforms_login]`
- `[advapafo_pmp_login]`

= Which integrated Gutenberg Blocks are available? =

When an ecosystem dependency is active on your site, the plugin registers optimized, native core editor blocks:
- `advanced-passkey-login/woocommerce-login-card`
- `advanced-passkey-login/edd-login-card`
- `advanced-passkey-login/memberpress-login-card`
- `advanced-passkey-login/ultimate-member-login-card`
- `advanced-passkey-login/learndash-login-card`
- `advanced-passkey-login/buddyboss-login-card`
- `advanced-passkey-login/gravityforms-login-card`
- `advanced-passkey-login/pmp-login-card`

= What system PHP extensions must be active on my server hosting? =

The plugin runs on standard, lightweight modern server components requiring the `openssl`, `mbstring`, and `json` extensions. These packages are pre-compiled and running out of the box on nearly all managed WordPress web hosts.

= Is the plugin fully WordPress Multisite network compatible? =

Yes. Database tables partition dynamically across your network using `$wpdb->prefix`. Network activation provisions the plugin tables for existing sites and newly created network sites.

= Can I use a custom Relying Party ID (RP ID) for complex subdomain setups? =

Yes. For compatible subdomain setups, declare your root domain within your site's `wp-config.php` file:
`define( 'ADVAPAFO_RP_ID', 'yourdomain.com' );`

= Can I override the passkey login button HTML templates in my theme files? =

Yes. Copy the plugin's internal markup template directly into your theme's active folder structure:
`/wp-content/themes/your-active-theme/advanced-passkeys/login/button.php`

= What happens to my database data if I delete the plugin? =

Deactivating the plugin preserves passkey records and settings. Running the default WordPress delete routine removes the plugin's credential, rate-limit, and log tables alongside matching `advapafo_*` configuration rows.

= What does the Audit Log store, and is it privacy-safe? =

Yes. Audit log entries never include a raw IP address, email address, username, or free-text message. Each event stores only: a pseudonymized user reference (a one-way HMAC hash, not the raw user ID), the event type and timestamp, the authenticator provider (for passkey events), and a masked IP address for geographic/abuse context — the last octet of IPv4 addresses (and the last 64 bits of IPv6 addresses) is zeroed out before storage, so the exact originating address is never recorded. You can turn activity logging off entirely at **Settings > Advanced Passkeys > Advanced > Activity & audit logging**.

= How does the plugin identify authenticators? =

It matches each passkey's AAGUID against a built-in list of known providers. Developers can extend the list with the `advapafo_authenticator_aaguid_map` filter (AAGUID => provider label).

== Developer Configuration ==

Advanced Passkeys supports code-managed configuration for developers, agencies, and infrastructure teams that deploy settings through version control. This helps apply the same passkey policy across many sites without manual option changes.

= Configuration evaluation priority order =

When resolving a configuration key, the plugin respects this strict top-down hierarchy:

1. Centralized `advapafo_local_configuration` hook filter
2. Global `ADVAPAFO_SETTINGS` array constant definition
3. Site-level `advapafo_settings` option array map
4. Single historical legacy `advapafo_*` options
5. Core plugin out-of-the-box system defaults

Values resolve individually by index key. Overriding a key like `login_challenge_ttl` via code leaves your remaining settings completely manageable via the dashboard UI or database choices.

= Example: Enforce HTTPS and restrict passkey enrollment to administrators =

Drop this configuration array inside your active theme's functions file or a custom functionality plugin:

    <?php
    add_filter(
        'advapafo_local_configuration',
        static function ( array $configuration ): array {
            return array_replace(
                $configuration,
                array(
                    'enforce_https'  => true,
                    'eligible_roles' => array( 'administrator' ),
                )
            );
        }
    );

= Example: Global array constant configuration within wp-config.php =

For automated environments that favor infrastructure-level array maps, define this constant:

    define(
        'ADVAPAFO_SETTINGS',
        array(
            'conditional_ui_enabled'     => true,
            'login_challenge_ttl'        => 300,
            'registration_challenge_ttl' => 300,
            'max_passkeys_per_user'      => 0,
        )
    );

== Screenshots ==

1. The unified site security dashboard panel tracking passkey performance metrics, active provider charts, and live login logs.
2. The core configuration settings view showing role management selections, biometric behaviors, and integrated platform switches.
3. The advanced developer configuration panel exposing parameters for WebAuthn RP IDs, token lifetimes, and security connection locks.
4. The helper copy dashboard offering copy-ready Gutenberg module paths and complete shortcode templates for clean site layout assembly.
5. The frontend User Profile responsive administration panel where site users manage, name, and revoke credentials.
6. The standard core WordPress login layout showing the passkey sign-in button below the password form.
7. The returning user login state demonstrating the Last used device indicator pill for returning passkey users.

== Changelog ==

= 1.5.2 =
- Improved: refreshed the bundled authenticator provider list (46 to 67 providers).

= 1.5.1 =
- Added: a low-friction, value-triggered review request. After a site reaches 5 successful passkey logins (or 14 days since the first one), a dismissible two-step banner appears on the WP Dashboard and the plugin's own settings page for admins, asking whether the plugin has been helpful before linking to a WordPress.org review. Users can permanently dismiss it or snooze it for 30 days; it never appears during initial setup or alongside the plugin's own error/warning notices.
- Changed: the admin footer review prompt now reads "Finding Advanced Passkeys useful? A quick 5-star review helps keep the free version growing. Thank you!" with the rating text and stars combined into a single link.

= 1.5.0 =
- Added: opt-in "Skip 2FA after a verified passkey" setting (Advanced tab, off by default). When a passkey sign-in was verified on the user's device (fingerprint, face or PIN), the extra code from a supported 2FA plugin (currently WP 2FA) is skipped. Password sign-ins still require 2FA, and a passkey without user verification never skips it. Developers can adjust the decision with the new `advapafo_passkey_satisfies_second_factor` filter, and other 2FA integrations can call `ADVAPAFO_Passkeys::passkey_satisfied_second_factor( $user )`.
- Fixed: the passkey login screen no longer tells users to check that admin-ajax.php is reachable when the site returns an unexpected (non-JSON) response. If that happens after the passkey was accepted (for example a 2FA plugin takes over the sign-in), a clear, translatable message explains that an additional step is needed and to sign in with a password; otherwise a generic unexpected-response message is shown.
- Changed: the one-time credentials table schema patches now run only on admin and admin-ajax requests (never on front-end, wp-login.php or third-party login callback requests), suppress database errors, and are retried if they fail.

= 1.4.1 =
- Changed: WordPress.org repository assets (banners, icon, screenshots) are no longer copied into the plugin package, making the download smaller. They are still published to the plugin page.

= 1.4.0 =
- Added: `advapafo_webauthn_created` action hook, fired right after the WebAuthn instance is created, so integrations (for example native mobile app wrappers) can configure it directly without modifying plugin files.
- Added: passkey-based step-up reauthentication (preferred over password) is now required before registering a new passkey on a stale/aged session, to prevent a hijacked session from silently planting a persistent passkey on the account.
- Added: a styled confirmation modal now protects passkey revocation, replacing the plain browser confirmation dialog.
- Added: first-run activation redirect to the settings dashboard, plus a Quick Setup checklist that reflects real setup progress instead of showing every step as already complete.
- Added: plain-language help tooltips on jargon-heavy settings fields (Relying Party ID, passkey challenge timeouts, cross-origin embed allowlist).
- Added: loading spinners on the Register/Revoke passkey buttons while a request is in flight.
- Changed: WebAuthn Signal API sync now also fires during sign-in (previously only from the profile page), matching Chrome's documented Signal API trigger points.
- Changed: the Register button now pre-checks the browser's platform authenticator capability before enabling, instead of only failing after a click.
- Changed: the Settings and Advanced tabs now group related fields under clear section labels instead of one long list of identical-looking cards, for easier scanning.
- Improved: friendlier empty-state messaging when a user has no passkeys registered yet, and a stronger visual warning when only one backup passkey exists.
- Improved: the login screen no longer shows a stale "sign in with your password" tip when conditional UI (passkey autofill) is enabled or a returning-device indicator is already shown.
- Fixed: the cross-origin embed allowlist and Signal API toggles now align to the right like every other toggle, instead of rendering on their own stacked line.
- Fixed: help tooltip bubbles no longer get cut off near the right edge of the screen.
- Updated: Tested up to WordPress 7.2.

= 1.3.0 =
- Added: opt-in WebAuthn Signal API sync to keep the browser/password manager's view of credentials and account details current, off by default.
- Added: cross-origin embed allowlist — passkey ceremonies started from inside a cross-origin iframe are rejected by default; explicitly allow trusted HTTPS origins if you intentionally embed the login/registration UI elsewhere, with a dedicated Advanced tab control.
- Fixed: re-enabled the Conditional Create/Get (passkey autofill) login flow, which had been left disabled, with its own admin setting (off by default).
- Fixed: a race condition could let two overlapping Conditional UI requests start at once (on page load and on the username field's focus/click), cancelling each other and unpredictably hiding the native passkey suggestion from the browser's autofill.
- Fixed: Conditional UI passkey autofill was not offered on wp-login.php pages restored from the browser's back/forward cache (for example the post-logout redirect).
- Fixed: Conditional UI (passkey autofill) could silently fail to offer a passkey in Safari while working in Chrome, because the request explicitly set an empty allowCredentials list for discoverable-credential-only requests. Some WebKit/Safari versions reject an explicit empty list even though Chromium-based browsers tolerate it; the field is now omitted entirely instead.
- Fixed: passkey sign-in and registration could fail with a 400 Bad Request on the finish step when the browser's PublicKeyCredential.toJSON() output was incomplete; now validated before use, with a fallback to the standard conversion.
- Fixed: a failed passkey sign-in (no matching credential, timeout, or a rejected assertion) could show no error message at all on the login screen, since most failures surface as the same browser error used for an explicit user cancellation. The login screen now always shows a message when sign-in does not complete.
- Fixed: unrecognized sign-in errors could leak raw internal error text to the login screen; only our own server-provided messages are now shown verbatim, with everything else falling back to a generic friendly message.
- Fixed: the cross-origin allowlisted-origins field did not save; the Advanced tab's autosave now supports plain textarea fields.
- Fixed: the Allowlisted top-level origins textarea had no custom styling and rendered as an unstyled browser-default control; it now matches the card's input/select styling.
- Changed: WebAuthn Signal API sync now only runs when viewing your own profile page, instead of also running (harmlessly, but unnecessarily) in an administrator's browser session while managing another user's passkeys.
- Changed: attestation conveyance now defaults to "none" instead of requesting formats that were never certificate-validated.
- Changed: Backup Eligible and User Verified flags are now captured and refreshed per credential alongside Backup State.
- Changed: cross-origin iframe (crossOrigin/topOrigin) passkey ceremonies are now rejected by default unless explicitly allowlisted — if you intentionally embed the login/registration UI in a cross-origin iframe, add that origin to the new allowlist after updating.

= 1.2.0 =
- Added: Settings and Advanced tabs now save automatically — every toggle, dropdown, and field saves instantly in the background with a confirmation toast, so the old "Save Settings" button is no longer needed.
- Changed: settings changes take effect immediately as you make them instead of waiting for a full-page save.

= 1.1.15 =
- Fixed: Gutenberg blocks (login button, register button, account passkeys, setup prompt, and all platform integration blocks) can now be selected, moved, and removed in the block editor, and match the look of native blocks.
- Fixed: the passkey icon was being stripped from auto-injected login/registration prompts (WooCommerce, EDD, MemberPress, Ultimate Member, BuddyBoss, PMPro, Gravity Forms) due to overly strict output sanitization.
- Changed: the passkey login button's size now matches the surrounding theme's buttons across shortcodes, blocks, and integrations instead of a smaller fixed size.
- Changed: auto-injected integration prompts now blend into the host plugin's own form instead of showing a boxed, accent-colored card.
- Added: WooCommerce, EDD, BuddyPress/BuddyBoss, and Ultimate Member "Account details" pages now show a passkey registration prompt after the password fields, which upgrades to the full credentials table once a passkey is registered.
- Fixed: the credentials table could be clipped with no way to reach hidden columns/actions on narrower layouts; it now scrolls horizontally when needed.

= 1.1.14 =
- Added: dedicated Audit Log tab with KPI stats, a per-provider authenticator usage table, and a searchable, sortable, filterable, paginated login-activity table.
- Added: privacy-safe masked IP address logging (last IPv4 octet / IPv6 host bits zeroed) so audit log entries include IP context without ever storing a raw IP.
- Added: "Activity & audit logging" on/off toggle under Settings > Advanced Passkeys > Advanced.
- Fixed: settings screen card spacing so tab content no longer appears nested flush against the panel edges.

= 1.1.13 =
- Confirmed compatibility with WordPress 7.1.
- Fixed: Gutenberg blocks now declare `api_version` 3 so they render without deprecation warnings in the persistent iframe post editor introduced in WordPress 7.1.

= 1.1.11 =
- Improved: username-free passkey sign-in now shows clearer fallback guidance when a browser or authenticator does not support discoverable credentials.
- Improved: passkey sign-in button now uses a refreshed user/key icon.
- Fixed: admin switch checkbox rendering avoids native checkbox bleed-through in custom toggle controls.

= 1.1.10 =
- Added: code-managed local configuration via `advapafo_local_configuration` and `ADVAPAFO_SETTINGS`.
- Added: admin UI indicators and locked controls for settings managed by code.
- Improved: developer configuration filters now resolve through the centralized settings getter for cleaner policy management.
- Fixed: conditional UI login elements now remain hidden consistently when conditional UI is enabled.
- Improved: authenticator provider reporting resolves legacy credential/log payload variants more reliably.
- Improved: registration errors now show friendlier passkey guidance for browser invalid-state failures.

= 1.1.9 =
- Improved: admin footer link styling and rating stars visibility for the settings screen.

= 1.1.8 =
- Fixed: passkey revoke reliability across compatibility credential tables.
- Improved: authenticator provider normalization and typo tolerance for brand labeling.
- Improved: reporting metadata normalization for authenticator detection.

= 1.1.7 =
- Improved: aligned plugin header author metadata with readme contributors.

= 1.1.6 =
- Improved: include WordPress.org assets directory in release source so banners, icon, and screenshots deploy via SVN automation.

= 1.1.5 =
- Improved: sanitize-early handling for transports and credential request inputs.
- Improved: stricter nonce-gated debug query handling in settings.
- Improved: output escaping hardening for integration-rendered markup and dynamic admin classes.
- Improved: release and quality workflow validation guardrails (actionlint gate).

= 1.1.4 =
- Added: Dashboard tab with an Authenticator Overview card.
- Added: Last Login activity card in the Dashboard tab.
- Improved: nonce and capability enforcement across sensitive request handlers.
- Improved: release packaging workflow with strict file allowlist validation.
- Fixed: release automation now publishes real GitHub releases with attached installable ZIP.

= 1.1.2 =
- Added: integration manager for popular ecosystem plugins with dependency-aware module loading.
- Added: integration-specific shortcodes and Gutenberg blocks.
- Added: integration controls in settings with installed/not installed indicators.
- Added: shortcode quick-start helper and improved shortcode documentation in admin UI.
- Changed: removed legacy shortcode alias registrations and related legacy copy.
- Changed: refreshed docs and translation template strings for current shortcode names.

= 1.1.1 =
- Updated: plugin name and user-facing references to "Advanced Passkeys for Secure Login".
- Updated: settings/UI copy to use the full plugin name.

= 1.1.0 =
- Added: dismissible "set up your passkey" nudge notice for eligible users.
- Added: Passkeys column in the admin Users list showing count per user.
- Added: Scheduled daily cleanup of expired rate-limit rows and old log entries.
- Added: Challenge timeout setting in Settings > Advanced Passkeys for Secure Login > Advanced.
- Added: Login redirect URL field in settings (fallback after passkey login).
- Added: `[advapafo_login_button]` and `[advapafo_register_button]` shortcodes.
- Added: Log retention period setting (days).
- Improved: `get_challenge_ttl()` now reads from the settings UI.

= 1.0.0 =
- Initial release.

== Upgrade Notice ==

= 1.1.11 =
Recommended update: improves passkey login guidance, refreshes the sign-in button icon, and fixes admin toggle rendering.