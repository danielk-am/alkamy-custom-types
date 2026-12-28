<?php
/**
 * Uninstall routine for Alkamy Custom Types.
 *
 * Only drops custom tables and removes options when the administrator
 * has explicitly enabled delete_data_on_uninstall in Tools & Settings.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

$alkamy_custom_types_settings = get_option( 'alkamy_custom_types_settings', array() );
if ( ! is_array( $alkamy_custom_types_settings ) || empty( $alkamy_custom_types_settings['delete_data_on_uninstall'] ) ) {
	return;
}

global $wpdb;

// Drop any user-defined custom entity tables recorded in alkamy_types_tables.
$alkamy_custom_types_registry = $wpdb->prefix . 'alkamy_types_tables';
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
$alkamy_custom_types_exists = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $alkamy_custom_types_registry ) );
if ( $alkamy_custom_types_exists === $alkamy_custom_types_registry ) {
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
	$alkamy_custom_types_entity_tables = $wpdb->get_col( $wpdb->prepare( 'SELECT table_name FROM %i', $alkamy_custom_types_registry ) );
	if ( is_array( $alkamy_custom_types_entity_tables ) ) {
		foreach ( $alkamy_custom_types_entity_tables as $alkamy_custom_types_entity_table ) {
			$alkamy_custom_types_clean = preg_replace( '/[^a-zA-Z0-9_]/', '', (string) $alkamy_custom_types_entity_table );
			if ( '' !== $alkamy_custom_types_clean && 0 === strpos( $alkamy_custom_types_clean, $wpdb->prefix . 'alkamy_entity_' ) ) {
				// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange
				$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $alkamy_custom_types_clean ) );
			}
		}
	}
}

// Note: Legacy alkamy_types_forms and alkamy_types_entries tables are intentionally preserved
// so standalone Alkamy Forms can migrate any legacy v1.x data safely.
$alkamy_custom_types_tables = array(
	'alkamy_types_relations',
	'alkamy_types_views',
	'alkamy_types_tables',
	'alkamy_types_options_pages',
	'alkamy_types_field_groups',
	'alkamy_types_taxonomies',
	'alkamy_types_post_types',
);

foreach ( $alkamy_custom_types_tables as $alkamy_custom_types_suffix ) {
	$alkamy_custom_types_table = $wpdb->prefix . $alkamy_custom_types_suffix;
	// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.DirectDatabaseQuery.SchemaChange
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $alkamy_custom_types_table ) );
}

delete_option( 'alkamy_custom_types_db_version' );
delete_option( 'alkamy_custom_types_settings' );
delete_option( 'alkamy_custom_types_flush_rewrite' );

// Remove custom capabilities from Administrator role.
$alkamy_custom_types_admin = get_role( 'administrator' );
if ( $alkamy_custom_types_admin ) {
	$alkamy_custom_types_caps = array(
		'read_alkamy_custom_types',
		'edit_alkamy_custom_types',
		'delete_alkamy_custom_types',
		'manage_alkamy_custom_types',
		'manage_alkamy_custom_tables',
	);
	foreach ( $alkamy_custom_types_caps as $alkamy_custom_types_cap ) {
		$alkamy_custom_types_admin->remove_cap( $alkamy_custom_types_cap );
	}
}
