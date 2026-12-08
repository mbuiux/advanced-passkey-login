/* global ADVAPAFOProfile */
(function () {
    'use strict';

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

    function toValidatedAttestationJson(credential) {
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
            || !json.response
            || !isNonEmptyString(json.response.clientDataJSON)
            || !isNonEmptyString(json.response.attestationObject)
        ) {
            return null;
        }

        return json;
    }

    // ── DOM helpers ─────────────────────────────────────────────────────────

    function getDefaultMessageNode() {
        return document.getElementById('advapafo-passkey-profile-message') || document.querySelector('.advapafo-profile-tip');
    }

    function setMessage(node, text, isError) {
        node = node || getDefaultMessageNode();
        if (!node) return;
        node.textContent = text;
        node.classList.toggle('advapafo-msg-error',   !!isError);
        node.classList.toggle('advapafo-msg-success',  !isError && !!text);
        node.style.display = text ? '' : 'none';
    }

    function setButtonBusy(btn, busy) {
        if (!btn) return;
        btn.disabled = !!busy;
        btn.classList.toggle('advapafo-is-busy', !!busy);
    }

    function getRegisterContext(btn) {
        var inputId = btn ? btn.getAttribute('data-advapafo-passkey-input-id') : '';
        var messageId = btn ? btn.getAttribute('data-advapafo-passkey-message-id') : '';

        var labelInput = inputId ? document.getElementById(inputId) : null;
        var messageNode = messageId ? document.getElementById(messageId) : null;

        if ((!labelInput || !messageNode) && btn && btn.closest) {
            var root = btn.closest('.advapafo-profile-register-controls');
            if (root) {
                labelInput = labelInput || root.querySelector('.advapafo-profile-label-input');
                messageNode = messageNode || root.querySelector('.advapafo-profile-tip');
            }
        }

        if (!labelInput) {
            labelInput = document.getElementById('advapafo-passkey-label');
        }
        if (!messageNode) {
            messageNode = getDefaultMessageNode();
        }

        return {
            labelInput: labelInput,
            messageNode: messageNode,
        };
    }

    function toFriendlyErrorMessage(err) {
        var errName = (err && err.name) ? String(err.name) : '';
        var msg = (err && err.message) ? String(err.message) : '';

        if (errName === 'InvalidStateError' || /invalid state/i.test(msg)) {
            return 'A passkey for this account already exists in this authenticator. Try another device/browser profile, or remove the existing passkey for this site and try again.';
        }

        if (errName === 'NotAllowedError') {
            return 'Passkey registration was cancelled or timed out. Please try again and complete the device prompt.';
        }

        if (errName === 'SecurityError') {
            return 'Passkeys require a secure context. Use HTTPS (or localhost) and try again.';
        }

        if (msg && /did not match the expected pattern/i.test(msg)) {
            return 'Your passkey request data was invalid. Please refresh this page and try again.';
        }
        return msg || ADVAPAFOProfile.messages.failed;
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
            || typeof json.rawId !== 'string' || !json.rawId
            || !json.response
            || typeof json.response.clientDataJSON !== 'string' || !json.response.clientDataJSON
            || typeof json.response.authenticatorData !== 'string' || !json.response.authenticatorData
            || typeof json.response.signature !== 'string' || !json.response.signature
        ) {
            return null;
        }

        return json;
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
                // Fall back to manual hydration below.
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
                    // Skip malformed credential IDs.
                }
            });
            pk.allowCredentials = hydratedAllow;
        }

        options.publicKey = pk;
        return options;
    }

    function hydrateCreateOptions(options) {
        if (window.PublicKeyCredential && typeof window.PublicKeyCredential.parseCreationOptionsFromJSON === 'function') {
            try {
                return { publicKey: window.PublicKeyCredential.parseCreationOptionsFromJSON(options.publicKey) };
            } catch (e) {
                // Fall back to manual hydration below (e.g. malformed legacy credential IDs).
            }
        }

        options.publicKey.challenge = b64urlToBuffer(options.publicKey.challenge);
        options.publicKey.user.id  = b64urlToBuffer(options.publicKey.user.id);
        if (Array.isArray(options.publicKey.excludeCredentials)) {
            options.publicKey.excludeCredentials = options.publicKey.excludeCredentials.map(function (item) {
                item.id = b64urlToBuffer(item.id);
                return item;
            });
        }
        return options;
    }

    // ── WebAuthn Signal API ─────────────────────────────────────────────────
    // Keeps the platform authenticator/password manager's view of this
    // account's credentials and profile details in sync with the server.

    function signalUnknownCredential(credentialId) {
        if (!ADVAPAFOProfile.signalApiEnabled || !credentialId || !window.PublicKeyCredential || typeof window.PublicKeyCredential.signalUnknownCredential !== 'function') {
            return;
        }

        try {
            window.PublicKeyCredential.signalUnknownCredential({
                rpId: ADVAPAFOProfile.rpId,
                credentialId: credentialId,
            }).catch(function () {
                // Best-effort only; the authenticator may not support this signal.
            });
        } catch (e) {
            // No-op: unsupported browsers should not block the revoke flow.
        }
    }

    function syncSignalApiOnLoad() {
        if (!ADVAPAFOProfile.signalApiEnabled || !window.PublicKeyCredential || !ADVAPAFOProfile.rpId || !ADVAPAFOProfile.userHandle) {
            return;
        }

        if (typeof window.PublicKeyCredential.signalAllAcceptedCredentials === 'function' && Array.isArray(ADVAPAFOProfile.activeCredentialIds)) {
            try {
                window.PublicKeyCredential.signalAllAcceptedCredentials({
                    rpId: ADVAPAFOProfile.rpId,
                    userId: ADVAPAFOProfile.userHandle,
                    allAcceptedCredentialIds: ADVAPAFOProfile.activeCredentialIds,
                }).catch(function () { /* best-effort */ });
            } catch (e) {
                // No-op.
            }
        }

        if (typeof window.PublicKeyCredential.signalCurrentUserDetails === 'function') {
            try {
                window.PublicKeyCredential.signalCurrentUserDetails({
                    rpId: ADVAPAFOProfile.rpId,
                    userId: ADVAPAFOProfile.userHandle,
                    name: ADVAPAFOProfile.userName,
                    displayName: ADVAPAFOProfile.displayName,
                }).catch(function () { /* best-effort */ });
            } catch (e) {
                // No-op.
            }
        }
    }

    // Only reports false when the browser affirmatively says it has neither a
    // platform authenticator nor hybrid/cross-device support; anything unknown
    // (older browsers, no capability object, errors) stays permissive.
    async function hasPasskeyCreationCapability() {
        if (typeof window.PublicKeyCredential.getClientCapabilities !== 'function') {
            return true;
        }

        try {
            var capabilities = await window.PublicKeyCredential.getClientCapabilities();
            return !capabilities || capabilities.passkeyPlatformAuthenticator !== false;
        } catch (e) {
            return true;
        }
    }

    // ── AJAX ────────────────────────────────────────────────────────────────

    async function postForm(data) {
        var resp = await fetch(ADVAPAFOProfile.ajaxUrl, {
            method: 'POST',
            credentials: 'same-origin',
            body: data,
        });

        var rawText = await resp.text();
        var payload;

        try {
            payload = JSON.parse(rawText);
        } catch (e) {
            throw new Error('Server returned non-JSON response. Check PHP/server logs and verify admin-ajax.php is reachable.');
        }

        if (!resp.ok) {
            var error = new Error((payload && payload.data && payload.data.message) || ADVAPAFOProfile.messages.failed);
            if (payload && payload.data && payload.data.code) {
                error.code = String(payload.data.code);
            }
            throw error;
        }

        return payload;
    }

    // ── Registration step-up (password re-confirmation) ────────────────────

    function setStepUpStatus(text, isError) {
        var node = document.getElementById('advapafo-stepup-status');
        if (!node) return;
        node.textContent = text || '';
        node.classList.toggle('advapafo-msg-error', !!isError);
        node.classList.toggle('advapafo-msg-success', !isError && !!text);
        node.style.display = text ? '' : 'none';
    }

    function closeStepUpModal() {
        var modal = document.getElementById('advapafo-stepup-modal');
        if (!modal) return;
        modal.style.display = 'none';
        modal.setAttribute('aria-hidden', 'true');
    }

    async function attemptPasskeyStepUp() {
        if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.get) {
            return false;
        }

        var beginData = new FormData();
        beginData.append('action', 'advapafo_begin_stepup_reauth');
        beginData.append('nonce', ADVAPAFOProfile.nonce);

        var beginResp;
        try {
            beginResp = await postForm(beginData);
        } catch (e) {
            return false;
        }

        if (!beginResp || !beginResp.success || !beginResp.data || !beginResp.data.options || !beginResp.data.token) {
            return false;
        }

        var options;
        try {
            options = hydrateGetOptions(beginResp.data.options);
        } catch (e) {
            return false;
        }

        var credential;
        try {
            credential = await navigator.credentials.get(options);
        } catch (e) {
            // User cancelled or the authenticator failed; fall back to password.
            return false;
        }

        if (!credential) {
            return false;
        }

        var credentialJson = toValidatedAssertionJson(credential);
        var verifyData = new FormData();
        verifyData.append('action', 'advapafo_verify_stepup_reauth');
        verifyData.append('nonce', ADVAPAFOProfile.nonce);
        verifyData.append('token', beginResp.data.token);
        verifyData.append('id', credentialJson ? credentialJson.rawId : bufferToB64url(credential.rawId));
        verifyData.append('clientDataJSON', credentialJson ? credentialJson.response.clientDataJSON : bufferToB64url(credential.response.clientDataJSON));
        verifyData.append('authenticatorData', credentialJson ? credentialJson.response.authenticatorData : bufferToB64url(credential.response.authenticatorData));
        verifyData.append('signature', credentialJson ? credentialJson.response.signature : bufferToB64url(credential.response.signature));

        try {
            var verifyResp = await postForm(verifyData);
            if (verifyResp && verifyResp.success) {
                ADVAPAFOProfile.registrationStepUpRequired = false;
                return true;
            }
        } catch (e) {
            // Fall through to password fallback.
        }

        return false;
    }

    function openStepUpModal() {
        var modal = document.getElementById('advapafo-stepup-modal');
        var cancelBtn = document.getElementById('advapafo-stepup-cancel');
        var submitBtn = document.getElementById('advapafo-stepup-submit');
        var passwordInput = document.getElementById('advapafo-stepup-password');
        var passkeyBtn = document.getElementById('advapafo-stepup-passkey-btn');
        var passkeySection = document.getElementById('advapafo-stepup-passkey-section');
        var passwordSection = document.getElementById('advapafo-stepup-password-section');
        var usePasswordLink = document.getElementById('advapafo-stepup-use-password-link');
        var usePasskeyLink = document.getElementById('advapafo-stepup-use-passkey-link');

        if (!modal || !cancelBtn || !submitBtn || !passwordInput) {
            return Promise.reject(new Error(ADVAPAFOProfile.messages.reauthFailed || 'Verification failed. Please try again.'));
        }

        var passkeyAvailable = !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.get);

        function showPasskeyView() {
            if (passkeySection) passkeySection.style.display = '';
            if (passwordSection) passwordSection.style.display = 'none';
            submitBtn.style.display = 'none';
            setStepUpStatus('', false);
        }

        function showPasswordView() {
            if (passkeySection) passkeySection.style.display = 'none';
            if (passwordSection) passwordSection.style.display = '';
            submitBtn.style.display = '';
            setStepUpStatus('', false);
            passwordInput.focus();
        }

        setStepUpStatus('', false);
        passwordInput.value = '';
        modal.style.display = '';
        modal.setAttribute('aria-hidden', 'false');

        if (passkeyAvailable && passkeySection) {
            showPasskeyView();
        } else {
            showPasswordView();
        }

        return new Promise(function (resolve, reject) {
            var cleaned = false;

            function cleanup() {
                if (cleaned) return;
                cleaned = true;
                cancelBtn.removeEventListener('click', onCancel);
                submitBtn.removeEventListener('click', onSubmit);
                passwordInput.removeEventListener('keydown', onKeydown);
                if (usePasswordLink) usePasswordLink.removeEventListener('click', onUsePasswordLink);
                if (usePasskeyLink) usePasskeyLink.removeEventListener('click', onUsePasskeyLink);
            }

            function onUsePasswordLink(e) {
                e.preventDefault();
                showPasswordView();
            }

            function onUsePasskeyLink(e) {
                e.preventDefault();
                showPasskeyView();
            }

            function onCancel(e) {
                e.preventDefault();
                cleanup();
                closeStepUpModal();
                reject(new Error(ADVAPAFOProfile.messages.reauthCancelled || 'Verification is required to continue.'));
            }

            async function onSubmit(e) {
                e.preventDefault();
                var password = String(passwordInput.value || '').trim();
                if (!password) {
                    setStepUpStatus(ADVAPAFOProfile.messages.reauthFailed || 'Verification failed. Please try again.', true);
                    return;
                }

                submitBtn.disabled = true;
                try {
                    var data = new FormData();
                    data.append('action', 'advapafo_verify_registration_step_up');
                    data.append('nonce', ADVAPAFOProfile.nonce);
                    data.append('password', password);

                    var resp = await postForm(data);
                    ADVAPAFOProfile.registrationStepUpRequired = false;
                    cleanup();
                    closeStepUpModal();
                    resolve((resp && resp.data && resp.data.message) || ADVAPAFOProfile.messages.reauthSuccess);
                } catch (err) {
                    setStepUpStatus((err && err.message) || ADVAPAFOProfile.messages.reauthFailed || 'Verification failed. Please try again.', true);
                } finally {
                    submitBtn.disabled = false;
                }
            }

            function onKeydown(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    submitBtn.click();
                }
            }

            async function onPasskeyClick(e) {
                e.preventDefault();
                if (passkeyBtn) passkeyBtn.disabled = true;
                setStepUpStatus('', false);
                var ok = await attemptPasskeyStepUp();
                if (passkeyBtn) passkeyBtn.disabled = false;

                if (ok) {
                    cleanup();
                    closeStepUpModal();
                    resolve(ADVAPAFOProfile.messages.reauthSuccess);
                    return;
                }

                setStepUpStatus(ADVAPAFOProfile.messages.reauthFailed || 'Verification failed. Please try again.', true);
            }

            cancelBtn.addEventListener('click', onCancel);
            submitBtn.addEventListener('click', onSubmit);
            passwordInput.addEventListener('keydown', onKeydown);
            if (passkeyBtn) passkeyBtn.addEventListener('click', onPasskeyClick);
            if (usePasswordLink) usePasswordLink.addEventListener('click', onUsePasswordLink);
            if (usePasskeyLink) usePasskeyLink.addEventListener('click', onUsePasskeyLink);
        });
    }

    async function ensureRegistrationStepUpVerified() {
        if (!ADVAPAFOProfile.registrationStepUpRequired) {
            return;
        }

        await openStepUpModal();
    }

    function openRevokeConfirmModal() {
        var modal = document.getElementById('advapafo-revoke-confirm-modal');
        var cancelBtn = document.getElementById('advapafo-revoke-confirm-cancel');
        var okBtn = document.getElementById('advapafo-revoke-confirm-ok');

        if (!modal || !cancelBtn || !okBtn) {
            return Promise.resolve(window.confirm(ADVAPAFOProfile.messages.confirmRevoke));
        }

        modal.style.display = '';
        modal.setAttribute('aria-hidden', 'false');

        return new Promise(function (resolve) {
            var cleaned = false;

            function cleanup() {
                if (cleaned) return;
                cleaned = true;
                cancelBtn.removeEventListener('click', onCancel);
                okBtn.removeEventListener('click', onOk);
            }

            function closeModal() {
                modal.style.display = 'none';
                modal.setAttribute('aria-hidden', 'true');
            }

            function onCancel(e) {
                e.preventDefault();
                cleanup();
                closeModal();
                resolve(false);
            }

            function onOk(e) {
                e.preventDefault();
                cleanup();
                closeModal();
                resolve(true);
            }

            cancelBtn.addEventListener('click', onCancel);
            okBtn.addEventListener('click', onOk);
        });
    }

    // ── Register ────────────────────────────────────────────────────────────

    async function registerPasskey(context) {
        await ensureRegistrationStepUpVerified();

        var labelInput = context && context.labelInput ? context.labelInput : null;
        var label = labelInput ? labelInput.value.trim() : '';
        var messageNode = context && context.messageNode ? context.messageNode : null;

        setMessage(messageNode, ADVAPAFOProfile.messages.starting, false);

        var beginData = new FormData();
        beginData.append('action', 'advapafo_begin_registration');
        beginData.append('nonce',  ADVAPAFOProfile.nonce);

        var beginResp;
        try {
            beginResp = await postForm(beginData);
        } catch (err) {
            // Server re-validated and found the session stale after all (e.g. the
            // page was left open past the step-up TTL); prompt once and retry.
            if (err && err.code === 'step_up_required') {
                await openStepUpModal();
                beginResp = await postForm(beginData);
            } else {
                throw err;
            }
        }

        if (!beginResp || !beginResp.success) {
            var errMsg = (beginResp && beginResp.data && beginResp.data.message) || ADVAPAFOProfile.messages.failed;
            // Surface "limit reached" message specifically
            if (errMsg.toLowerCase().includes('maximum')) {
                throw new Error(ADVAPAFOProfile.messages.limitReached || errMsg);
            }
            throw new Error(errMsg);
        }

        var options    = hydrateCreateOptions(beginResp.data.options);
        var credential = await navigator.credentials.create(options);

        var credentialJson = toValidatedAttestationJson(credential);
        var clientDataJSON = credentialJson ? credentialJson.response.clientDataJSON : bufferToB64url(credential.response.clientDataJSON);
        var attestationObject = credentialJson ? credentialJson.response.attestationObject : bufferToB64url(credential.response.attestationObject);
        var transports = credentialJson && Array.isArray(credentialJson.response.transports)
            ? credentialJson.response.transports
            : (typeof credential.response.getTransports === 'function' ? credential.response.getTransports() : null);

        var finishData = new FormData();
        finishData.append('action',            'advapafo_finish_registration');
        finishData.append('nonce',             ADVAPAFOProfile.nonce);
        finishData.append('token',             beginResp.data.token);
        finishData.append('clientDataJSON',    clientDataJSON);
        finishData.append('attestationObject', attestationObject);
        finishData.append('label',             label);

        if (transports) {
            finishData.append('transports', JSON.stringify(transports));
        }

        var finishResp = await postForm(finishData);
        if (!finishResp || !finishResp.success) {
            throw new Error((finishResp && finishResp.data && finishResp.data.message) || ADVAPAFOProfile.messages.failed);
        }

        setMessage(messageNode, ADVAPAFOProfile.messages.success, false);
        setTimeout(function () { window.location.reload(); }, 800);
    }

    // ── Revoke ──────────────────────────────────────────────────────────────

    async function revokePasskey(row) {
        var credentialId = row.getAttribute('data-credential-id');
        if (!credentialId) return;

        var data = new FormData();
        data.append('action',       'advapafo_revoke_credential');
        data.append('nonce',        ADVAPAFOProfile.nonce);
        data.append('credentialId', credentialId);

        var resp = await postForm(data);
        if (!resp || !resp.success) {
            throw new Error((resp && resp.data && resp.data.message) || ADVAPAFOProfile.messages.revokeFailed);
        }

        signalUnknownCredential(resp.data && resp.data.credentialId);
        window.location.reload();
    }

    function wireSetupNoticeDismiss() {
        var notice = document.querySelector('.advapafo-setup-notice');
        if (!notice) return;

        notice.addEventListener('click', function (e) {
            if (!e.target || !e.target.classList.contains('notice-dismiss')) return;

            var nonce = notice.getAttribute('data-nonce');
            var ajaxUrl = (window.ADVAPAFOProfile && ADVAPAFOProfile.ajaxUrl) ? ADVAPAFOProfile.ajaxUrl : (window.ajaxurl || '');
            if (!nonce || !ajaxUrl) return;

            var data = new FormData();
            data.append('action', 'advapafo_dismiss_notice');
            data.append('nonce', nonce);

            fetch(ajaxUrl, {
                method: 'POST',
                credentials: 'same-origin',
                body: data,
            }).catch(function () {
                // No-op: dismissal state can be retried next page load.
            });
        });
    }

    // ── Event binding ───────────────────────────────────────────────────────

    function init() {
        wireSetupNoticeDismiss();
        syncSignalApiOnLoad();

        // Check WebAuthn support
        var registerButtons = Array.prototype.slice.call(document.querySelectorAll('#advapafo-passkey-register, [data-advapafo-passkey-register="1"]'));
        if (registerButtons.length) {
            if (!window.PublicKeyCredential || !navigator.credentials || !navigator.credentials.create) {
                registerButtons.forEach(function (btn) {
                    var context = getRegisterContext(btn);
                    btn.disabled = true;
                    setMessage(context.messageNode, ADVAPAFOProfile.messages.notSupported, true);
                });
                return;
            }

            registerButtons.forEach(function (btn) { btn.disabled = true; });

            hasPasskeyCreationCapability().then(function (supported) {
                if (!supported) {
                    registerButtons.forEach(function (btn) {
                        var context = getRegisterContext(btn);
                        setMessage(context.messageNode, ADVAPAFOProfile.messages.notSupported, true);
                    });
                    return;
                }

                registerButtons.forEach(function (registerBtn) {
                    registerBtn.disabled = false;
                    registerBtn.addEventListener('click', function (e) {
                        e.preventDefault();
                        var context = getRegisterContext(registerBtn);
                        setButtonBusy(registerBtn, true);
                        registerPasskey(context)
                            .catch(function (err) {
                                setMessage(context.messageNode, toFriendlyErrorMessage(err), true);
                            })
                            .finally(function () {
                                setButtonBusy(registerBtn, false);
                            });
                    });
                });
            });
        }

        // Revoke buttons
        document.querySelectorAll('.advapafo-passkey-revoke').forEach(function (btn) {
            btn.addEventListener('click', async function (e) {
                e.preventDefault();
                var confirmed = await openRevokeConfirmModal();
                if (!confirmed) return;
                var row = btn.closest('tr');
                if (!row) return;
                setButtonBusy(btn, true);
                revokePasskey(row).catch(function (err) {
                    setMessage(getDefaultMessageNode(), (err && err.message) || ADVAPAFOProfile.messages.revokeFailed, true);
                    setButtonBusy(btn, false);
                });
            });
        });
    }

    document.addEventListener('DOMContentLoaded', init);
})();
