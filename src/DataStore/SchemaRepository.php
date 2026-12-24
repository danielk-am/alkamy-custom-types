<?php
/**
 * HPOS-style DataStore and indexed Query repository for Alkamy Custom Types schema tables.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\DataStore;

use Alkamy\CustomTypes\Cache\CacheManager;
use Alkamy\CustomTypes\Database\SchemaManager;

/**
 * Provides typed CRUD, allowlisted indexed queries, lifecycle hooks, and caching
 * across all Alkamy Custom Types schema tables.
 */
final class SchemaRepository {
	/**
	 * Schema metadata per entity table: columns, json columns, int columns, searchable columns, sortable columns.
	 *
	 * @var array<string, array{
	 *     columns: array<int, string>,
	 *     json: array<int, string>,
	 *     ints: array<int, string>,
	 *     search: array<int, string>,
	 *     sortable: array<int, string>,
	 *     slug_col: string,
	 *     status_col: string
	 * }>
	 */
	private const SCHEMAS = array(
		'post_types'    => array(
			'columns'    => array( 'slug', 'singular_label', 'plural_label', 'description', 'status', 'menu_icon', 'menu_position', 'is_public', 'show_in_rest', 'has_archive', 'hierarchical', 'supports_json', 'taxonomies_json', 'labels_json', 'rewrite_json', 'args_json' ),
			'json'       => array( 'supports_json', 'taxonomies_json', 'labels_json', 'rewrite_json', 'args_json' ),
			'ints'       => array( 'menu_position', 'is_public', 'show_in_rest', 'has_archive', 'hierarchical' ),
			'search'     => array( 'slug', 'singular_label', 'plural_label', 'description' ),
			'sortable'   => array( 'id', 'slug', 'plural_label', 'status', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => 'status',
		),
		'taxonomies'    => array(
			'columns'    => array( 'slug', 'singular_label', 'plural_label', 'description', 'status', 'object_types_json', 'is_public', 'show_in_rest', 'hierarchical', 'show_admin_column', 'labels_json', 'rewrite_json', 'args_json' ),
			'json'       => array( 'object_types_json', 'labels_json', 'rewrite_json', 'args_json' ),
			'ints'       => array( 'is_public', 'show_in_rest', 'hierarchical', 'show_admin_column' ),
			'search'     => array( 'slug', 'singular_label', 'plural_label', 'description' ),
			'sortable'   => array( 'id', 'slug', 'plural_label', 'status', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => 'status',
		),
		'field_groups'  => array(
			'columns'    => array( 'slug', 'title', 'description', 'status', 'position', 'priority', 'location_rules_json', 'fields_json', 'settings_json' ),
			'json'       => array( 'location_rules_json', 'fields_json', 'settings_json' ),
			'ints'       => array(),
			'search'     => array( 'slug', 'title', 'description' ),
			'sortable'   => array( 'id', 'slug', 'title', 'status', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => 'status',
		),
		'options_pages' => array(
			'columns'    => array( 'slug', 'page_title', 'menu_title', 'parent_slug', 'capability', 'menu_icon', 'menu_position', 'status', 'values_json' ),
			'json'       => array( 'values_json' ),
			'ints'       => array( 'menu_position' ),
			'search'     => array( 'slug', 'page_title', 'menu_title' ),
			'sortable'   => array( 'id', 'slug', 'page_title', 'status', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => 'status',
		),
		'tables'        => array(
			'columns'    => array( 'slug', 'singular_label', 'plural_label', 'description', 'table_name', 'status', 'schema_version', 'columns_json', 'indexes_json', 'settings_json' ),
			'json'       => array( 'columns_json', 'indexes_json', 'settings_json' ),
			'ints'       => array( 'schema_version' ),
			'search'     => array( 'slug', 'singular_label', 'plural_label', 'table_name', 'description' ),
			'sortable'   => array( 'id', 'slug', 'plural_label', 'status', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => 'status',
		),
		'views'         => array(
			'columns'    => array( 'slug', 'title', 'target_kind', 'target_slug', 'is_default', 'layout_type', 'view_config_json', 'columns_json', 'filters_json' ),
			'json'       => array( 'view_config_json', 'columns_json', 'filters_json' ),
			'ints'       => array( 'is_default' ),
			'search'     => array( 'slug', 'title', 'target_slug' ),
			'sortable'   => array( 'id', 'slug', 'title', 'target_kind', 'target_slug', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => '',
		),
		'forms'         => array(
			'columns'    => array( 'slug', 'title', 'description', 'status', 'action_type', 'target_slug', 'field_group_ids_json', 'restrictions_json', 'notifications_json', 'settings_json', 'submission_count' ),
			'json'       => array( 'field_group_ids_json', 'restrictions_json', 'notifications_json', 'settings_json' ),
			'ints'       => array( 'submission_count' ),
			'search'     => array( 'slug', 'title', 'description', 'target_slug' ),
			'sortable'   => array( 'id', 'slug', 'title', 'status', 'action_type', 'submission_count', 'updated_gmt', 'created_gmt' ),
			'slug_col'   => 'slug',
			'status_col' => 'status',
		),
		'entries'       => array(
			'columns'    => array( 'form_id', 'form_slug', 'status', 'user_id', 'object_type', 'object_id', 'payload_json', 'meta_json', 'ip_hash' ),
			'json'       => array( 'payload_json', 'meta_json' ),
			'ints'       => array( 'form_id', 'user_id', 'object_id' ),
			'search'     => array( 'form_slug', 'payload_json' ),
			'sortable'   => array( 'id', 'form_id', 'form_slug', 'status', 'created_gmt', 'updated_gmt' ),
			'slug_col'   => '',
			'status_col' => 'status',
		),
	);

	/**
	 * Query rows from a schema table with pagination, search, filters, and object caching.
	 *
	 * @param string               $entity Entity key (post_types, taxonomies, etc.).
	 * @param array<string, mixed> $args   Query args: search, status, target_kind, target_slug, form_id, form_slug, orderby, order, page, per_page.
	 * @return array{items: array<int, array<string, mixed>>, total: int, total_pages: int}
	 */
	public function query( string $entity, array $args = array() ): array {
		if ( ! isset( self::SCHEMAS[ $entity ] ) ) {
			return array(
				'items'       => array(),
				'total'       => 0,
				'total_pages' => 0,
			);
		}

		$schema   = self::SCHEMAS[ $entity ];
		$table    = SchemaManager::table_name( $entity );
		$page     = max( 1, (int) ( $args['page'] ?? 1 ) );
		$per_page = min( 100, max( 1, (int) ( $args['per_page'] ?? 20 ) ) );
		$orderby  = (string) ( $args['orderby'] ?? 'updated_gmt' );
		if ( ! in_array( $orderby, $schema['sortable'], true ) ) {
			$orderby = 'id';
		}
		$order = strtoupper( (string) ( $args['order'] ?? 'DESC' ) );
		$order = ( 'ASC' === $order ) ? 'ASC' : 'DESC';

		$cache_key = md5( (string) wp_json_encode( array( $entity, $args, $page, $per_page, $orderby, $order ) ) );
		$cached    = CacheManager::get( "query:{$cache_key}", $entity );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;

		$where  = array();
		$params = array();

		if ( '' !== $schema['status_col'] && ! empty( $args['status'] ) && 'all' !== $args['status'] ) {
			$where[]  = "{$schema['status_col']} = %s";
			$params[] = sanitize_key( (string) $args['status'] );
		}

		if ( 'views' === $entity ) {
			if ( ! empty( $args['target_kind'] ) ) {
				$where[]  = 'target_kind = %s';
				$params[] = sanitize_key( (string) $args['target_kind'] );
			}
			if ( ! empty( $args['target_slug'] ) ) {
				$where[]  = 'target_slug = %s';
				$params[] = sanitize_key( (string) $args['target_slug'] );
			}
		}

		if ( 'entries' === $entity ) {
			if ( ! empty( $args['form_id'] ) ) {
				$where[]  = 'form_id = %d';
				$params[] = (int) $args['form_id'];
			}
			if ( ! empty( $args['form_slug'] ) ) {
				$where[]  = 'form_slug = %s';
				$params[] = sanitize_key( (string) $args['form_slug'] );
			}
		}

		if ( ! empty( $args['search'] ) ) {
			$like       = '%' . $wpdb->esc_like( sanitize_text_field( (string) $args['search'] ) ) . '%';
			$or_clauses = array();
			foreach ( $schema['search'] as $col ) {
				$or_clauses[] = "{$col} LIKE %s";
				$params[]     = $like;
			}
			$where[] = '(' . implode( ' OR ', $or_clauses ) . ')';
		}

		$where_sql = empty( $where ) ? '1=1' : implode( ' AND ', $where );

		$count_sql = "SELECT COUNT(*) FROM {$table} WHERE {$where_sql}";
		if ( ! empty( $params ) ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared
			$count_sql = $wpdb->prepare( $count_sql, ...$params );
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter
		$total = (int) $wpdb->get_var( $count_sql );

		$offset   = ( $page - 1 ) * $per_page;
		$data_sql = "SELECT * FROM {$table} WHERE {$where_sql} ORDER BY {$orderby} {$order}, id DESC LIMIT %d OFFSET %d";
		$q_params = array_merge( $params, array( $per_page, $offset ) );
		// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared
		$prepared = $wpdb->prepare( $data_sql, ...$q_params );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter
		$rows = $wpdb->get_results( $prepared, ARRAY_A );

		$items = array();
		if ( is_array( $rows ) ) {
			foreach ( $rows as $row ) {
				if ( is_array( $row ) ) {
					$items[] = $this->hydrate_row( $entity, $row );
				}
			}
		}

		$result = array(
			'items'       => $items,
			'total'       => $total,
			'total_pages' => (int) ceil( $total / $per_page ),
		);

		CacheManager::set( "query:{$cache_key}", $result, $entity );

		return $result;
	}

	/**
	 * Fetch all active (or all) items for runtime registration without pagination limits.
	 *
	 * @param string $entity      Entity key.
	 * @param bool   $active_only Whether to filter to status = 'active'.
	 * @return array<int, array<string, mixed>>
	 */
	public function all( string $entity, bool $active_only = true ): array {
		if ( ! isset( self::SCHEMAS[ $entity ] ) ) {
			return array();
		}

		$cache_key = $active_only ? 'all:active' : 'all:any';
		$cached    = CacheManager::get( $cache_key, $entity );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;
		$table  = SchemaManager::table_name( $entity );
		$schema = self::SCHEMAS[ $entity ];

		// Guard against fresh install before tables exist.
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$exists = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) );
		if ( $exists !== $table ) {
			return array();
		}

		if ( $active_only && '' !== $schema['status_col'] ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$rows = $wpdb->get_results( $wpdb->prepare( "SELECT * FROM {$table} WHERE status = %s ORDER BY id ASC", 'active' ), ARRAY_A );
		} else {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$rows = $wpdb->get_results( "SELECT * FROM {$table} ORDER BY id ASC", ARRAY_A );
		}

		$items = array();
		if ( is_array( $rows ) ) {
			foreach ( $rows as $row ) {
				if ( is_array( $row ) ) {
					$items[] = $this->hydrate_row( $entity, $row );
				}
			}
		}

		CacheManager::set( $cache_key, $items, $entity );

		return $items;
	}

	/**
	 * Find one row by primary ID.
	 *
	 * @param string $entity Entity key.
	 * @param int    $id     Row ID.
	 * @return array<string, mixed>|null
	 */
	public function find( string $entity, int $id ): ?array {
		if ( ! isset( self::SCHEMAS[ $entity ] ) || $id <= 0 ) {
			return null;
		}

		$cached = CacheManager::get( "id:{$id}", $entity );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;
		$table = SchemaManager::table_name( $entity );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE id = %d", $id ), ARRAY_A );
		if ( ! is_array( $row ) ) {
			return null;
		}

		$hydrated = $this->hydrate_row( $entity, $row );
		CacheManager::set( "id:{$id}", $hydrated, $entity );
		return $hydrated;
	}

	/**
	 * Find one row by unique slug.
	 *
	 * @param string $entity Entity key.
	 * @param string $slug   Entity slug.
	 * @return array<string, mixed>|null
	 */
	public function find_by_slug( string $entity, string $slug ): ?array {
		if ( ! isset( self::SCHEMAS[ $entity ] ) || '' === self::SCHEMAS[ $entity ]['slug_col'] ) {
			return null;
		}
		$slug = sanitize_key( $slug );
		if ( '' === $slug ) {
			return null;
		}

		$cached = CacheManager::get( "slug:{$slug}", $entity );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;
		$table = SchemaManager::table_name( $entity );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$table} WHERE slug = %s", $slug ), ARRAY_A );
		if ( ! is_array( $row ) ) {
			return null;
		}

		$hydrated = $this->hydrate_row( $entity, $row );
		CacheManager::set( "slug:{$slug}", $hydrated, $entity );
		return $hydrated;
	}

	/**
	 * Insert a new row.
	 *
	 * @param string               $entity Entity key.
	 * @param array<string, mixed> $data   Normalized data array.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function create( string $entity, array $data ) {
		if ( ! isset( self::SCHEMAS[ $entity ] ) ) {
			return new \WP_Error( 'alkamy_invalid_entity', __( 'Unknown entity table.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$schema = self::SCHEMAS[ $entity ];
		if ( '' !== $schema['slug_col'] ) {
			$slug = sanitize_key( (string) ( $data['slug'] ?? '' ) );
			if ( '' === $slug ) {
				return new \WP_Error( 'alkamy_missing_slug', __( 'A valid slug is required.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
			}
			if ( null !== $this->find_by_slug( $entity, $slug ) ) {
				return new \WP_Error( 'alkamy_duplicate_slug', __( 'An item with this slug already exists.', 'alkamy-custom-types' ), array( 'status' => 409 ) );
			}
			$data['slug'] = $slug;
		}

		/**
		 * Fires before an Alkamy Custom Types schema row is created.
		 *
		 * @param string               $entity Entity key.
		 * @param array<string, mixed> $data   Data to insert.
		 */
		do_action( 'alkamy_custom_types_before_create', $entity, $data );

		$now                     = gmdate( 'Y-m-d H:i:s' );
		$prepared                = $this->prepare_write_payload( $entity, $data, true );
		$prepared['created_gmt'] = $now;
		$prepared['updated_gmt'] = $now;

		global $wpdb;
		$table   = SchemaManager::table_name( $entity );
		$formats = $this->column_formats( $entity, array_keys( $prepared ) );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
		$inserted = $wpdb->insert( $table, $prepared, $formats );
		if ( false === $inserted ) {
			return new \WP_Error( 'alkamy_db_insert_failed', __( 'Could not save record.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		$id = (int) $wpdb->insert_id;
		CacheManager::invalidate( $entity );
		$created = $this->find( $entity, $id );

		if ( null === $created ) {
			return new \WP_Error( 'alkamy_db_readback_failed', __( 'Record saved but could not be reloaded.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		/**
		 * Fires after an Alkamy Custom Types schema row is created.
		 *
		 * @param string               $entity  Entity key.
		 * @param array<string, mixed> $created Created row.
		 */
		do_action( 'alkamy_custom_types_after_create', $entity, $created );

		return $created;
	}

	/**
	 * Update an existing row by ID.
	 *
	 * @param string               $entity Entity key.
	 * @param int                  $id     Row ID.
	 * @param array<string, mixed> $data   Partial or full update payload.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function update( string $entity, int $id, array $data ) {
		if ( ! isset( self::SCHEMAS[ $entity ] ) ) {
			return new \WP_Error( 'alkamy_invalid_entity', __( 'Unknown entity table.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$existing = $this->find( $entity, $id );
		if ( null === $existing ) {
			return new \WP_Error( 'alkamy_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$schema = self::SCHEMAS[ $entity ];
		if ( '' !== $schema['slug_col'] && isset( $data['slug'] ) ) {
			$new_slug = sanitize_key( (string) $data['slug'] );
			if ( '' === $new_slug ) {
				return new \WP_Error( 'alkamy_missing_slug', __( 'A valid slug is required.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
			}
			if ( $new_slug !== (string) $existing['slug'] && null !== $this->find_by_slug( $entity, $new_slug ) ) {
				return new \WP_Error( 'alkamy_duplicate_slug', __( 'Another item already uses this slug.', 'alkamy-custom-types' ), array( 'status' => 409 ) );
			}
			$data['slug'] = $new_slug;
		}

		/**
		 * Fires before an Alkamy Custom Types schema row is updated.
		 *
		 * @param string               $entity   Entity key.
		 * @param int                  $id       Row ID.
		 * @param array<string, mixed> $data     Update payload.
		 * @param array<string, mixed> $existing Previous row state.
		 */
		do_action( 'alkamy_custom_types_before_update', $entity, $id, $data, $existing );

		$prepared                = $this->prepare_write_payload( $entity, $data, false );
		$prepared['updated_gmt'] = gmdate( 'Y-m-d H:i:s' );

		global $wpdb;
		$table   = SchemaManager::table_name( $entity );
		$formats = $this->column_formats( $entity, array_keys( $prepared ) );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$updated = $wpdb->update( $table, $prepared, array( 'id' => $id ), $formats, array( '%d' ) );
		if ( false === $updated ) {
			return new \WP_Error( 'alkamy_db_update_failed', __( 'Could not update record.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		CacheManager::invalidate( $entity );
		$fresh = $this->find( $entity, $id );
		if ( null === $fresh ) {
			return new \WP_Error( 'alkamy_db_readback_failed', __( 'Record updated but could not be reloaded.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		/**
		 * Fires after an Alkamy Custom Types schema row is updated.
		 *
		 * @param string               $entity   Entity key.
		 * @param array<string, mixed> $fresh    Updated row.
		 * @param array<string, mixed> $existing Previous row.
		 */
		do_action( 'alkamy_custom_types_after_update', $entity, $fresh, $existing );

		return $fresh;
	}

	/**
	 * Delete a row by ID.
	 *
	 * @param string $entity Entity key.
	 * @param int    $id     Row ID.
	 * @return bool|\WP_Error
	 */
	public function delete( string $entity, int $id ) {
		if ( ! isset( self::SCHEMAS[ $entity ] ) ) {
			return new \WP_Error( 'alkamy_invalid_entity', __( 'Unknown entity table.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$existing = $this->find( $entity, $id );
		if ( null === $existing ) {
			return new \WP_Error( 'alkamy_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		/**
		 * Fires before an Alkamy Custom Types schema row is deleted.
		 *
		 * @param string               $entity   Entity key.
		 * @param array<string, mixed> $existing Row being deleted.
		 */
		do_action( 'alkamy_custom_types_before_delete', $entity, $existing );

		global $wpdb;
		$table = SchemaManager::table_name( $entity );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$deleted = $wpdb->delete( $table, array( 'id' => $id ), array( '%d' ) );
		if ( false === $deleted ) {
			return new \WP_Error( 'alkamy_db_delete_failed', __( 'Could not delete record.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		CacheManager::invalidate( $entity );

		/**
		 * Fires after an Alkamy Custom Types schema row is deleted.
		 *
		 * @param string               $entity   Entity key.
		 * @param array<string, mixed> $existing Deleted row.
		 */
		do_action( 'alkamy_custom_types_after_delete', $entity, $existing );

		return true;
	}

	/**
	 * Increment submission_count on a form row atomically.
	 *
	 * @param int $form_id Form row ID.
	 * @return void
	 */
	public function increment_form_submissions( int $form_id ): void {
		global $wpdb;
		$table = SchemaManager::table_name( 'forms' );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
		$wpdb->query( $wpdb->prepare( "UPDATE {$table} SET submission_count = submission_count + 1, updated_gmt = %s WHERE id = %d", gmdate( 'Y-m-d H:i:s' ), $form_id ) );
		CacheManager::invalidate( 'forms' );
	}

	/**
	 * Return row counts per schema table for Overview cards.
	 *
	 * @return array<string, int>
	 */
	public function counts(): array {
		$cached = CacheManager::get( 'overview:counts', 'global' );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;
		$counts = array();
		foreach ( array_keys( self::SCHEMAS ) as $entity ) {
			$table = SchemaManager::table_name( $entity );
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
			$exists = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table ) );
			if ( $exists !== $table ) {
				$counts[ $entity ] = 0;
				continue;
			}
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.InterpolatedNotPrepared
			$counts[ $entity ] = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$table}" );
		}

		CacheManager::set( 'overview:counts', $counts, 'global', 120 );
		return $counts;
	}

	/**
	 * Convert a raw DB row into an API-ready associative array with decoded JSON and typed ints.
	 *
	 * @param string               $entity Entity key.
	 * @param array<string, mixed> $row    Raw DB row.
	 * @return array<string, mixed>
	 */
	private function hydrate_row( string $entity, array $row ): array {
		$schema = self::SCHEMAS[ $entity ];
		$out    = array(
			'id'          => (int) ( $row['id'] ?? 0 ),
			'created_gmt' => (string) ( $row['created_gmt'] ?? '' ),
			'updated_gmt' => (string) ( $row['updated_gmt'] ?? '' ),
		);

		foreach ( $schema['columns'] as $col ) {
			if ( in_array( $col, $schema['json'], true ) ) {
				$decoded      = json_decode( (string) ( $row[ $col ] ?? '' ), true );
				$prop         = substr( $col, 0, -5 ); // Strip _json suffix for clean API property names.
				$out[ $prop ] = is_array( $decoded ) ? $decoded : array();
			} elseif ( in_array( $col, $schema['ints'], true ) ) {
				$out[ $col ] = (int) ( $row[ $col ] ?? 0 );
			} else {
				$out[ $col ] = (string) ( $row[ $col ] ?? '' );
			}
		}

		return $out;
	}

	/**
	 * Normalize incoming API/service data into DB column values.
	 *
	 * @param string               $entity    Entity key.
	 * @param array<string, mixed> $data      Input payload (accepts either clean prop or *_json).
	 * @param bool                 $is_create Whether to fill defaults for missing columns.
	 * @return array<string, int|string>
	 */
	private function prepare_write_payload( string $entity, array $data, bool $is_create ): array {
		$schema = self::SCHEMAS[ $entity ];
		$out    = array();

		foreach ( $schema['columns'] as $col ) {
			$is_json = in_array( $col, $schema['json'], true );
			$prop    = $is_json ? substr( $col, 0, -5 ) : $col;

			$has_value = array_key_exists( $prop, $data ) || array_key_exists( $col, $data );
			if ( ! $has_value && ! $is_create ) {
				continue;
			}

			$raw = array_key_exists( $prop, $data ) ? $data[ $prop ] : ( $data[ $col ] ?? null );

			if ( $is_json ) {
				if ( is_string( $raw ) ) {
					$decoded = json_decode( $raw, true );
					$raw     = is_array( $decoded ) ? $decoded : array();
				}
				$out[ $col ] = (string) wp_json_encode( is_array( $raw ) ? $raw : array() );
			} elseif ( in_array( $col, $schema['ints'], true ) ) {
				$out[ $col ] = (int) ( is_bool( $raw ) ? ( $raw ? 1 : 0 ) : ( $raw ?? 0 ) );
			} elseif ( 'description' === $col ) {
				$out[ $col ] = sanitize_textarea_field( (string) ( $raw ?? '' ) );
			} elseif ( in_array( $col, array( 'slug', 'status', 'target_kind', 'target_slug', 'layout_type', 'action_type', 'position', 'priority', 'form_slug', 'object_type' ), true ) ) {
				$out[ $col ] = sanitize_key( (string) ( $raw ?? $this->default_value( $entity, $col ) ) );
			} elseif ( 'table_name' === $col ) {
				$out[ $col ] = preg_replace( '/[^a-zA-Z0-9_]/', '', (string) ( $raw ?? '' ) ) ?? '';
			} else {
				$out[ $col ] = sanitize_text_field( (string) ( $raw ?? $this->default_value( $entity, $col ) ) );
			}
		}

		return $out;
	}

	/**
	 * Provide default scalar values on create when omitted.
	 *
	 * @param string $entity Entity key.
	 * @param string $col    Column name.
	 * @return string
	 */
	private function default_value( string $entity, string $col ): string {
		if ( 'status' === $col ) {
			return 'entries' === $entity ? 'new' : 'active';
		}
		if ( 'menu_icon' === $col ) {
			return 'options_pages' === $entity ? 'dashicons-admin-generic' : 'dashicons-admin-post';
		}
		if ( 'capability' === $col ) {
			return 'manage_options';
		}
		if ( 'position' === $col ) {
			return 'normal';
		}
		if ( 'priority' === $col ) {
			return 'high';
		}
		if ( 'layout_type' === $col ) {
			return 'table';
		}
		if ( 'target_kind' === $col ) {
			return 'post_type';
		}
		if ( 'action_type' === $col ) {
			return 'entry';
		}
		return '';
	}

	/**
	 * Build wpdb format array matching column order.
	 *
	 * @param string             $entity Entity key.
	 * @param array<int, string> $cols   Column names.
	 * @return array<int, string>
	 */
	private function column_formats( string $entity, array $cols ): array {
		$ints    = self::SCHEMAS[ $entity ]['ints'];
		$formats = array();
		foreach ( $cols as $col ) {
			$formats[] = in_array( $col, $ints, true ) ? '%d' : '%s';
		}
		return $formats;
	}
}
