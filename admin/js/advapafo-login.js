/* global ADVAPAFOLogin */
(function () {
    'use strict';

    var LAST_USED_STORAGE_KEY = 'advapafo_passkey_last_used_at';
    var LAST_USED_FRESHNESS_SECONDS = 90 * 24 * 60 * 60;

    // ── Base64url helpers ───────────────────────────────────────────────────

    function b64urlToBuffer(input) {
        if (input instanceof ArrayBuffer) {
            return input;
        }

        if (ArrayBuffer.isView(input)) {
            return input.buffer.slice(input.byteOffset, input.byteOffset + input.byteLength);
        }

        if (Array.isArray(input)) {
            return new Uint8Array(input).buffer;
        }

        if (input && typeof input === 'object' && Array.isArray(input.data)) {
            return new Uint8Array(input.data).buffer;
        }

        if (typeof input !== 'string') {
            throw new Error('Invalid credential format. Please refresh and try again.');
        }

        var raw = input.trim().replace(/\s+/g, '');
        if (!raw) {
            throw new Error('Invalid credential format. Please refresh and try again.');
        }

        // Accept both base64url and base64 encodings from varying server/client implementations.
        var base64 = raw.replace(/-/g, '+').replace(/_/g, '/');
        var pad = base64.length % 4;
        if (pad) base64 += '='.repeat(4 - pad);

        var binary;
        try {
            binary = atob(base64);
        } catch (err) {
            throw new Error('Invalid passkey data received. Please refresh and try again.');
        }

        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes.buffer;
    }

    function bufferToB64url(buffer) {
        var bytes = new Uint8Array(buffer);
        var binary = '';
        for (var i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    // Some authenticator/browser-extension WebAuthn implementations don't fully
    // conform to the PublicKeyCredential.toJSON() spec yet. Only trust it when
    // every field this plugin actually needs is present as a non-empty string;
    // otherwise fall back to the manual ArrayBuffer conversion below.
    function isNonEmptyString(value) {
        return typeof value === 'string' && value.length > 0;
    }

    function toValidatedAssertionJson(credential) {
        if (typeof credential.toJSON !== 'function') {
            return null;
        }

        var json;
        try {
            json = credential.toJSON();
        } catch (e) {
            return null;
        }

        if (
            !json
            || !isNonEmptyString(json.rawId)
            || !json.response
            || !isNonEmptyString(json.response.clientDataJSON)
            || !isNonEmptyString(json.response.authenticatorData)
            || !isNonEmptyString(json.response.signature)
        ) {
            return null;
        }

        return json;
    }

    // ── DOM helpers ─────────────────────────────────────────────────────────

    function getMessageNode(btn) {
        var root = btn && btn.closest ? btn.closest('.advapafo-login-passkey-wrap, .advapafo-shortcode-login-wrap') : null;
        if (!root) {
            return document.getElementById('advapafo-passkey-login-message');
        }
        return root.querySelector('.advapafo-login-message') || document.getElementById('advapafo-passkey-login-message');
    }

    function isWpLoginContext(btn) {
        var form = document.getElementById('loginform');
        if (!form) {
            return false;
        }

        if (!btn || !btn.closest) {
            return true;
        }

        return !!btn.closest('#advapafo-login-passkey-block') || !!btn.closest('#loginform');
    }

    function getOrCreateWpLoginNoticeNode() {
        var loginWrap = document.getElementById('login');
        var form = document.getElementById('loginform');
        if (!loginWrap || !form || !form.parentNode) {
            return null;
        }

        var node = document.getElementById('advapafo-login-notice');
        if (!node) {
            node = document.createElement('div');
            node.id = 'advapafo-login-notice';
            node.className = 'notice notice-error';
            node.setAttribute('role', 'alert');
            node.setAttribute('aria-live', 'assertive');
            form.parentNode.insertBefore(node, form);
        }

        return node;
    }

    function setMessage(btn, text) {
        if (isWpLoginContext(btn)) {
            var wpNotice = getOrCreateWpLoginNoticeNode();
            if (!wpNotice) return;

            wpNotice.textContent = text || '';
            wpNotice.style.display = text ? '' : 'none';

            // Keep inline node empty/hidden on wp-login so messages only appear
            // in the native notice region above the form.
            var inlineNode = getMessageNode(btn);
            if (inlineNode) {
                inlineNode.textContent = '';
                inlineNode.classList.add('advapafo-is-hidden');
            }

            return;
        }

        var node = getMessageNode(btn);
        if (!node) return;
        node.textContent = text;
        node.classList.toggle('advapafo-is-hidden', !text);
    }

    function relocateLoginPasskeyBlock() {
        var form = document.getElementById('loginform');
        var block = document.getElementById('advapafo-login-passkey-block');
        if (!form || !block) return;

        var submitRow = form.querySelector('p.submit');
        if (submitRow && submitRow.parentNode === form) {
            submitRow.insertAdjacentElement('afterend', block);
            return;
        }

        form.appendChild(block);
    }

    function setButtonState(btn, busy) {
        if (!btn) return;
        btn.disabled = busy;
        btn.classList.toggle('advapafo-btn-busy', busy);
        if (busy) {
            btn.setAttribute('data-original-html', btn.innerHTML);
            btn.textContent = ADVAPAFOLogin.messages.signingIn || 'Signing in…';
        } else {
            var orig = btn.getAttribute('data-original-html');
            if (orig) btn.innerHTML = orig;
        }
    }

    function hydrateGetOptions(options) {
        var pk = options && options.publicKey ? options.publicKey : options;
        if (!pk || !pk.challenge) {
            throw new Error('Passkey options are incomplete. Please refresh and try again.');
        }

        if (window.PublicKeyCredential && typeof window.PublicKeyCredential.parseRequestOptionsFromJSON === 'function') {
            try {
                return { publicKey: window.PublicKeyCredential.parseRequestOptionsFromJSON(pk) };
            } catch (e) {
                // Fall back to manual hydration below (e.g. malformed legacy credential IDs).
            }
        }

        pk.challenge = b64urlToBuffer(pk.challenge);

        if (Array.isArray(pk.allowCredentials)) {
            var hydratedAllow = [];
            pk.allowCredentials.forEach(function (item) {
                if (!item || !item.id) return;
                try {
                    item.id = b64urlToBuffer(item.id);
                    hydratedAllow.push(item);
                } catch (e) {
                    // Skip malformed credential IDs so a single legacy/bad record does not break all passkey sign-ins.
                }
            });

            if (hydratedAllow.length) {
                pk.allowCredentials = hydratedAllow;
            } else {
                delete pk.allowCredentials;
            }
        }

        options.publicKey = pk;
        return options;
    }

    function getLoginIdentifier() {
        var node = document.getElementById('user_login');
        return node ? (node.value || '').trim() : '';
    }

    function applyUsernameWebauthnAutocomplete() {
        var node = document.getElementById('user_login');
        if (!node) {
            return;
        }

        var current = (node.getAttribute('autocomplete') || '').trim();
        if (current.toLowerCase() === 'username webauthn') {
            return;
        }

        node.setAttribute('autocomplete', 'username webauthn');
    }

    function getRedirectTarget() {
        var redirectNode = document.getElementById('redirect_to');
        if (!redirectNode) {
            return '';
        }

        var value = typeof redirectNode.value === 'string' ? redirectNode.value.trim() : '';
        return value;
    }

    function getLastUsedPill(btn) {
        return btn ? btn.querySelector('.advapafo-passkey-last-used-pill') : null;
    }

    function getLoginTip(btn) {
        var wrap = btn ? btn.closest('.advapafo-login-passkey-wrap') : null;
        return wrap ? wrap.querySelector('.advapafo-login-tip') : null;
    }

    function setLastUsedPill(btn, shouldShow, label) {
        var pill = getLastUsedPill(btn);
        if (pill) {
            if (label) {
                pill.textContent = label;
            }

            pill.hidden = !shouldShow;
        }

        // A returning user (pill shown) already knows how passkey sign-in works,
        // so the "first time?" guidance would be redundant.
        var tip = getLoginTip(btn);
        if (tip) {
            tip.hidden = !!shouldShow;
        }
    }

    function toFriendlyErrorMessage(err) {
        var msg = (err && err.message) ? String(err.message) : '';
        if (msg && /resident credentials|discoverable credentials|empty ['"]?allowCredentials['"]?|allowCredentials lists are not supported/i.test(msg)) {
            return ADVAPAFOLogin.messages.usernamelessUnsupported || ADVAPAFOLogin.messages.genericError;
        }
        if (msg && /did not match the expected pattern/i.test(msg)) {
            return 'Your passkey request data was invalid. Please refresh this page and try again.';
        }
        // Only trust raw message text that came back from our own server response;
        // arbitrary client-side/browser exceptions may contain technical details that
        // should not be shown to the user.
        if (err && err.fromServer && msg) {
            return msg;
        }
        return ADVAPAFOLogin.messages.genericError;
    }

    function markLocalLastUsedNow() {
        try {
            window.localStorage.setItem(LAST_USED_STORAGE_KEY, String(Math.floor(Date.now() / 1000)));
        } catch (e) {
            // Ignore storage failures (private mode/restrictions).
        }
    }

    function hasRecentLocalLastUsed() {
        try {
            var raw = window.localStorage.getItem(LAST_USED_STORAGE_KEY);
            if (!raw) return false;

            var ts = parseInt(raw, 10);
            if (!Number.isFinite(ts) || ts <= 0) return false;

            var now = Math.floor(Date.now() / 1000);
            return (now - ts) <= LAST_USED_FRESHNESS_SECONDS;
        } catch (e) {
            return false;
        }
    }

    // ── AJAX ────────────────────────────────────────────────────────────────

    function parseJsonPayload(rawText) {
        try {
            return JSON.parse(rawText);
        } catch (e) {
            // Some hosts can prepend warnings/notices before JSON; recover by slicing object payload.
            var start = rawText.indexOf('{');
            var end = rawText.lastIndexOf('}');
            if (start !== -1 && end !== -1 && end > start) {
                return JSON.parse(rawText.slice(start, end + 1));
            }
            throw e;
        }
    }

    async function refreshLoginNonce() {
        try {
            var resp = await fetch(window.location.href, {
                method: 'GET',
                credentials: 'same-origin',
                cache: 'no-store',
            });

            var html = await resp.text();
            var match = html.match(/"nonce":"([a-f0-9]+)"/i);
            if (!match || !match[1]) {
                return false;
            }

            ADVAPAFOLogin.nonce = match[1];
            return true;
        } catch (e) {
            return false;
        }
    }

    function serverError(message, code) {
        var err = new Error(message);
        err.fromServer = true;
        if (code) {
            err.code = code;
        }
        return err;
    }

    // ── WebAuthn Signal API ─────────────────────────────────────────────────
    // Keeps the platform authenticator/password manager's view of this
    // account's credentials and profile details in sync with the server.
    // Per https://developer.chrome.com/docs/identity/webauthn-signal-api,
    // signalAllAcceptedCredentials/signalCurrentUserDetails should fire on every
    // sign-in, and signalUnknownCredential when sign-in fails because the
    // submitted credential does not exist on the server.

    function signalUnknownCredential(rpId, credentialId) {
        if (!ADVAPAFOLogin.signalApiEnabled || !rpId || !credentialId || !window.PublicKeyCredential || typeof window.PublicKeyCredential.signalUnknownCredential !== 'function') {
            return;
        }

        try {
            window.PublicKeyCredential.signalUnknownCredential({
                rpId: rpId,
                credentialId: credentialId,
            }).catch(function () {
                // Best-effort only; the authenticator may not support this signal.
            });
        } catch (e) {
            // No-op: unsupported browsers should not block the login flow.
        }
    }

    function signalOnSuccessfulSignIn(signal) {
        if (!ADVAPAFOLogin.signalApiEnabled || !signal || !window.PublicKeyCredential || !signal.rpId || !signal.userHandle) {
            return;
        }

        if (typeof window.PublicKeyCredential.signalAllAcceptedCredentials === 'function' && Array.isArray(signal.activeCredentialIds)) {
            try {
                window.PublicKeyCredential.signalAllAcceptedCredentials({
                    rpId: signal.rpId,
                    userId: signal.userHandle,
                    allAcceptedCredentialIds: signal.activeCredentialIds,
                }).catch(function () { /* best-effort */ });
            } catch (e) {
                // No-op.
            }
        }

        if (typeof window.PublicKeyCredential.signalCurrentUserDetails === 'function') {
            try {
                window.PublicKeyCredential.signalCurrentUserDetails({
                    rpId: signal.rpId,
                    userId: signal.userHandle,
                    name: signal.userName,
                    displayName: signal.displayName,
                }).catch(function () { /* best-effort */ });
            } catch (e) {
                // No-op.
            }
        }
    }

    async function postForm(data) {
        var resp = await fetch(ADVAPAFOLogin.ajaxUrl, {
            method: 'POST',
            credentials: 'same-origin',
            body: data,
        });

        var rawText = await resp.text();
        var payload;

        try {
            payload = parseJsonPayload(rawText);
        } catch (e) {
            // After a verified passkey, an HTML reply usually means another plugin (for example a
            // 2FA gate) took over the sign-in, so the page cannot continue on its own.
            var isFinishStep = typeof data.get === 'function' && data.get('action') === 'advapafo_finish_login';
            throw serverError(
                (isFinishStep ? ADVAPAFOLogin.messages.additionalStep : ADVAPAFOLogin.messages.unexpectedResponse) || ADVAPAFOLogin.messages.genericError
            );
        }

        if (!resp.ok) {
            throw serverError((payload && payload.data && payload.data.message) || ADVAPAFOLogin.messages.genericError, payload && payload.data && payload.data.code);
        }

        return payload;
    }

    async function lookupLastUsedHint(identifier) {
        var data = new FormData();
        data.append('action', 'advapafo_get_last_used_hint');
        data.append('nonce', ADVAPAFOLogin.nonce);
        data.append('login', identifier);
        return postForm(data);
    }

    async function beginLoginRequest(identifier) {
        var beginData = new FormData();
        beginData.append('action', 'advapafo_begin_login');
        beginData.append('nonce',  ADVAPAFOLogin.nonce);

        if (identifier) {
            beginData.append('login', identifier);
        }

        var beginResp;
        try {
            beginResp = await postForm(beginData);
        } catch (e) {
            // Recover once if a stale login nonce triggered Invalid request.
            if (e && e.message === 'Invalid request.' && await refreshLoginNonce()) {
                beginData.set('nonce', ADVAPAFOLogin.nonce);
                beginResp = await postForm(beginData);
            } else {
                throw e;
            }
        }

        if (!beginResp || !beginResp.success || !beginResp.data || !beginResp.data.options || !beginResp.data.token) {
            throw serverError((beginResp && beginResp.data && beginResp.data.message) || ADVAPAFOLogin.messages.genericError);
        }

        return beginResp;
    }

    async function finishLoginRequest(credential, token) {
        var credentialJson = toValidatedAssertionJson(credential);
        var submittedId = credentialJson ? credentialJson.rawId : bufferToB64url(credential.rawId);

        var finishData = new FormData();
        finishData.append('action',            'advapafo_finish_login');
        finishData.append('nonce',             ADVAPAFOLogin.nonce);
        finishData.append('token',             token);
        finishData.append('id',                submittedId);
        finishData.append('clientDataJSON',    credentialJson ? credentialJson.response.clientDataJSON : bufferToB64url(credential.response.clientDataJSON));
        finishData.append('authenticatorData', credentialJson ? credentialJson.response.authenticatorData : bufferToB64url(credential.response.authenticatorData));
        finishData.append('signature',         credentialJson ? credentialJson.response.signature : bufferToB64url(credential.response.signature));

        var userHandle = credentialJson ? credentialJson.response.userHandle : (credential.response.userHandle ? bufferToB64url(credential.response.userHandle) : null);
        if (userHandle) {
            finishData.append('userHandle', userHandle);
        }

        var redirectTo = getRedirectTarget();
        if (redirectTo) {
            finishData.append('redirect_to', redirectTo);
        }

        var finishResp;
        try {
            finishResp = await postForm(finishData);
        } catch (err) {
            if (err && err.code === 'credential_not_found') {
                signalUnknownCredential(ADVAPAFOLogin.rpId, submittedId);
            }
            throw err;
        }

        if (!finishResp || !finishResp.success || !finishResp.data || !finishResp.data.redirect) {
            throw serverError((finishResp && finishResp.data && finishResp.data.message) || ADVAPAFOLogin.messages.genericError);
        }

        signalOnSuccessfulSignIn(finishResp.data.signal);

        markLocalLastUsedNow();
        return finishResp.data.redirect;
    }

    // ── Sign-in flow ─────────────────────────────────────────────────────────

    async function signInWithPasskey(btn) {
        setMessage(btn, '');

        var identifier = getLoginIdentifier();
        var beginResp = await beginLoginRequest(identifier);

        var options    = hydrateGetOptions(beginResp.data.options);
        var credential = await navigator.credentials.get(options);

        var redirectUrl = await finishLoginRequest(credential, beginResp.data.token);
        try {
            var parsed = new URL(redirectUrl, window.location.origin);
            if (parsed.origin !== window.location.origin) {
                throw new Error('Unexpected redirect origin');
            }
            window.location.href = parsed.href;
        } catch (e) {
            window.location.href = window.location.origin;
        }
    }

    // ── Init ────────────────────────────────────────────────────────────────

    function init() {
        applyUsernameWebauthnAutocomplete();
        relocateLoginPasskeyBlock();

        var buttons = Array.prototype.slice.call(document.querySelectorAll('#advapafo-signin-passkey, [data-advapafo-passkey-login-btn="1"]'));
        if (!buttons.length) return;
        var loginNode = document.getElementById('user_login');
        var passwordNode = document.getElementById('user_pass');
        var submitNode = document.getElementById('wp-submit');
        var loginForm = document.getElementById('loginform');
        var lastLookupRequestId = 0;
        var lookupTimer = 0;
        var conditionalController = null;
        var conditionalFlowActive = false;

        function enforceConditionalUiUiState() {
            if (!ADVAPAFOLogin.conditionalUi || !document.body || !document.body.classList.contains('login')) {
                return;
            }

            var separator = document.querySelector('#advapafo-login-passkey-block .advapafo-login-separator');
            if (separator && separator.parentNode) {
                separator.parentNode.removeChild(separator);
            }

            buttons.forEach(function (btn) {
                btn.classList.add('advapafo-passkey-btn--hidden');
                btn.setAttribute('hidden', 'hidden');
                btn.setAttribute('aria-hidden', 'true');
                btn.style.setProperty('display', 'none', 'important');
                btn.style.setProperty('visibility', 'hidden', 'important');
                btn.style.setProperty('opacity', '0', 'important');
            });
        }

        enforceConditionalUiUiState();

        // Graceful degradation for unsupported browsers
        if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.get) {
            buttons.forEach(function (btn) {
                btn.disabled = true;
                btn.classList.add('advapafo-btn-disabled');
                btn.setAttribute('aria-disabled', 'true');
                btn.title = ADVAPAFOLogin.messages.notSupported;
                setMessage(btn, ADVAPAFOLogin.messages.notSupported);
                setLastUsedPill(btn, false, '');
            });
            return;
        }

        buttons.forEach(function (btn) {
            btn.classList.remove('advapafo-btn-disabled');
            btn.removeAttribute('aria-disabled');
        });

        function updateLastUsedPill() {
            var identifier = getLoginIdentifier();
            var fallbackLabel = 'Last used';

            if (buttons.length) {
                var initialPill = getLastUsedPill(buttons[0]);
                if (initialPill && initialPill.textContent && initialPill.textContent.trim()) {
                    fallbackLabel = initialPill.textContent.trim();
                }
            }

            if (!identifier) {
                buttons.forEach(function (btn) {
                    setLastUsedPill(btn, hasRecentLocalLastUsed(), fallbackLabel);
                });
                return;
            }

            var requestId = ++lastLookupRequestId;
            lookupLastUsedHint(identifier)
                .then(function (resp) {
                    if (requestId !== lastLookupRequestId) return;

                    var data = (resp && resp.success && resp.data) ? resp.data : null;
                    var shouldShow = !!(data && data.showPill);
                    var label = (data && typeof data.label === 'string' && data.label.trim()) ? data.label.trim() : '';

                    buttons.forEach(function (btn) {
                        setLastUsedPill(btn, shouldShow, label);
                    });
                })
                .catch(function () {
                    if (requestId !== lastLookupRequestId) return;
                    buttons.forEach(function (btn) {
                        setLastUsedPill(btn, false, '');
                    });
                });
        }

        function queueLastUsedLookup() {
            if (lookupTimer) {
                window.clearTimeout(lookupTimer);
            }
            lookupTimer = window.setTimeout(updateLastUsedPill, 220);
        }

        if (loginNode) {
            loginNode.addEventListener('input', queueLastUsedLookup);
            loginNode.addEventListener('change', queueLastUsedLookup);
            loginNode.addEventListener('blur', queueLastUsedLookup);
        }

        updateLastUsedPill();
        window.setTimeout(updateLastUsedPill, 400);
        window.setTimeout(updateLastUsedPill, 1400);

        function abortConditionalMediation() {
            if (conditionalController) {
                try {
                    conditionalController.abort();
                } catch (e) {
                    // No-op.
                }
                conditionalController = null;
            }
        }

        async function isConditionalGetAvailable() {
            if (!window.PublicKeyCredential) {
                return false;
            }

            // Prefer the dynamic capabilities API (WebAuthn L3) over the single-purpose check.
            if (typeof window.PublicKeyCredential.getClientCapabilities === 'function') {
                try {
                    var capabilities = await window.PublicKeyCredential.getClientCapabilities();
                    if (capabilities && capabilities.conditionalGet) {
                        return true;
                    }
                } catch (e) {
                    // Fall through to the legacy check below.
                }
            }

            if (typeof window.PublicKeyCredential.isConditionalMediationAvailable !== 'function') {
                return false;
            }

            try {
                return !!(await window.PublicKeyCredential.isConditionalMediationAvailable());
            } catch (e) {
                return false;
            }
        }

        async function maybeStartConditionalUi(primaryBtn) {
            var conditionalUiEnabled = !!ADVAPAFOLogin.conditionalUi;
            if (!conditionalUiEnabled || !loginForm || !document.body || !document.body.classList.contains('login')) {
                return;
            }

            if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.get) {
                return;
            }

            if (conditionalFlowActive) {
                return;
            }

            // Claim the flow synchronously, before any await, so a focus/click
            // event firing during the capability check below can't start a second
            // overlapping navigator.credentials.get({mediation:'conditional'}) call
            // (only one may be pending per page; a second call aborts the first).
            conditionalFlowActive = true;

            try {
                var mediationAvailable = await isConditionalGetAvailable();
                if (!mediationAvailable) {
                    return;
                }

                var beginResp = await beginLoginRequest('');
                var options = hydrateGetOptions(beginResp.data.options);
                if (!options.publicKey || typeof options.publicKey !== 'object') {
                    return;
                }

                // Conditional UI relies on discoverable credentials only. Omit the key
                // entirely rather than passing an empty array: some WebKit/Safari versions
                // reject an explicit empty allowCredentials list even though Chrome allows it.
                delete options.publicKey.allowCredentials;

                conditionalController = typeof window.AbortController === 'function' ? new window.AbortController() : null;

                var credentialRequest = {
                    publicKey: options.publicKey,
                    mediation: 'conditional',
                };

                if (conditionalController) {
                    credentialRequest.signal = conditionalController.signal;
                }

                var credential;
                try {
                    credential = await navigator.credentials.get(credentialRequest);
                } catch (getErr) {
                    if (getErr && (getErr.name === 'AbortError' || getErr.name === 'NotAllowedError')) {
                        return;
                    }
                    throw getErr;
                }
                if (!credential) {
                    return;
                }

                setButtonState(primaryBtn, true);

                try {
                    var redirectUrl = await finishLoginRequest(credential, beginResp.data.token);
                    var parsed = new URL(redirectUrl, window.location.origin);
                    if (parsed.origin !== window.location.origin) {
                        throw new Error('Unexpected redirect origin');
                    }
                    window.location.href = parsed.href;
                } catch (finishErr) {
                    setMessage(primaryBtn, toFriendlyErrorMessage(finishErr));
                }
            } catch (err) {
                // Background failures before a credential was chosen (begin-login/network issues) stay silent
                // so manual passkey and password paths remain available.
            } finally {
                conditionalFlowActive = false;
                conditionalController = null;
                setButtonState(primaryBtn, false);
            }
        }

        if (passwordNode) {
            passwordNode.addEventListener('focus', abortConditionalMediation);
            passwordNode.addEventListener('input', abortConditionalMediation);
            passwordNode.addEventListener('keydown', abortConditionalMediation);
        }

        if (submitNode) {
            submitNode.addEventListener('click', abortConditionalMediation);
        }

        if (loginForm) {
            loginForm.addEventListener('submit', abortConditionalMediation, true);
        }

        maybeStartConditionalUi(buttons[0]);

        // Pages restored from the back/forward cache (e.g. navigating back to
        // wp-login.php, or the redirect chain after logging out) do not re-fire
        // DOMContentLoaded, so the pending conditional mediation request from the
        // original load is gone. Re-arm it on restore.
        window.addEventListener('pageshow', function (event) {
            if (!event.persisted) {
                return;
            }
            conditionalFlowActive = false;
            abortConditionalMediation();
            maybeStartConditionalUi(buttons[0]);
        });

        if (loginNode) {
            loginNode.addEventListener('focus', function () {
                maybeStartConditionalUi(buttons[0]);
            });

            loginNode.addEventListener('click', function () {
                maybeStartConditionalUi(buttons[0]);
            });
        }

        buttons.forEach(function (btn) {
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                abortConditionalMediation();
                setButtonState(btn, true);
                signInWithPasskey(btn)
                    .catch(function (err) {
                        if (err && err.name === 'NotAllowedError') {
                            setMessage(btn, ADVAPAFOLogin.messages.cancelled || ADVAPAFOLogin.messages.genericError);
                        } else {
                            setMessage(btn, toFriendlyErrorMessage(err));
                        }
                    })
                    .finally(function () {
                        setButtonState(btn, false);
                    });
                });
        });
    }

    document.addEventListener('DOMContentLoaded', init);
})();
