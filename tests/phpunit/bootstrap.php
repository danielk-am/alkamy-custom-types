<?php
/**
 * Standalone PHPUnit bootstrap with lightweight WordPress function/class stubs.
 *
 * @package Alkamy\CustomTypes\Tests
 */

declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', '/tmp/wp/' );
}
if ( ! defined( 'ARRAY_A' ) ) {
	define( 'ARRAY_A', 'ARRAY_A' );
}
if ( ! defined( 'OBJECT' ) ) {
	define( 'OBJECT', 'OBJECT' );
}
if ( ! defined( 'HOUR_IN_SECONDS' ) ) {
	define( 'HOUR_IN_SECONDS', 3600 );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_VERSION' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_VERSION', '2.0.0' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_DB_VERSION' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_DB_VERSION', '2.0.0' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_DIR' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_DIR', dirname( __DIR__, 2 ) . '/' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_URL' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_URL', 'https://example.test/wp-content/plugins/alkamy-custom-types/' );
}

spl_autoload_register(
	static function ( string $class_name ): void {
		$prefix = 'Alkamy\\CustomTypes\\';
		if ( 0 !== strpos( $class_name, $prefix ) ) {
			return;
		}
		$relative = substr( $class_name, strlen( $prefix ) );
		$path     = dirname( __DIR__, 2 ) . '/src/' . str_replace( '\\', '/', $relative ) . '.php';
		if ( is_readable( $path ) ) {
			require_once $path;
		}
	}
);

if ( ! class_exists( 'WP_Error' ) ) {
	// phpcs:ignore
	class WP_Error {
		public string $code;
		public string $message;
		public mixed $data;

		public function __construct( string $code = '', string $message = '', mixed $data = '' ) {
			$this->code    = $code;
			$this->message = $message;
			$this->data    = $data;
		}

		public function get_error_code(): string {
			return $this->code;
		}

		public function get_error_message(): string {
			return $this->message;
		}

		public function get_error_data(): mixed {
			return $this->data;
		}
	}
}

if ( ! class_exists( 'WP_REST_Controller' ) ) {
	// phpcs:ignore
	class WP_REST_Controller {
		protected string $namespace = '';
	}
}

if ( ! class_exists( 'WP_REST_Request' ) ) {
	// phpcs:ignore
	class WP_REST_Request {
		/** @var array<string, mixed> */
		private array $params;
		public function __construct( array $params = array() ) {
			$this->params = $params;
		}
		public function get_param( string $key ): mixed {
			return $this->params[ $key ] ?? null;
		}
		public function get_params(): array {
			return $this->params;
		}
		public function get_json_params(): array {
			return $this->params;
		}
	}
}

if ( ! class_exists( 'WP_REST_Response' ) ) {
	// phpcs:ignore
	class WP_REST_Response {
		public mixed $data;
		public int $status;
		/** @var array<string, string> */
		public array $headers = array();
		public function __construct( mixed $data = null, int $status = 200 ) {
			$this->data   = $data;
			$this->status = $status;
		}
		public function header( string $k, string $v ): void {
			$this->headers[ $k ] = $v;
		}
	}
}

if ( ! class_exists( 'WP_REST_Server' ) ) {
	// phpcs:ignore
	class WP_REST_Server {
		public const READABLE  = 'GET';
		public const CREATABLE = 'POST';
		public const EDITABLE  = 'POST, PUT, PATCH';
		public const DELETABLE = 'DELETE';
	}
}

$GLOBALS['alkamy_test_options']   = array();
$GLOBALS['alkamy_test_logged_in'] = false;
$GLOBALS['alkamy_test_caps']      = array();
$GLOBALS['alkamy_test_hooks']     = array();
$GLOBALS['wpdb']                  = new class() {
	public string $prefix = 'wp_';
	public int $insert_id = 0;
	public function get_charset_collate(): string {
		return 'DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
	}
	public function esc_like( string $text ): string {
		return addcslashes( $text, '_%\\' );
	}
	public function prepare( string $query, mixed ...$args ): string {
		return $query;
	}
	public function get_var( string $sql = '' ): mixed {
		return null;
	}
	public function get_row( string $sql = '', string $output = 'OBJECT' ): mixed {
		return null;
	}
	public function get_results( string $sql = '', string $output = 'OBJECT' ): array {
		return array();
	}
	public function insert( string $table, array $data, array|string $format = '' ): int|false {
		return 1;
	}
	public function update( string $table, array $data, array $where, array|string $format = '', array|string $where_format = '' ): int|false {
		return 1;
	}
};

if ( ! function_exists( 'is_wp_error' ) ) {
	function is_wp_error( mixed $thing ): bool {
		return $thing instanceof WP_Error;
	}
}
if ( ! function_exists( '__' ) ) {
	function __( string $text, string $domain = 'default' ): string {
		return $text;
	}
}
if ( ! function_exists( 'sanitize_key' ) ) {
	function sanitize_key( string $key ): string {
		return (string) preg_replace( '/[^a-z0-9_\-]/', '', strtolower( $key ) );
	}
}
if ( ! function_exists( 'sanitize_text_field' ) ) {
	function sanitize_text_field( string $str ): string {
		return trim( strip_tags( $str ) );
	}
}
if ( ! function_exists( 'sanitize_textarea_field' ) ) {
	function sanitize_textarea_field( string $str ): string {
		return trim( strip_tags( $str ) );
	}
}
if ( ! function_exists( 'sanitize_email' ) ) {
	function sanitize_email( string $email ): string {
		return trim( $email );
	}
}
if ( ! function_exists( 'is_email' ) ) {
	function is_email( string $email ): bool {
		return false !== filter_var( $email, FILTER_VALIDATE_EMAIL );
	}
}
if ( ! function_exists( 'esc_url_raw' ) ) {
	function esc_url_raw( string $url ): string {
		return filter_var( $url, FILTER_VALIDATE_URL ) ? $url : '';
	}
}
if ( ! function_exists( 'wp_kses_post' ) ) {
	function wp_kses_post( string $data ): string {
		return strip_tags( $data, '<p><a><strong><em><ul><ol><li><br><h1><h2><h3><h4>' );
	}
}
if ( ! function_exists( 'absint' ) ) {
	function absint( mixed $val ): int {
		return abs( (int) $val );
	}
}
if ( ! function_exists( 'wp_json_encode' ) ) {
	function wp_json_encode( mixed $data, int $flags = 0 ): string|false {
		return json_encode( $data, $flags );
	}
}
if ( ! function_exists( 'sanitize_file_name' ) ) {
	function sanitize_file_name( string $filename ): string {
		return (string) preg_replace( '/[^a-zA-Z0-9._-]/', '-', $filename );
	}
}
if ( ! function_exists( 'get_option' ) ) {
	function get_option( string $option, mixed $default = false ): mixed {
		return $GLOBALS['alkamy_test_options'][ $option ] ?? $default;
	}
}
if ( ! function_exists( 'update_option' ) ) {
	function update_option( string $option, mixed $value, mixed $autoload = null ): bool {
		$GLOBALS['alkamy_test_options'][ $option ] = $value;
		return true;
	}
}
if ( ! function_exists( 'apply_filters' ) ) {
	function apply_filters( string $hook, mixed $value, mixed ...$args ): mixed {
		return $value;
	}
}
if ( ! function_exists( 'do_action' ) ) {
	function do_action( string $hook, mixed ...$args ): void {
		$GLOBALS['alkamy_test_hooks']['actions_fired'][] = array(
			'hook' => $hook,
			'args' => $args,
		);
	}
}
if ( ! function_exists( 'add_filter' ) ) {
	function add_filter( string $hook, callable $callback, int $priority = 10, int $accepted_args = 1 ): bool {
		$GLOBALS['alkamy_test_hooks']['filters'][ $hook ][] = array(
			'callback'      => $callback,
			'priority'      => $priority,
			'accepted_args' => $accepted_args,
		);
		return true;
	}
}
if ( ! function_exists( 'add_action' ) ) {
	function add_action( string $hook, callable $callback, int $priority = 10, int $accepted_args = 1 ): bool {
		$GLOBALS['alkamy_test_hooks']['actions'][ $hook ][] = array(
			'callback'      => $callback,
			'priority'      => $priority,
			'accepted_args' => $accepted_args,
		);
		return true;
	}
}
if ( ! function_exists( 'get_current_user_id' ) ) {
	function get_current_user_id(): int {
		return 1;
	}
}
if ( ! function_exists( 'dbDelta' ) ) {
	/**
	 * @param string|array<int, string> $queries SQL DDL.
	 * @return array<string, string>
	 */
	function dbDelta( string|array $queries = '' ): array {
		return array();
	}
}
if ( ! function_exists( 'is_user_logged_in' ) ) {
	function is_user_logged_in(): bool {
		return (bool) $GLOBALS['alkamy_test_logged_in'];
	}
}
if ( ! function_exists( 'current_user_can' ) ) {
	function current_user_can( string $cap ): bool {
		return ! empty( $GLOBALS['alkamy_test_caps'][ $cap ] );
	}
}
if ( ! function_exists( 'get_bloginfo' ) ) {
	function get_bloginfo( string $show = '' ): string {
		return 'Alkamy Test Site';
	}
}
if ( ! function_exists( 'wp_salt' ) ) {
	function wp_salt( string $scheme = 'auth' ): string {
		return 'test-salt-' . $scheme;
	}
}

if ( ! function_exists( 'esc_html__' ) ) {
	function esc_html__( string $text, string $domain = 'default' ): string {
		return htmlspecialchars( $text );
	}
}
