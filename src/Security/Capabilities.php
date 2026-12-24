<?php
/**
 * Custom primitive and object-level capabilities for Alkamy Custom Types.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Security;

/**
 * Registers custom capabilities, Administrator role grants, and map_meta_cap rules.
 */
final class Capabilities {
	public const READ          = 'read_alkamy_custom_types';
	public const EDIT          = 'edit_alkamy_custom_types';
	public const DELETE        = 'delete_alkamy_custom_types';
	public const MANAGE        = 'manage_alkamy_custom_types';
	public const MANAGE_TABLES = 'manage_alkamy_custom_tables';

	public const META_READ   = 'read_alkamy_custom_type_record';
	public const META_EDIT   = 'edit_alkamy_custom_type_record';
	public const META_DELETE = 'delete_alkamy_custom_type_record';

	/**
	 * All primitive capabilities managed by this plugin.
	 *
	 * @return array<int, string>
	 */
	public static function all_primitives(): array {
		return array(
			self::READ,
			self::EDIT,
			self::DELETE,
			self::MANAGE,
			self::MANAGE_TABLES,
		);
	}

	/**
	 * Register runtime hooks.
	 *
	 * @return void
	 */
	public function register(): void {
		add_filter( 'map_meta_cap', array( $this, 'map_meta_cap' ), 10, 4 );
	}

	/**
	 * Ensure Administrator role has all plugin primitive capabilities.
	 *
	 * @return void
	 */
	public static function grant_to_admin(): void {
		if ( ! function_exists( 'get_role' ) ) {
			return;
		}
		$admin = get_role( 'administrator' );
		if ( ! $admin ) {
			return;
		}
		foreach ( self::all_primitives() as $cap ) {
			if ( ! $admin->has_cap( $cap ) ) {
				$admin->add_cap( $cap );
			}
		}
	}

	/**
	 * Map object-level meta capabilities to primitive capabilities.
	 *
	 * @param array<int, string> $caps    Required primitive caps.
	 * @param string             $cap     Capability being checked.
	 * @param int                $user_id User ID.
	 * @param array<int, mixed>  $args    Optional context arguments.
	 * @return array<int, string>
	 */
	public function map_meta_cap( array $caps, string $cap, int $user_id, array $args ): array {
		$mapped = null;
		if ( self::META_READ === $cap ) {
			$mapped = array( self::READ );
		} elseif ( self::META_EDIT === $cap ) {
			$mapped = array( self::EDIT );
		} elseif ( self::META_DELETE === $cap ) {
			$mapped = array( self::DELETE );
		}

		if ( null === $mapped ) {
			return $caps;
		}

		/**
		 * Filter mapped capabilities for Alkamy Custom Types object checks.
		 *
		 * @param array<int, string> $mapped  Mapped primitive capabilities.
		 * @param string             $cap     Requested meta capability.
		 * @param int                $user_id Current user ID.
		 * @param array<int, mixed>  $args    Capability arguments.
		 */
		return (array) apply_filters( 'alkamy_custom_types_map_meta_cap', $mapped, $cap, $user_id, $args );
	}
}
