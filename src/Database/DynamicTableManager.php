<?php
/**
 * Dynamic HPOS Custom Database Table provisioner and record CRUD/Query engine.
 *
 * Allows administrators to define typed custom entity tables in the WPDS UI,
 * provisions real InnoDB tables (`{$wpdb->prefix}alkamy_entity_<slug>`) via dbDelta(),
 * and serves indexed DataViews queries, CRUD operations, and CSV/JSON exports.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Database;

use Alkamy\CustomTypes\Cache\CacheManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;

/**
 * Provisions and queries user-defined HPOS-style custom entity tables.
 */
final class DynamicTableManager {
	/**
	 * Prefix applied to all user-defined entity tables (plain English, <= 48 chars with 32-char slug).
	 */
	public const ENTITY_TABLE_PREFIX = 'alkamy_entity_';

	/**
	 * Supported column types mapped to MySQL DDL definitions.
	 *
	 * @var array<string, string>
	 */
	public const COLUMN_TYPES = array(
		'string'   => "VARCHAR(255) NOT NULL DEFAULT ''",
		'text'     => 'LONGTEXT NOT NULL',
		'integer'  => 'BIGINT NOT NULL DEFAULT 0',
		'decimal'  => 'DECIMAL(18,4) NOT NULL DEFAULT 0.0000',
		'boolean'  => 'TINYINT(1) NOT NULL DEFAULT 0',
		'date'     => 'DATE DEFAULT NULL',
		'datetime' => 'DATETIME DEFAULT NULL',
		'enum'     => "VARCHAR(64) NOT NULL DEFAULT ''",
		'json'     => 'LONGTEXT NOT NULL',
	);

	/**
	 * Reserved column names managed automatically on every entity table.
	 *
	 * @var array<int, string>
	 */
	private const RESERVED_COLUMNS = array(
		'id',
		'status',
		'author_id',
		'created_gmt',
		'updated_gmt',
	);

	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository $repository Schema repository.
	 */
	public function __construct( SchemaRepository $repository ) {
		$this->repository = $repository;
	}

	/**
	 * Compute the full prefixed MySQL table name for a custom entity slug.
	 *
	 * @param string $slug Entity slug.
	 * @return string
	 */
	public function resolve_table_name( string $slug ): string {
		global $wpdb;
		$clean = $this->sanitize_identifier( $slug, 32 );
		if ( '' === $clean ) {
			return '';
		}
		return $wpdb->prefix . self::ENTITY_TABLE_PREFIX . $clean;
	}

	/**
	 * Sanitize a SQL table or column identifier strictly to lowercase snake_case.
	 *
	 * @param string $raw        Raw identifier.
	 * @param int    $max_length Maximum allowed length.
	 * @return string
	 */
	public function sanitize_identifier( string $raw, int $max_length = 40 ): string {
		$slug = strtolower( preg_replace( '/[^a-zA-Z0-9_]+/', '_', $raw ) ?? '' );
		$slug = trim( preg_replace( '/_+/', '_', $slug ) ?? '', '_' );
		if ( '' !== $slug && ctype_digit( $slug[0] ) ) {
			$slug = 'f_' . $slug;
		}
		return substr( $slug, 0, $max_length );
	}

	/**
	 * Validate and normalize column definitions for a custom entity table.
	 *
	 * @param array<int, mixed> $columns Raw column list.
	 * @return array<int, array<string, mixed>>
	 */
	public function normalize_columns( array $columns ): array {
		$normalized = array();
		$seen       = array();

		foreach ( $columns as $col ) {
			if ( ! is_array( $col ) ) {
				continue;
			}
			$name = $this->sanitize_identifier( (string) ( $col['name'] ?? '' ), 48 );
			if ( '' === $name || in_array( $name, self::RESERVED_COLUMNS, true ) || isset( $seen[ $name ] ) ) {
				continue;
			}
			$type = sanitize_key( (string) ( $col['type'] ?? 'string' ) );
			if ( ! isset( self::COLUMN_TYPES[ $type ] ) ) {
				$type = 'string';
			}
			$seen[ $name ] = true;
			$choices       = array();
			if ( ! empty( $col['choices'] ) && is_array( $col['choices'] ) ) {
				foreach ( $col['choices'] as $choice ) {
					$label = sanitize_text_field( (string) $choice );
					if ( '' !== $label ) {
						$choices[] = $label;
					}
				}
			}

			$normalized[] = array(
				'name'          => $name,
				'label'         => sanitize_text_field( (string) ( $col['label'] ?? ucwords( str_replace( '_', ' ', $name ) ) ) ),
				'type'          => $type,
				'required'      => ! empty( $col['required'] ),
				'indexed'       => ! empty( $col['indexed'] ) && ! in_array( $type, array( 'text', 'json' ), true ),
				'unique'        => ! empty( $col['unique'] ) && ! in_array( $type, array( 'text', 'json', 'boolean' ), true ),
				'show_in_view'  => array_key_exists( 'show_in_view', $col ) ? (bool) $col['show_in_view'] : true,
				'default_value' => sanitize_text_field( (string) ( $col['default_value'] ?? '' ) ),
				'choices'       => $choices,
			);
		}

		return $normalized;
	}

	/**
	 * Build a dbDelta-safe CREATE TABLE statement for a custom entity schema.
	 *
	 * @param array<string, mixed> $table_def       Table definition row.
	 * @param string               $charset_collate MySQL charset/collation.
	 * @return string|\WP_Error
	 */
	public function build_ddl( array $table_def, string $charset_collate ) {
		$slug       = $this->sanitize_identifier( (string) ( $table_def['slug'] ?? '' ), 32 );
		$table_name = $this->resolve_table_name( $slug );
		if ( '' === $table_name ) {
			return new \WP_Error( 'alkamy_invalid_table_slug', __( 'Invalid custom table slug.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$columns = $this->normalize_columns( is_array( $table_def['columns'] ?? null ) ? $table_def['columns'] : array() );

		$lines   = array();
		$lines[] = 'id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT';
		$lines[] = "status VARCHAR(24) NOT NULL DEFAULT 'active'";
		$lines[] = 'author_id BIGINT UNSIGNED NOT NULL DEFAULT 0';

		$index_lines = array(
			'PRIMARY KEY  (id)',
			'KEY status_created (status,created_gmt)',
			'KEY author_status (author_id,status)',
		);

		foreach ( $columns as $col ) {
			$sql_type = self::COLUMN_TYPES[ $col['type'] ];
			$lines[]  = "{$col['name']} {$sql_type}";
			if ( ! empty( $col['unique'] ) ) {
				$index_col     = ( 'string' === $col['type'] ) ? "{$col['name']}(191)" : $col['name'];
				$index_lines[] = "UNIQUE KEY uniq_{$col['name']} ({$index_col})";
			} elseif ( ! empty( $col['indexed'] ) ) {
				$index_col     = ( 'string' === $col['type'] ) ? "{$col['name']}(191)" : $col['name'];
				$index_lines[] = "KEY idx_{$col['name']} ({$index_col})";
			}
		}

		$lines[] = "created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00'";
		$lines[] = "updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00'";

		$body = implode( ",\n\t", array_merge( $lines, $index_lines ) );

		return "CREATE TABLE {$table_name} (\n\t{$body}\n) {$charset_collate};";
	}

	/**
	 * Provision or migrate a custom entity table in MySQL via dbDelta().
	 *
	 * @param array<string, mixed> $table_def Table definition row.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function provision( array $table_def ) {
		global $wpdb;

		if ( ! function_exists( 'dbDelta' ) && defined( 'ABSPATH' ) ) {
			require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		}

		$ddl = $this->build_ddl( $table_def, $wpdb->get_charset_collate() );
		if ( is_wp_error( $ddl ) ) {
			return $ddl;
		}

		if ( function_exists( 'dbDelta' ) ) {
			dbDelta( $ddl );
		}

		$table_name = $this->resolve_table_name( (string) ( $table_def['slug'] ?? '' ) );
		CacheManager::invalidate( 'entity:' . (string) ( $table_def['slug'] ?? '' ) );

		return array(
			'table_name'  => $table_name,
			'provisioned' => $this->table_exists( $table_name ),
			'ddl'         => $ddl,
		);
	}

	/**
	 * Check whether a provisioned custom entity table currently exists in MySQL.
	 *
	 * @param string $table_name Full table name.
	 * @return bool
	 */
	public function table_exists( string $table_name ): bool {
		global $wpdb;
		if ( '' === $table_name || 0 !== strpos( $table_name, $wpdb->prefix . self::ENTITY_TABLE_PREFIX ) ) {
			return false;
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		return $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $table_name ) ) === $table_name;
	}

	/**
	 * Return row count for a provisioned entity table.
	 *
	 * @param string $slug Entity slug.
	 * @return int
	 */
	public function count_records( string $slug ): int {
		$table_name = $this->resolve_table_name( $slug );
		if ( ! $this->table_exists( $table_name ) ) {
			return 0;
		}
		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		return (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $table_name ) );
	}

	/**
	 * Query rows from a user-defined custom entity table with allowlisted sorting, filtering, and pagination.
	 *
	 * @param string               $slug Custom table slug.
	 * @param array<string, mixed> $args Query args: search, status, filters, orderby, order, page, per_page.
	 * @return array{items: array<int, array<string, mixed>>, total: int, total_pages: int}|\WP_Error
	 */
	public function query_records( string $slug, array $args = array() ) {
		$table_def = $this->repository->find_by_slug( 'tables', $slug );
		if ( null === $table_def ) {
			return new \WP_Error( 'alkamy_table_not_found', __( 'Custom table definition not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$table_name = $this->resolve_table_name( $slug );
		if ( ! $this->table_exists( $table_name ) ) {
			$this->provision( $table_def );
		}

		$columns    = $this->normalize_columns( is_array( $table_def['columns'] ?? null ) ? $table_def['columns'] : array() );
		$col_map    = array();
		$searchable = array( 'status' );
		$sortable   = array( 'id', 'status', 'author_id', 'created_gmt', 'updated_gmt' );
		foreach ( $columns as $col ) {
			$col_map[ $col['name'] ] = $col;
			if ( in_array( $col['type'], array( 'string', 'text', 'enum' ), true ) ) {
				$searchable[] = $col['name'];
			}
			if ( ! in_array( $col['type'], array( 'text', 'json' ), true ) ) {
				$sortable[] = $col['name'];
			}
		}

		$page        = max( 1, (int) ( $args['page'] ?? 1 ) );
		$per_page    = min( 100, max( 1, (int) ( $args['per_page'] ?? 20 ) ) );
		$raw_orderby = (string) ( $args['orderby'] ?? 'id' );
		if ( 0 === strpos( $raw_orderby, 'f_' ) ) {
			$raw_orderby = substr( $raw_orderby, 2 );
		}
		$orderby = in_array( $raw_orderby, $sortable, true ) ? $raw_orderby : 'id';
		$order   = strtoupper( (string) ( $args['order'] ?? 'DESC' ) );
		$order   = ( 'ASC' === $order ) ? 'ASC' : 'DESC';

		$scope     = 'entity:' . $slug;
		$cache_key = md5( (string) wp_json_encode( array( $slug, $args, $page, $per_page, $orderby, $order ) ) );
		$cached    = CacheManager::get( "records:{$cache_key}", $scope );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;
		$where  = array();
		$params = array();

		if ( ! empty( $args['status'] ) && 'all' !== $args['status'] ) {
			$where[]  = 'status = %s';
			$params[] = sanitize_key( (string) $args['status'] );
		}

		if ( ! empty( $args['filters'] ) && is_array( $args['filters'] ) ) {
			foreach ( $args['filters'] as $col_name => $value ) {
				// Structured DataViews filter: { field, operator, value }.
				if ( is_int( $col_name ) && is_array( $value ) && isset( $value['field'] ) ) {
					$raw_field = (string) $value['field'];
					if ( 0 === strpos( $raw_field, 'f_' ) ) {
						$raw_field = substr( $raw_field, 2 );
					}
					$clean_col = $this->sanitize_identifier( $raw_field, 48 );
					$is_status = ( 'status' === $clean_col );
					if ( '' === $clean_col || ( ! $is_status && ! isset( $col_map[ $clean_col ] ) ) ) {
						continue;
					}
					$op  = sanitize_text_field( (string) ( $value['operator'] ?? 'is' ) );
					$val = $value['value'] ?? null;
					if ( null === $val || '' === $val || ( is_array( $val ) && empty( $val ) ) ) {
						continue;
					}
					if ( in_array( $op, array( 'isAny', 'isNone', 'isNotAll' ), true ) ) {
						$vals = is_array( $val ) ? $val : array( $val );
						$vals = array_values( array_map( static fn( $v ): string => sanitize_text_field( (string) $v ), $vals ) );
						if ( ! empty( $vals ) ) {
							$placeholders = implode( ',', array_fill( 0, count( $vals ), '%s' ) );
							$sql_op       = 'isAny' === $op ? 'IN' : 'NOT IN';
							$where[]      = "{$clean_col} {$sql_op} ({$placeholders})";
							foreach ( $vals as $v ) {
								$params[] = $v;
							}
						}
					} elseif ( 'between' === $op && is_array( $val ) && count( $val ) >= 2 ) {
						$where[]  = "{$clean_col} BETWEEN %s AND %s";
						$params[] = sanitize_text_field( (string) $val[0] );
						$params[] = sanitize_text_field( (string) $val[1] );
					} elseif ( 'contains' === $op || 'notContains' === $op ) {
						$sql_op   = 'contains' === $op ? 'LIKE' : 'NOT LIKE';
						$where[]  = "{$clean_col} {$sql_op} %s";
						$params[] = '%' . $wpdb->esc_like( sanitize_text_field( (string) $val ) ) . '%';
					} elseif ( 'startsWith' === $op ) {
						$where[]  = "{$clean_col} LIKE %s";
						$params[] = $wpdb->esc_like( sanitize_text_field( (string) $val ) ) . '%';
					} else {
						$scalar = is_array( $val ) ? (string) ( $val[0] ?? '' ) : (string) $val;
						if ( isset( $col_map[ $clean_col ] ) && 'boolean' === $col_map[ $clean_col ]['type'] ) {
							$scalar = filter_var( $scalar, FILTER_VALIDATE_BOOLEAN ) ? '1' : '0';
						}
						$sql_op = match ( $op ) {
							'isNot'                        => '!=',
							'greaterThan', 'after'         => '>',
							'lessThan', 'before'           => '<',
							'greaterThanOrEqual', 'afterInc' => '>=',
							'lessThanOrEqual', 'beforeInc' => '<=',
							default                        => '=',
						};
						$where[]  = "{$clean_col} {$sql_op} %s";
						$params[] = sanitize_text_field( $scalar );
					}
					continue;
				}

				$clean_col = $this->sanitize_identifier( (string) $col_name, 48 );
				if ( '' === $clean_col || ! isset( $col_map[ $clean_col ] ) || '' === (string) $value ) {
					continue;
				}
				$where[]  = "{$clean_col} = %s";
				$params[] = sanitize_text_field( (string) $value );
			}
		}

		if ( ! empty( $args['search'] ) ) {
			$like = '%' . $wpdb->esc_like( sanitize_text_field( (string) $args['search'] ) ) . '%';
			$ors  = array();
			foreach ( $searchable as $scol ) {
				$ors[]    = "{$scol} LIKE %s";
				$params[] = $like;
			}
			$where[] = '(' . implode( ' OR ', $ors ) . ')';
		}

		$where_sql = empty( $where ) ? '1=1' : implode( ' AND ', $where );
		$count_sql = "SELECT COUNT(*) FROM {$table_name} WHERE {$where_sql}";
		if ( ! empty( $params ) ) {
			// phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared
			$count_sql = $wpdb->prepare( $count_sql, ...$params );
		}
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter
		$total = (int) $wpdb->get_var( $count_sql );

		$offset   = ( $page - 1 ) * $per_page;
		$data_sql = "SELECT * FROM {$table_name} WHERE {$where_sql} ORDER BY {$orderby} {$order}, id DESC LIMIT %d OFFSET %d";
		$q_params = array_merge( $params, array( $per_page, $offset ) );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared, PluginCheck.Security.DirectDB.UnescapedDBParameter
		$rows = $wpdb->get_results( $wpdb->prepare( $data_sql, ...$q_params ), ARRAY_A );

		$items = array();
		if ( is_array( $rows ) ) {
			foreach ( $rows as $row ) {
				if ( is_array( $row ) ) {
					$items[] = $this->hydrate_entity_row( $row, $columns );
				}
			}
		}

		$result = array(
			'items'       => $items,
			'total'       => $total,
			'total_pages' => (int) ceil( $total / $per_page ),
		);

		CacheManager::set( "records:{$cache_key}", $result, $scope );
		return $result;
	}

	/**
	 * Read a single record from a custom entity table.
	 *
	 * @param string $slug Entity slug.
	 * @param int    $id   Record ID.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function get_record( string $slug, int $id ) {
		$table_def = $this->repository->find_by_slug( 'tables', $slug );
		if ( null === $table_def ) {
			return new \WP_Error( 'alkamy_table_not_found', __( 'Custom table definition not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		$table_name = $this->resolve_table_name( $slug );
		if ( ! $this->table_exists( $table_name ) ) {
			return new \WP_Error( 'alkamy_record_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$row = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE id = %d', $table_name, $id ), ARRAY_A );
		if ( ! is_array( $row ) ) {
			return new \WP_Error( 'alkamy_record_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$columns = $this->normalize_columns( is_array( $table_def['columns'] ?? null ) ? $table_def['columns'] : array() );
		return $this->hydrate_entity_row( $row, $columns );
	}

	/**
	 * Create a record in a custom entity table.
	 *
	 * @param string               $slug    Entity slug.
	 * @param array<string, mixed> $payload Input fields.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function create_record( string $slug, array $payload ) {
		$table_def = $this->repository->find_by_slug( 'tables', $slug );
		if ( null === $table_def ) {
			return new \WP_Error( 'alkamy_table_not_found', __( 'Custom table definition not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		$table_name = $this->resolve_table_name( $slug );
		if ( ! $this->table_exists( $table_name ) ) {
			$this->provision( $table_def );
		}

		$columns = $this->normalize_columns( is_array( $table_def['columns'] ?? null ) ? $table_def['columns'] : array() );
		$checked = $this->sanitize_entity_payload( $columns, $payload, true );
		if ( is_wp_error( $checked ) ) {
			return $checked;
		}

		$now                            = gmdate( 'Y-m-d H:i:s' );
		$checked['data']['status']      = sanitize_key( (string) ( $payload['status'] ?? 'active' ) );
		$checked['data']['author_id']   = (int) ( $payload['author_id'] ?? get_current_user_id() );
		$checked['data']['created_gmt'] = $now;
		$checked['data']['updated_gmt'] = $now;
		$checked['formats'][]           = '%s';
		$checked['formats'][]           = '%d';
		$checked['formats'][]           = '%s';
		$checked['formats'][]           = '%s';

		do_action( 'alkamy_custom_types_before_entity_record_create', $slug, $checked['data'] );

		global $wpdb;
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
		$ok = $wpdb->insert( $table_name, $checked['data'], $checked['formats'] );
		if ( false === $ok ) {
			return new \WP_Error( 'alkamy_entity_insert_failed', __( 'Could not insert custom table record.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		$id = (int) $wpdb->insert_id;
		CacheManager::invalidate( 'entity:' . $slug );
		$created = $this->get_record( $slug, $id );

		if ( ! is_wp_error( $created ) ) {
			do_action( 'alkamy_custom_types_after_entity_record_create', $slug, $created );
		}

		return $created;
	}

	/**
	 * Update a record in a custom entity table.
	 *
	 * @param string               $slug    Entity slug.
	 * @param int                  $id      Record ID.
	 * @param array<string, mixed> $payload Partial or full payload.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function update_record( string $slug, int $id, array $payload ) {
		$existing = $this->get_record( $slug, $id );
		if ( is_wp_error( $existing ) ) {
			return $existing;
		}

		$table_def = $this->repository->find_by_slug( 'tables', $slug );
		if ( null === $table_def ) {
			return new \WP_Error( 'alkamy_table_not_found', __( 'Custom table definition not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$columns = $this->normalize_columns( is_array( $table_def['columns'] ?? null ) ? $table_def['columns'] : array() );
		$checked = $this->sanitize_entity_payload( $columns, $payload, false );
		if ( is_wp_error( $checked ) ) {
			return $checked;
		}

		if ( isset( $payload['status'] ) ) {
			$checked['data']['status'] = sanitize_key( (string) $payload['status'] );
			$checked['formats'][]      = '%s';
		}
		$checked['data']['updated_gmt'] = gmdate( 'Y-m-d H:i:s' );
		$checked['formats'][]           = '%s';

		do_action( 'alkamy_custom_types_before_entity_record_update', $slug, $id, $checked['data'], $existing );

		global $wpdb;
		$table_name = $this->resolve_table_name( $slug );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$ok = $wpdb->update( $table_name, $checked['data'], array( 'id' => $id ), $checked['formats'], array( '%d' ) );
		if ( false === $ok ) {
			return new \WP_Error( 'alkamy_entity_update_failed', __( 'Could not update custom table record.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		CacheManager::invalidate( 'entity:' . $slug );
		$updated = $this->get_record( $slug, $id );

		if ( ! is_wp_error( $updated ) ) {
			do_action( 'alkamy_custom_types_after_entity_record_update', $slug, $updated, $existing );
		}

		return $updated;
	}

	/**
	 * Delete a record from a custom entity table.
	 *
	 * @param string $slug Entity slug.
	 * @param int    $id   Record ID.
	 * @return bool|\WP_Error
	 */
	public function delete_record( string $slug, int $id ) {
		$existing = $this->get_record( $slug, $id );
		if ( is_wp_error( $existing ) ) {
			return $existing;
		}

		do_action( 'alkamy_custom_types_before_entity_record_delete', $slug, $existing );

		global $wpdb;
		$table_name = $this->resolve_table_name( $slug );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$ok = $wpdb->delete( $table_name, array( 'id' => $id ), array( '%d' ) );
		if ( false === $ok ) {
			return new \WP_Error( 'alkamy_entity_delete_failed', __( 'Could not delete custom table record.', 'alkamy-custom-types' ), array( 'status' => 500 ) );
		}

		CacheManager::invalidate( 'entity:' . $slug );
		do_action( 'alkamy_custom_types_after_entity_record_delete', $slug, $existing );
		return true;
	}

	/**
	 * Hydrate raw MySQL row with typed fields and structured `fields` map.
	 *
	 * @param array<string, mixed>             $row     Raw DB row.
	 * @param array<int, array<string, mixed>> $columns Normalized schema columns.
	 * @return array<string, mixed>
	 */
	private function hydrate_entity_row( array $row, array $columns ): array {
		$fields = array();
		foreach ( $columns as $col ) {
			$name = (string) $col['name'];
			$val  = $row[ $name ] ?? null;
			switch ( $col['type'] ) {
				case 'integer':
					$fields[ $name ] = (int) $val;
					break;
				case 'decimal':
					$fields[ $name ] = (float) $val;
					break;
				case 'boolean':
					$fields[ $name ] = (bool) (int) $val;
					break;
				case 'json':
					$decoded         = json_decode( (string) $val, true );
					$fields[ $name ] = is_array( $decoded ) ? $decoded : array();
					break;
				default:
					$fields[ $name ] = null === $val ? '' : (string) $val;
					break;
			}
		}

		return array(
			'id'          => (int) ( $row['id'] ?? 0 ),
			'status'      => (string) ( $row['status'] ?? 'active' ),
			'author_id'   => (int) ( $row['author_id'] ?? 0 ),
			'created_gmt' => (string) ( $row['created_gmt'] ?? '' ),
			'updated_gmt' => (string) ( $row['updated_gmt'] ?? '' ),
			'fields'      => $fields,
		);
	}

	/**
	 * Validate and sanitize entity column payload against the defined table schema.
	 *
	 * @param array<int, array<string, mixed>> $columns   Normalized schema columns.
	 * @param array<string, mixed>             $payload   Incoming payload (top-level or under `fields`).
	 * @param bool                             $is_create Whether required fields must be present.
	 * @return array{data: array<string, mixed>, formats: array<int, string>}|\WP_Error
	 */
	private function sanitize_entity_payload( array $columns, array $payload, bool $is_create ) {
		$source  = isset( $payload['fields'] ) && is_array( $payload['fields'] ) ? $payload['fields'] : $payload;
		$data    = array();
		$formats = array();

		foreach ( $columns as $col ) {
			$name = (string) $col['name'];
			$has  = array_key_exists( $name, $source );
			if ( ! $has && ! $is_create ) {
				continue;
			}
			$raw = $has ? $source[ $name ] : $col['default_value'];

			if ( ! empty( $col['required'] ) && ( null === $raw || '' === $raw ) && 'boolean' !== $col['type'] ) {
				return new \WP_Error(
					'alkamy_missing_required_column',
					sprintf(
						/* translators: %s: column label */
						__( 'Field "%s" is required.', 'alkamy-custom-types' ),
						$col['label']
					),
					array( 'status' => 400 )
				);
			}

			switch ( $col['type'] ) {
				case 'integer':
					$data[ $name ] = (int) $raw;
					$formats[]     = '%d';
					break;
				case 'decimal':
					$data[ $name ] = number_format( (float) $raw, 4, '.', '' );
					$formats[]     = '%s';
					break;
				case 'boolean':
					$data[ $name ] = filter_var( $raw, FILTER_VALIDATE_BOOLEAN ) ? 1 : 0;
					$formats[]     = '%d';
					break;
				case 'json':
					$encoded       = is_string( $raw ) ? $raw : (string) wp_json_encode( $raw );
					$data[ $name ] = $encoded;
					$formats[]     = '%s';
					break;
				case 'text':
					$data[ $name ] = sanitize_textarea_field( (string) $raw );
					$formats[]     = '%s';
					break;
				case 'date':
					$clean_date    = preg_match( '/^\d{4}-\d{2}-\d{2}$/', (string) $raw ) ? (string) $raw : null;
					$data[ $name ] = $clean_date;
					$formats[]     = '%s';
					break;
				case 'datetime':
					$clean_dt      = preg_match( '/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/', (string) $raw ) ? str_replace( 'T', ' ', (string) $raw ) : null;
					$data[ $name ] = $clean_dt;
					$formats[]     = '%s';
					break;
				case 'enum':
					$val = sanitize_text_field( (string) $raw );
					if ( ! empty( $col['choices'] ) && '' !== $val && ! in_array( $val, $col['choices'], true ) ) {
						return new \WP_Error(
							'alkamy_invalid_enum',
							sprintf(
								/* translators: %s: column label */
								__( 'Invalid option selected for "%s".', 'alkamy-custom-types' ),
								$col['label']
							),
							array( 'status' => 400 )
						);
					}
					$data[ $name ] = $val;
					$formats[]     = '%s';
					break;
				default:
					$data[ $name ] = sanitize_text_field( (string) $raw );
					$formats[]     = '%s';
					break;
			}
		}

		return array(
			'data'    => $data,
			'formats' => $formats,
		);
	}
}
