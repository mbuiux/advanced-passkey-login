/**
 * Two-step inline review banner shown on the WP Dashboard and the plugin
 * settings page.
 */
(function () {
    'use strict';

    var banner = document.getElementById('advapafo-review-banner');
    var config = window.ADVAPAFOReviewPrompt;

    if (!banner || !config) {
        return;
    }

    // Stay out of the way of this plugin's own error/warning notices (e.g. a
    // missing-dependency or setup warning) rather than unrelated third-party
    // plugin notices, which are routinely present on the Dashboard.
    var notices = document.querySelectorAll('#wpbody-content .advapafo-plugin-notice.notice-error, #wpbody-content .advapafo-plugin-notice.notice-warning');
    for (var i = 0; i < notices.length; i++) {
        if (!banner.contains(notices[i])) {
            banner.parentNode.removeChild(banner);
            return;
        }
    }

    banner.hidden = false;

    function send(reviewAction) {
        var body = new URLSearchParams();
        body.append('action', config.action);
        body.append('review_action', reviewAction);
        body.append('nonce', config.nonce);

        // keepalive lets the request finish when the click also opens a new tab.
        window.fetch(config.ajaxUrl, {
            method: 'POST',
            credentials: 'same-origin',
            keepalive: true,
            headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
            body: body.toString()
        }).catch(function () {});
    }

    banner.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || !target.closest) {
            return;
        }

        var next = target.closest('[data-advapafo-review-next]');
        if (next) {
            banner.querySelector('[data-advapafo-review-step="1"]').hidden = true;
            var stepTwo = banner.querySelector('[data-advapafo-review-step="2"]');
            stepTwo.hidden = false;
            var firstAction = stepTwo.querySelector('a, button');
            if (firstAction) {
                firstAction.focus();
            }
            return;
        }

        var trigger = target.closest('[data-advapafo-review-action]');
        if (!trigger) {
            return;
        }

        // Anchors keep their default behavior (open the review page in a new tab).
        send(trigger.getAttribute('data-advapafo-review-action'));
        banner.hidden = true;
    });
}());
