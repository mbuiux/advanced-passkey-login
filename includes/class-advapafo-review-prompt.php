<?php
/**
 * Value-triggered review prompt for the plugin settings screen.
 *
 * @package ADVAPAFO
 */

// phpcs:disable WordPress.Files.FileName.InvalidClassFileName -- legacy file naming kept for backward compatibility.

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Counts successful passkey logins and shows a two-step review banner at the
 * top of the WP Dashboard and the plugin's own settings page once the site
 * has seen enough value.
 */
class ADVAPAFO_Review_Prompt {
	const OPTION_LOGIN_COUNT    = 'advapafo_passkey_login_count';
	const OPTION_FIRST_LOGIN_AT = 'advapafo_first_passkey_login_at';
	const META_DISMISSED        = 'advapafo_review_prompt_dismissed';
	const META_SNOOZED_UNTIL    = 'advapafo_review_prompt_snoozed_until';
	const NONCE_ACTION          = 'advapafo_review_prompt';
	const AJAX_ACTION           = 'advapafo_review_prompt';
	const SETTINGS_SCREEN_ID    = 'settings_page_advanced-passkey-login';
	const DASHBOARD_SCREEN_ID   = 'dashboard';
	const DASHBOARD_PAGE_HOOK   = 'index.php';
	const MIN_LOGINS            = 5;
	const MIN_DAYS_SINCE_FIRST  = 14;
	const SNOOZE_DAYS           = 30;
	const REVIEW_URL            = 'https://wordpress.org/support/plugin/advanced-passkey-login/reviews/#new-post';
	const SUPPORT_URL           = 'https://wordpress.org/support/plugin/advanced-passkey-login/';

	/**
	 * Memoized display decision for the current request.
	 *
	 * @var bool|null
	 */
	private $should_display = null;

	/**
	 * Register hooks. Login tracking must run on every context (login screen,
	 * AJAX); everything else is admin-only.
	 */
	public function __construct() {
		add_action( 'advapafo_passkey_login_success', array( $this, 'record_successful_login' ), 20, 1 );

		if ( ! is_admin() ) {
			return;
		}

		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue_assets' ) );
		add_action( 'admin_notices', array( $this, 'render_banner' ) );
		add_action( 'wp_ajax_' . self::AJAX_ACTION, array( $this, 'ajax_handle_action' ) );
	}

	/**
	 * Increment the successful-login counter and store the first-login timestamp.
	 *
	 * @param int $user_id WordPress user ID that just authenticated with a passkey.
	 */
	public function record_successful_login( $user_id ): void {
		if ( (int) $user_id < 1 ) {
			return;
		}

		update_option( self::OPTION_LOGIN_COUNT, $this->get_login_count() + 1, false );

		if ( $this->get_first_login_at() < 1 ) {
			update_option( self::OPTION_FIRST_LOGIN_AT, time(), false );
		}
	}

	/**
	 * Total successful passkey logins recorded.
	 *
	 * @return int
	 */
	private function get_login_count(): int {
		return max( 0, (int) get_option( self::OPTION_LOGIN_COUNT, 0 ) );
	}

	/**
	 * Unix timestamp of the first successful passkey login (0 when none).
	 *
	 * @return int
	 */
	private function get_first_login_at(): int {
		return max( 0, (int) get_option( self::OPTION_FIRST_LOGIN_AT, 0 ) );
	}

	/**
	 * Whether the site has reached the value threshold.
	 *
	 * @return bool
	 */
	private function has_reached_threshold(): bool {
		if ( $this->get_login_count() >= self::MIN_LOGINS ) {
			return true;
		}

		$first_login_at = $this->get_first_login_at();

		return $first_login_at > 0 && ( time() - $first_login_at ) >= ( self::MIN_DAYS_SINCE_FIRST * DAY_IN_SECONDS );
	}

	/**
	 * Whether this user permanently dismissed the prompt or is currently snoozed.
	 *
	 * @param int $user_id User ID.
	 * @return bool
	 */
	private function is_suppressed_for_user( int $user_id ): bool {
		if ( '' !== (string) get_user_meta( $user_id, self::META_DISMISSED, true ) ) {
			return true;
		}

		return (int) get_user_meta( $user_id, self::META_SNOOZED_UNTIL, true ) > time();
	}

	/**
	 * Decide whether the banner should render on the current request.
	 *
	 * @return bool
	 */
	private function should_display(): bool {
		if ( null !== $this->should_display ) {
			return $this->should_display;
		}

		$this->should_display = false;

		if ( ! current_user_can( 'manage_options' ) || ! function_exists( 'get_current_screen' ) ) {
			return false;
		}

		$screen = get_current_screen();
		if ( ! $screen || ! in_array( $screen->id, array( self::DASHBOARD_SCREEN_ID, self::SETTINGS_SCREEN_ID ), true ) ) {
			return false;
		}

		// Never compete with first-run setup: plugin not enabled yet or activation redirect still pending.
		if ( ! (bool) advapafo_get_setting( 'enabled', false ) || get_transient( 'advapafo_activation_redirect' ) ) {
			return false;
		}

		if ( ! $this->has_reached_threshold() || $this->is_suppressed_for_user( get_current_user_id() ) ) {
			return false;
		}

		foreach ( get_settings_errors( 'advapafo_settings_group' ) as $settings_error ) {
			if ( isset( $settings_error['type'] ) && in_array( $settings_error['type'], array( 'error', 'warning' ), true ) ) {
				return false;
			}
		}

		$this->should_display = true;

		return true;
	}

	/**
	 * Enqueue the banner style/script only when the banner will render.
	 *
	 * @param string $hook Current admin page hook.
	 */
	public function enqueue_assets( $hook ): void {
		if ( ! in_array( $hook, array( self::DASHBOARD_PAGE_HOOK, self::SETTINGS_SCREEN_ID ), true ) || ! $this->should_display() ) {
			return;
		}

		$version = defined( 'ADVAPAFO_VERSION' ) ? ADVAPAFO_VERSION : '1.0.0';

		wp_enqueue_style(
			'advapafo-review-prompt',
			ADVAPAFO_PLUGIN_URL . 'admin/css/advapafo-review-prompt.css',
			array(),
			$version
		);

		wp_enqueue_script(
			'advapafo-review-prompt',
			ADVAPAFO_PLUGIN_URL . 'admin/js/advapafo-review-prompt.js',
			array(),
			$version,
			true
		);

		wp_localize_script(
			'advapafo-review-prompt',
			'ADVAPAFOReviewPrompt',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'action'  => self::AJAX_ACTION,
				'nonce'   => wp_create_nonce( self::NONCE_ACTION ),
			)
		);
	}

	/**
	 * Render the two-step inline banner. Starts hidden; the script reveals it
	 * only when none of this plugin's own error/warning notices are present.
	 *
	 * Uses the plain `notice` class (without `is-dismissible`, which would add
	 * a duplicate core-generated dismiss button) so WordPress core's own
	 * admin.js relocates it to right after the `.wp-header-end` marker,
	 * consistent with how every other well-behaved admin notice is placed.
	 */
	public function render_banner(): void {
		if ( ! $this->should_display() ) {
			return;
		}

		$count = $this->get_login_count();
		?>
		<div id="advapafo-review-banner" class="notice advapafo-review-banner" role="region" aria-label="<?php esc_attr_e( 'Review request', 'advanced-passkey-login' ); ?>" hidden>
			<button type="button" class="advapafo-review-banner__close" data-advapafo-review-action="dismiss" title="<?php esc_attr_e( 'Don\'t ask again', 'advanced-passkey-login' ); ?>">
				<span class="screen-reader-text"><?php esc_html_e( 'Don\'t ask again', 'advanced-passkey-login' ); ?></span>
				<span class="dashicons dashicons-no-alt" aria-hidden="true"></span>
			</button>

			<div class="advapafo-review-banner__step" data-advapafo-review-step="1">
				<p class="advapafo-review-banner__copy">
					<?php
					echo esc_html(
						sprintf(
							/* translators: %s: number of successful passkey logins. */
							_n(
								'Enjoying Advanced Passkeys? You\'ve had %s successful passkey login so far! Has the plugin been helpful?',
								'Enjoying Advanced Passkeys? You\'ve had %s successful passkey logins so far! Has the plugin been helpful?',
								$count,
								'advanced-passkey-login'
							),
							number_format_i18n( $count )
						)
					);
					?>
				</p>
				<div class="advapafo-review-banner__actions">
					<button type="button" class="button button-primary" data-advapafo-review-next><?php esc_html_e( 'Yes, it\'s great!', 'advanced-passkey-login' ); ?></button>
					<button type="button" class="button" data-advapafo-review-action="snooze"><?php esc_html_e( 'Maybe later', 'advanced-passkey-login' ); ?></button>
					<a class="advapafo-review-banner__link" href="<?php echo esc_url( self::SUPPORT_URL ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'I\'m having an issue', 'advanced-passkey-login' ); ?></a>
				</div>
			</div>

			<div class="advapafo-review-banner__step" data-advapafo-review-step="2" hidden>
				<p class="advapafo-review-banner__copy">
					<?php esc_html_e( 'Awesome—would you consider leaving a quick review on WordPress.org? It really helps other site owners find the plugin.', 'advanced-passkey-login' ); ?>
				</p>
				<div class="advapafo-review-banner__actions">
					<a class="button button-primary" href="<?php echo esc_url( self::REVIEW_URL ); ?>" target="_blank" rel="noopener noreferrer" data-advapafo-review-action="dismiss"><?php esc_html_e( 'Leave a review', 'advanced-passkey-login' ); ?></a>
					<button type="button" class="button" data-advapafo-review-action="snooze"><?php esc_html_e( 'Maybe later', 'advanced-passkey-login' ); ?></button>
					<button type="button" class="advapafo-review-banner__link" data-advapafo-review-action="dismiss"><?php esc_html_e( 'Already did it', 'advanced-passkey-login' ); ?></button>
				</div>
			</div>
		</div>
		<?php
	}

	/**
	 * Persist a snooze or permanent dismissal for the current user.
	 */
	public function ajax_handle_action(): void {
		if ( ! isset( $_SERVER['REQUEST_METHOD'] ) || 'POST' !== strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) ) {
			wp_send_json_error( null, 405 );
		}

		if ( ! check_ajax_referer( self::NONCE_ACTION, 'nonce', false ) ) {
			wp_send_json_error( null, 403 );
		}

		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( null, 403 );
		}

		$review_action = isset( $_POST['review_action'] ) ? sanitize_key( wp_unslash( $_POST['review_action'] ) ) : '';
		if ( ! in_array( $review_action, array( 'snooze', 'dismiss' ), true ) ) {
			wp_send_json_error( null, 400 );
		}

		$user_id = get_current_user_id();
		if ( $user_id < 1 ) {
			wp_send_json_error( null, 403 );
		}

		if ( 'dismiss' === $review_action ) {
			update_user_meta( $user_id, self::META_DISMISSED, '1' );
			delete_user_meta( $user_id, self::META_SNOOZED_UNTIL );
		} else {
			update_user_meta( $user_id, self::META_SNOOZED_UNTIL, time() + ( self::SNOOZE_DAYS * DAY_IN_SECONDS ) );
		}

		wp_send_json_success();
	}
}
