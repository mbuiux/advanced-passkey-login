# Advanced Passkeys for Secure Login

**Add passwordless WebAuthn passkey login with Face ID, Touch ID, Windows Hello, and hardware keys—plus WooCommerce, EDD, and opt-in WP 2FA support.**

[![WordPress tested up to 7.2](https://img.shields.io/badge/WordPress-7.2-3858e9?logo=wordpress&logoColor=white)](https://wordpress.org)
[![PHP 8.0+](https://img.shields.io/badge/PHP-8.0%2B-777bb4?logo=php&logoColor=white)](https://php.net)
[![License: GPL v2](https://img.shields.io/badge/License-GPL_v2-blue.svg)](https://www.gnu.org/licenses/gpl-2.0.html)
[![Version](https://img.shields.io/badge/version-1.5.2-success)](readme.txt)

---

## Overview

Passwords are the single biggest security risk for your WordPress site. They get leaked, reused, or broken by automated brute-force attacks. Standard Two-Factor Authentication (2FA) adds safety, but typing in temporary codes from SMS or authenticator apps introduces friction to your daily workflow.

**Advanced Passkeys for Secure Login** brings fast, phishing-resistant login to WordPress using the official **FIDO2 / WebAuthn** standard. Tested up to **WordPress 7.2**, it combines native Gutenberg blocks, ready-to-use WooCommerce and membership integrations, an opt-in **WP 2FA skip setting**, and **code-managed configuration** for agencies and developers.

Users register a passkey once using their device's built-in biometric sensor (Face ID, Touch ID, Windows Hello), device PIN, or a hardware security key (like a YubiKey). Future sign-ins bypass traditional password fields and cut credential-theft risk.

### ⚡ What Sets Advanced Passkeys Apart
- **Skip Redundant WP 2FA Codes (Opt-In):** When enabled, a user-verified passkey (Face ID, Touch ID, Windows Hello, or PIN) skips the extra WP 2FA prompt. Password sign-ins still require 2FA, and unverified passkeys never skip it.
- **Native Gutenberg Blocks + Shortcodes:** Ships with core editor blocks and shortcodes—plus dedicated login cards for WooCommerce, EDD, MemberPress, PMPro, LearnDash, Ultimate Member, BuddyBoss, and Gravity Forms.
- **Code-Managed Policies (`wp-config.php`):** Lock settings in version control via `ADVAPAFO_SETTINGS` or the `advapafo_local_configuration` filter, with a clear **Managed via code** badge in wp-admin.
- **Privacy-Safe Audit Log:** Track logins and authenticator usage with pseudonymized user hashes and masked IP addresses—raw IPs are never stored.
- **Multisite-Ready Table Provisioning:** Dynamically partitions tables via `$wpdb->prefix` and automatically provisions tables for existing and new sites on network activation.

### 🔒 Why Switch to Passkeys?
- **Strong Phishing Resistance:** Passkeys are cryptographically bound to your specific domain. A lookalike phishing site cannot trick or reuse a passkey issued for your real site.
- **Reduce Brute-Force Risk:** Passkey login does not rely on a static password being typed into the login form, reducing exposure to automated password-guessing attacks.
- **Cross-Device Sync:** Works seamlessly with iCloud Keychain, Google Password Manager, and 1Password for reliable cross-device access.

---

## Features

### 🔐 Core Authentication
- Passkey registration and authentication via the **WebAuthn Level 3** specification.
- Seamless compatibility with **Face ID, Touch ID, Windows Hello, Android biometrics, YubiKey**, and any FIDO2 authenticator.
- Drop-in passkey button on `wp-login.php` — no template edits or code snippets required.
- Optional **Conditional UI passkey autofill** on `wp-login.php` (browser-supported) for native username-field passkey suggestions, with race-condition-safe request handling and reliable back/forward-cache support.
- Passkey configuration right from the native **WordPress User Profile** (rename, revoke, capacity indicator), with a styled confirmation modal for revoke instead of a native browser dialog, and inline loading spinners on register/revoke actions.
- Clear, plain-language sign-in failure messaging — users always see a message when a passkey sign-in doesn't complete (timeout, mismatched device, rejected request), instead of a silent dead end.

### 🛡️ Advanced Security Controls
- **Opt-In WP 2FA Integration:** Turn on *"Skip 2FA after a verified passkey"* in the Advanced tab to skip the extra WP 2FA code after a user-verified passkey sign-in (`advapafo_passkey_satisfies_second_factor` filter included for developers).
- **Cross-Origin Embed Allowlist:** Passkey ceremonies started from inside a cross-origin iframe are rejected by default; explicitly allow trusted HTTPS origins one at a time if you intentionally embed the login/registration UI elsewhere.
- **Optional WebAuthn Signal API Sync:** Keeps the browser/password manager's view of credentials and account details current on both sign-in and from the profile page, per Chrome's documented Signal API trigger points. Off by default.
- **Step-Up Reauthentication Before Registering a Passkey:** If a session hasn't been recently authenticated, registering a new passkey requires a fresh confirmation first — closing the window for a hijacked/stolen session to silently plant a persistent passkey on the account.
- **Modern Credential Tracking:** Every passkey records Backup Eligible and Backup State status, and attestation conveyance defaults to `"none"` to avoid trusting unverified hardware claims.
- **Capability-Aware Registration:** The Register button pre-checks the browser's platform authenticator support before enabling, instead of only failing after a click.

### ⚙️ Admin Experience
- **Autosaving Settings:** Every toggle, dropdown, and field in Settings and Advanced saves instantly in the background with a confirmation toast — no "Save" button required.
- **Organized, Grouped Settings:** The Settings and Advanced tabs group related fields under clear section labels instead of one long list of identical-looking cards.
- **Plain-Language Help Tooltips:** Jargon-heavy fields (Relying Party ID, challenge timeouts, cross-origin allowlist) include accessible hover/focus tooltips that explain the term in one sentence.
- **First-Run Onboarding:** New activations redirect once to the settings dashboard, with a Quick Setup checklist that reflects real progress (enabled, roles chosen, a passkey registered and used).
- **Low-Friction Review Prompt:** After 5 successful passkey logins (or 14 days since the first one), a dismissible two-step banner appears for admins with a 30-day snooze or permanent dismiss.

### 🧩 Theme Overrides
- Native template override engine for plugin views using a Woo/EDD-style path hierarchy.
- Override-ready login button template at `templates/login/button.php`.
- Theme override path: `wp-content/themes/{your-active-theme}/advanced-passkeys/login/button.php`

### 🔌 Intelligent Ecosystem Integrations
Built-in aware modules, native Gutenberg blocks, and shortcodes that auto-inject into popular platforms when active:
- **E-Commerce & Digital Goods:** WooCommerce, Easy Digital Downloads (EDD)
- **Membership & Subscriptions:** MemberPress, Ultimate Member, Paid Memberships Pro (PMPro)
- **LMS & Community:** LearnDash, BuddyBoss
- **Forms:** Gravity Forms

### 📊 Dashboard & Monitoring
- **Authenticator Overview Card:** Real-time insight into provider distribution, device types, and usage trends.
- **Last Login Activity Card:** Quick, at-a-glance sign-in visibility for immediate monitoring.
- **Full Audit Log:** Searchable, sortable, and filterable paginated login-activity history with pseudonymized user references and masked IP addresses (disable logging anytime from Settings > Advanced Passkeys > Advanced).
- **Users List Column:** Adds a native admin column showing each user's total registered passkey count.
- **Smart Admin Nudge:** A dismissible admin notice prompts eligible users to register their first passkey to protect their accounts.

### 🛡️ Hardened Security & Performance
- **Granular Role Control:** Grant passkey usage selectively (defaults to Administrators only, or open it to Subscribers, Customers, and custom roles).
- **Brute-Force Protection:** Rate limiting on login and revoke endpoints with automated daily cron cleanup of expired rows.
- **Configurable Controls:** Adjust challenge TTL (30–600s), login fallback paths, RP custom names, and log retention.
- **Local-First & Lightweight:** Zero external API dependencies, clean database footprint, and dynamic table provisioning for Multisite networks.

---

## Requirements

| Requirement | Minimum |
|-------------|---------|
| PHP | 8.0 |
| WordPress | 6.0 (tested up to 7.2) |
| HTTPS | Required (WebAuthn mandates a secure context) |
| Browser | Any modern browser (Chrome 67+, Safari 14+, Firefox 60+, Edge 18+) |

---

## Installation

### From the WordPress admin

1. Upload the `advanced-passkey-login` folder to `/wp-content/plugins/`.
2. Activate via **Plugins → Installed Plugins**.
3. Go to **Settings → Advanced Passkeys for Secure Login** and enable passkeys.
4. Visit **Your Profile** and register your first passkey.
5. Sign out and click **Sign in with Passkey** on the login page.

## Template Overrides

Theme developers can override plugin templates by copying files into:

`/wp-content/themes/{child-or-parent-theme}/advanced-passkeys/`

Current starter template:

- `login/button.php`

Minimal override file header example:

```php
<?php
/**
 * Advanced Passkeys template override: login button.
 *
 * Place in:
 * /wp-content/themes/your-child-theme/advanced-passkeys/login/button.php
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// Template args provided by plugin:
// $show_sep (bool), $conditional_enabled (bool), $style_classes (string)
```

## Developer Hooks

- `advapafo_local_configuration` (filter) — centrally override any setting in PHP, locking the matching admin control with a "Managed via code" badge.
- `ADVAPAFO_SETTINGS` (constant) — same effect as the filter above, defined as a plain array in `wp-config.php` for infrastructure-managed deployments.
- `advapafo_webauthn_created` (action) — fires immediately after the WebAuthn library instance is created, passing the instance so integrations (for example native mobile app wrappers built with Capacitor/Cordova) can configure it directly, such as calling `$web_authn->addAndroidKeyHashes()`, without modifying plugin files.
- `advapafo_webauthn_attestation_formats` (filter) — customize the accepted attestation conveyance formats (defaults to `['none']`).
- `advapafo_authenticator_aaguid_map` (filter) — extend or rename the built-in AAGUID => provider label list.

## Conditional UI (Passkey Autofill)

When enabled in **Settings → Advanced → Enable passkey autofill (Conditional UI)**:

- Browsers that support Conditional UI can show passkeys in the native username autofill flow.
- The manual `Sign in with Passkey` button on `wp-login.php` is hidden.
- The login OR separator is automatically disabled to avoid duplicate prompts.
- Password fallback remains available.

## AAGUID Mapping Sync

Provider detection uses data files generated from inputs committed to this repository (originally seeded from a community-maintained AAGUID list):

- `scripts/data/aaguid-source.json`: vendored AAGUID snapshot (name and icons per AAGUID).
- `scripts/data/aaguid-overrides.json`: hand-maintained changes merged over the snapshot. Keyed by AAGUID; each entry may set `name`, `provider`, `icon_light`, and `icon_dark`. Set a field to `null` to clear it, or the whole entry to `null` to remove that AAGUID. New AAGUIDs can be added here.
- `scripts/data/provider-rules.json`: `label_aliases` (name normalization) and ordered `providers` rules mapping label keywords to provider keys used for icons.

To add or correct an authenticator, edit the overrides file (or the rules file), then regenerate:

```bash
npm run sync:aaguid-map
```

This command works offline and regenerates:

- `includes/data/aaguid-provider-map.php`
- `includes/data/provider-icon-map.php`

To verify the generated files match the inputs (exits non-zero if stale):

```bash
npm run check:aaguid-map
```

To import a newer snapshot as a one-off, pass a file path or URL: `node scripts/sync-aaguid-map.mjs --source <path-or-url>`. Review the diff and commit the updated `scripts/data/aaguid-source.json` if you want it to become the new baseline.

The plugin reads the generated files at runtime and does not fetch remote data. The `scripts/` directory is excluded from release packages via `.distignore`.

## Build Test ZIP (No Deploy)

Use this to package the latest plugin code into an installable ZIP for testing on other WordPress installs without deploying to WordPress.org.

Local command:

```bash
npm run package:zip
```

Output:

- `dist/advanced-passkey-login-<version>-<timestamp>.zip`

GitHub Actions (manual):

- Run workflow: `Package Plugin ZIP`
- It uploads an artifact named `plugin-zip`
- This workflow does **not** deploy to WordPress.org

### From source (development)

```bash
git clone [https://github.com/mbuiux/advanced-passkey-login.git](https://github.com/mbuiux/advanced-passkey-login.git)
cd advanced-passkey-login
composer install
```

## Playwright E2E Testing

This repository includes a Playwright suite for the WordPress login and WebAuthn passkey flow.

### Install test dependencies

```bash
npm install
npx playwright install chromium
```

### Run tests

```bash
# Uses https://wp-test.local by default
npm run test:e2e

# Override target URL when needed
PLAYWRIGHT_BASE_URL=https://wp-test.local npm run test:e2e

# Show discovered tests without executing browser flows
npm run test:e2e:list
```

### Included suite

- `tests/e2e/advanced-passkey-login.spec.ts`

The suite covers:
- strict CSP compatibility on `wp-login.php`
- virtual authenticator registration + login via CDP WebAuthn
- anti-caching challenge isolation across independent browser contexts
- expired nonce/session-timeout handling with user-friendly error assertions
