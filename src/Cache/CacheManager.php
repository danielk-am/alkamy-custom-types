<?php
/**
 * Object cache helper with last-changed microtime salt invalidation.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Cache;

/**
 * Manages object caching for Alkamy Custom Types queries and entities.
 */
final class CacheManager {
	/**
	 * Cache group prefix.
	 */
	public const GROUP = 'alkamy_custom_types';

	/**
	 * Fetch a cached item.
	 *
	 * @param string $key   Cache key.
	 * @param string $scope Optional sub-scope (e.g. table slug).
	 * @return mixed False on cache miss.
	 */
	public static function get( string $key, string $scope = 'global' ) {
		if ( ! function_exists( 'wp_cache_get' ) ) {
			return false;
		}
		$salt = self::get_last_changed( $scope );
		return wp_cache_get( "{$scope}:{$salt}:{$key}", self::GROUP );
	}

	/**
	 * Store an item in object cache.
	 *
	 * @param string $key    Cache key.
	 * @param mixed  $value  Value to store.
	 * @param string $scope  Optional sub-scope.
	 * @param int    $expire TTL in seconds.
	 * @return bool
	 */
	public static function set( string $key, $value, string $scope = 'global', int $expire = 300 ): bool {
		if ( ! function_exists( 'wp_cache_set' ) ) {
			return false;
		}
		$salt = self::get_last_changed( $scope );
		return (bool) wp_cache_set( "{$scope}:{$salt}:{$key}", $value, self::GROUP, $expire );
	}

	/**
	 * Bump the last-changed salt for a scope so all derived keys invalidate immediately.
	 *
	 * @param string $scope Scope to invalidate.
	 * @return void
	 */
	public static function invalidate( string $scope = 'global' ): void {
		if ( ! function_exists( 'wp_cache_set' ) ) {
			return;
		}
		wp_cache_set( "last_changed:{$scope}", microtime(), self::GROUP );
		if ( 'global' !== $scope ) {
			wp_cache_set( 'last_changed:global', microtime(), self::GROUP );
		}
	}

	/**
	 * Return or initialize the last-changed salt for a scope.
	 *
	 * @param string $scope Scope name.
	 * @return string
	 */
	public static function get_last_changed( string $scope = 'global' ): string {
		if ( ! function_exists( 'wp_cache_get' ) ) {
			return '0';
		}
		$salt = wp_cache_get( "last_changed:{$scope}", self::GROUP );
		if ( ! is_string( $salt ) || '' === $salt ) {
			$salt = microtime();
			wp_cache_set( "last_changed:{$scope}", $salt, self::GROUP );
		}
		return $salt;
	}
}
