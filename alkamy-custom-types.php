<?php
/**
 * Plugin Name:       Alkamy Custom Types
 * Plugin URI:        https://alkamy.dev/plugins/alkamy-custom-types
 * Description:       Unified WordPress Design System studio for Custom Post Types, Taxonomies, Custom Fields, HPOS Custom Tables, Custom DataViews, Options Pages, Block Bindings, and Frontend Forms with REST and MCP support.
 * Version:           1.0.0
 * Requires at least: 6.9
 * Requires PHP:      8.1
 * Author:            Alkamy
 * Author URI:        https://alkamy.dev
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       alkamy-custom-types
 * Domain Path:       /languages
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

if ( ! defined( 'ALKAMY_CUSTOM_TYPES_VERSION' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_VERSION', '1.0.0' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_DB_VERSION' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_DB_VERSION', '1.0.0' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_FILE' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_FILE', __FILE__ );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_DIR' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_DIR', plugin_dir_path( __FILE__ ) );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_URL' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_URL', plugin_dir_url( __FILE__ ) );
}

spl_autoload_register(
	static function ( string $class_name ): void {
		$prefix = 'Alkamy\\CustomTypes\\';
		if ( 0 !== strpos( $class_name, $prefix ) ) {
			return;
		}
		$relative = substr( $class_name, strlen( $prefix ) );
		$path     = ALKAMY_CUSTOM_TYPES_DIR . 'src/' . str_replace( '\\', '/', $relative ) . '.php';
		if ( is_readable( $path ) ) {
			require_once $path;
		}
	}
);

register_activation_hook(
	__FILE__,
	static function (): void {
		Alkamy\CustomTypes\Plugin::activate();
	}
);

register_deactivation_hook(
	__FILE__,
	static function (): void {
		Alkamy\CustomTypes\Plugin::deactivate();
	}
);

add_action(
	'plugins_loaded',
	static function (): void {
		Alkamy\CustomTypes\Plugin::instance()->boot();
	}
);
