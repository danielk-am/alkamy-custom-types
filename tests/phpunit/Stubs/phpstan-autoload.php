<?php
/**
 * PHPStan autoloader stub for Alkamy Custom Types.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

if ( ! defined( 'ARRAY_A' ) ) {
	define( 'ARRAY_A', 'ARRAY_A' );
}
if ( ! defined( 'HOUR_IN_SECONDS' ) ) {
	define( 'HOUR_IN_SECONDS', 3600 );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_VERSION' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_VERSION', '1.0.0' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_DB_VERSION' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_DB_VERSION', '1.0.0' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_FILE' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_FILE', dirname( __DIR__, 3 ) . '/alkamy-custom-types.php' );
}
if ( ! defined( 'ALKAMY_CUSTOM_TYPES_DIR' ) ) {
	define( 'ALKAMY_CUSTOM_TYPES_DIR', dirname( __DIR__, 3 ) . '/' );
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
		$path     = dirname( __DIR__, 3 ) . '/src/' . str_replace( '\\', '/', $relative ) . '.php';
		if ( is_readable( $path ) ) {
			require_once $path;
		}
	}
);
