<?php
/**
 * HPOS-style custom database schema installer and versioned migrator.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Database;

use Alkamy\CustomTypes\Security\Capabilities;

/**
 * Installs and upgrades the 9 Alkamy Custom Types HPOS-style custom tables.
 */
final class SchemaManager {
	/**
	 * Option storing the installed DB schema version.
	 */
	public const DB_VERSION_OPTION = 'alkamy_custom_types_db_version';

	/**
	 * Logical table suffixes (all plain English, <= 26 chars).
	 *
	 * @return array<string, string>
	 */
	public static function table_suffixes(): array {
		return array(
			'post_types'    => 'alkamy_types_post_types',
			'taxonomies'    => 'alkamy_types_taxonomies',
			'field_groups'  => 'alkamy_types_field_groups',
			'options_pages' => 'alkamy_types_options_pages',
			'tables'        => 'alkamy_types_tables',
			'views'         => 'alkamy_types_views',
			'forms'         => 'alkamy_types_forms',
			'entries'       => 'alkamy_types_entries',
			'relations'     => 'alkamy_types_relations',
		);
	}

	/**
	 * Resolve full prefixed table name for a logical entity key.
	 *
	 * @param string $key Logical key from table_suffixes().
	 * @return string
	 */
	public static function table_name( string $key ): string {
		global $wpdb;
		$suffixes = self::table_suffixes();
		if ( ! isset( $suffixes[ $key ] ) ) {
			return '';
		}
		return $wpdb->prefix . $suffixes[ $key ];
	}

	/**
	 * Run installer when DB version is missing or outdated.
	 *
	 * @return void
	 */
	public static function maybe_upgrade(): void {
		$current = (string) get_option( self::DB_VERSION_OPTION, '' );
		if ( ALKAMY_CUSTOM_TYPES_DB_VERSION !== $current ) {
			self::install();
		} else {
			Capabilities::grant_to_admin();
		}
	}

	/**
	 * Create or update all custom tables via dbDelta().
	 *
	 * @return void
	 */
	public static function install(): void {
		global $wpdb;

		if ( ! function_exists( 'dbDelta' ) && defined( 'ABSPATH' ) ) {
			require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		}

		$charset_collate = $wpdb->get_charset_collate();
		$sql             = self::get_schema_sql( $wpdb->prefix, $charset_collate );

		if ( function_exists( 'dbDelta' ) ) {
			foreach ( $sql as $statement ) {
				dbDelta( $statement );
			}
		}

		Capabilities::grant_to_admin();
		update_option( self::DB_VERSION_OPTION, ALKAMY_CUSTOM_TYPES_DB_VERSION, false );
	}

	/**
	 * Return dbDelta-compliant CREATE TABLE DDL statements.
	 *
	 * @param string $prefix          Table prefix.
	 * @param string $charset_collate Charset/collation clause.
	 * @return array<string, string>
	 */
	public static function get_schema_sql( string $prefix, string $charset_collate ): array {
		return array(
			'post_types'    => "CREATE TABLE {$prefix}alkamy_types_post_types (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(20) NOT NULL,
				singular_label VARCHAR(120) NOT NULL DEFAULT '',
				plural_label VARCHAR(120) NOT NULL DEFAULT '',
				description TEXT NOT NULL,
				status VARCHAR(16) NOT NULL DEFAULT 'active',
				menu_icon VARCHAR(120) NOT NULL DEFAULT 'dashicons-admin-post',
				menu_position SMALLINT UNSIGNED NOT NULL DEFAULT 25,
				is_public TINYINT(1) NOT NULL DEFAULT 1,
				show_in_rest TINYINT(1) NOT NULL DEFAULT 1,
				has_archive TINYINT(1) NOT NULL DEFAULT 1,
				hierarchical TINYINT(1) NOT NULL DEFAULT 0,
				supports_json LONGTEXT NOT NULL,
				taxonomies_json LONGTEXT NOT NULL,
				labels_json LONGTEXT NOT NULL,
				rewrite_json LONGTEXT NOT NULL,
				args_json LONGTEXT NOT NULL,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY status_updated (status,updated_gmt)
			) {$charset_collate};",

			'taxonomies'    => "CREATE TABLE {$prefix}alkamy_types_taxonomies (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(32) NOT NULL,
				singular_label VARCHAR(120) NOT NULL DEFAULT '',
				plural_label VARCHAR(120) NOT NULL DEFAULT '',
				description TEXT NOT NULL,
				status VARCHAR(16) NOT NULL DEFAULT 'active',
				object_types_json LONGTEXT NOT NULL,
				is_public TINYINT(1) NOT NULL DEFAULT 1,
				show_in_rest TINYINT(1) NOT NULL DEFAULT 1,
				hierarchical TINYINT(1) NOT NULL DEFAULT 1,
				show_admin_column TINYINT(1) NOT NULL DEFAULT 1,
				labels_json LONGTEXT NOT NULL,
				rewrite_json LONGTEXT NOT NULL,
				args_json LONGTEXT NOT NULL,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY status_updated (status,updated_gmt)
			) {$charset_collate};",

			'field_groups'  => "CREATE TABLE {$prefix}alkamy_types_field_groups (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(64) NOT NULL,
				title VARCHAR(191) NOT NULL DEFAULT '',
				description TEXT NOT NULL,
				status VARCHAR(16) NOT NULL DEFAULT 'active',
				position VARCHAR(32) NOT NULL DEFAULT 'normal',
				priority VARCHAR(16) NOT NULL DEFAULT 'high',
				location_rules_json LONGTEXT NOT NULL,
				fields_json LONGTEXT NOT NULL,
				settings_json LONGTEXT NOT NULL,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY status_updated (status,updated_gmt)
			) {$charset_collate};",

			'options_pages' => "CREATE TABLE {$prefix}alkamy_types_options_pages (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(64) NOT NULL,
				page_title VARCHAR(191) NOT NULL DEFAULT '',
				menu_title VARCHAR(120) NOT NULL DEFAULT '',
				parent_slug VARCHAR(120) NOT NULL DEFAULT '',
				capability VARCHAR(64) NOT NULL DEFAULT 'manage_options',
				menu_icon VARCHAR(120) NOT NULL DEFAULT 'dashicons-admin-generic',
				menu_position SMALLINT UNSIGNED NOT NULL DEFAULT 80,
				status VARCHAR(16) NOT NULL DEFAULT 'active',
				values_json LONGTEXT NOT NULL,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY status_updated (status,updated_gmt)
			) {$charset_collate};",

			'tables'        => "CREATE TABLE {$prefix}alkamy_types_tables (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(32) NOT NULL,
				singular_label VARCHAR(120) NOT NULL DEFAULT '',
				plural_label VARCHAR(120) NOT NULL DEFAULT '',
				description TEXT NOT NULL,
				table_name VARCHAR(64) NOT NULL DEFAULT '',
				status VARCHAR(16) NOT NULL DEFAULT 'active',
				schema_version INT UNSIGNED NOT NULL DEFAULT 1,
				columns_json LONGTEXT NOT NULL,
				indexes_json LONGTEXT NOT NULL,
				settings_json LONGTEXT NOT NULL,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY status_updated (status,updated_gmt)
			) {$charset_collate};",

			'views'         => "CREATE TABLE {$prefix}alkamy_types_views (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(64) NOT NULL,
				title VARCHAR(191) NOT NULL DEFAULT '',
				target_kind VARCHAR(32) NOT NULL DEFAULT 'post_type',
				target_slug VARCHAR(64) NOT NULL DEFAULT '',
				is_default TINYINT(1) NOT NULL DEFAULT 0,
				layout_type VARCHAR(16) NOT NULL DEFAULT 'table',
				view_config_json LONGTEXT NOT NULL,
				columns_json LONGTEXT NOT NULL,
				filters_json LONGTEXT NOT NULL,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY target_lookup (target_kind,target_slug,is_default)
			) {$charset_collate};",

			'forms'         => "CREATE TABLE {$prefix}alkamy_types_forms (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				slug VARCHAR(64) NOT NULL,
				title VARCHAR(191) NOT NULL DEFAULT '',
				description TEXT NOT NULL,
				status VARCHAR(16) NOT NULL DEFAULT 'active',
				action_type VARCHAR(32) NOT NULL DEFAULT 'entry',
				target_slug VARCHAR(64) NOT NULL DEFAULT '',
				field_group_ids_json LONGTEXT NOT NULL,
				restrictions_json LONGTEXT NOT NULL,
				notifications_json LONGTEXT NOT NULL,
				settings_json LONGTEXT NOT NULL,
				submission_count BIGINT UNSIGNED NOT NULL DEFAULT 0,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				UNIQUE KEY slug (slug),
				KEY status_action (status,action_type)
			) {$charset_collate};",

			'entries'       => "CREATE TABLE {$prefix}alkamy_types_entries (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				form_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
				form_slug VARCHAR(64) NOT NULL DEFAULT '',
				status VARCHAR(16) NOT NULL DEFAULT 'new',
				user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
				object_type VARCHAR(32) NOT NULL DEFAULT '',
				object_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
				payload_json LONGTEXT NOT NULL,
				meta_json LONGTEXT NOT NULL,
				ip_hash CHAR(64) NOT NULL DEFAULT '',
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				KEY form_status_created (form_id,status,created_gmt),
				KEY form_slug_created (form_slug,created_gmt),
				KEY user_created (user_id,created_gmt)
			) {$charset_collate};",

			'relations'     => "CREATE TABLE {$prefix}alkamy_types_relations (
				id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
				field_key VARCHAR(64) NOT NULL DEFAULT '',
				source_type VARCHAR(32) NOT NULL DEFAULT 'post',
				source_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
				target_type VARCHAR(32) NOT NULL DEFAULT 'post',
				target_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
				sort_order INT UNSIGNED NOT NULL DEFAULT 0,
				created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00',
				PRIMARY KEY  (id),
				KEY source_lookup (field_key,source_type,source_id,sort_order),
				KEY target_lookup (field_key,target_type,target_id)
			) {$charset_collate};",
		);
	}
}
