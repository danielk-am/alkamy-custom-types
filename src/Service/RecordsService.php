<?php
/**
 * Unified Records service powering WPDS Admin Views, custom columns, sorting, filtering,
 * inline editing, REST, Abilities, and CSV/JSON export for both Post Types and Custom Tables.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\ClassicColumnsBridge;
use Alkamy\CustomTypes\Integration\TypeRegistrar;

/**
 * Coordinates record listing, reading, creating, updating, deleting, and exporting.
 */
final class RecordsService {
	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

	/**
	 * Dynamic table manager.
	 *
	 * @var DynamicTableManager
	 */
	private DynamicTableManager $table_manager;

	/**
	 * Type registrar.
	 *
	 * @var TypeRegistrar
	 */
	private TypeRegistrar $registrar;

	/**
	 * Field sanitizer.
	 *
	 * @var FieldSanitizer
	 */
	private FieldSanitizer $sanitizer;

	/**
	 * Relation service.
	 *
	 * @var RelationService
	 */
	private RelationService $relations;

	/**
	 * Settings service.
	 *
	 * @var SettingsService
	 */
	private SettingsService $settings;

	/**
	 * Classic list-table column bridge.
	 *
	 * @var ClassicColumnsBridge
	 */
	private ClassicColumnsBridge $classic_bridge;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository          $repository     Schema repository.
	 * @param DynamicTableManager       $table_manager  Dynamic table manager.
	 * @param TypeRegistrar             $registrar      Type registrar.
	 * @param FieldSanitizer            $sanitizer      Field sanitizer.
	 * @param RelationService           $relations      Relation service.
	 * @param SettingsService|null      $settings       Settings service.
	 * @param ClassicColumnsBridge|null $classic_bridge Classic columns bridge.
	 */
	public function __construct(
		SchemaRepository $repository,
		DynamicTableManager $table_manager,
		TypeRegistrar $registrar,
		FieldSanitizer $sanitizer,
		RelationService $relations,
		?SettingsService $settings = null,
		?ClassicColumnsBridge $classic_bridge = null
	) {
		$this->repository     = $repository;
		$this->table_manager  = $table_manager;
		$this->registrar      = $registrar;
		$this->sanitizer      = $sanitizer;
		$this->relations      = $relations;
		$this->settings       = $settings ?? new SettingsService();
		$this->classic_bridge = $classic_bridge ?? new ClassicColumnsBridge();
	}

	/**
	 * Describe the schema (columns, fields, taxonomies, bridged classic columns, and saved views)
	 * for a post_type or custom_table target.
	 *
	 * @param string $kind   Target kind: post_type | custom_table.
	 * @param string $target Target slug.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function describe_target( string $kind, string $target ) {
		$kind   = sanitize_key( $kind );
		$target = sanitize_key( $target );

		if ( 'custom_table' === $kind ) {
			$def = $this->repository->find_by_slug( 'tables', $target );
			if ( null === $def ) {
				return new \WP_Error( 'alkamy_table_not_found', __( 'Custom table not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
			}
			$columns = $this->table_manager->normalize_columns( is_array( $def['columns'] ?? null ) ? $def['columns'] : array() );
			return array(
				'kind'            => 'custom_table',
				'slug'            => $target,
				'singular_label'  => (string) $def['singular_label'],
				'plural_label'    => (string) $def['plural_label'],
				'table_name'      => (string) $def['table_name'],
				'fields'          => $columns,
				'taxonomies'      => array(),
				'classic_columns' => array(),
				'saved_views'     => $this->repository->query(
					'views',
					array(
						'target_kind' => 'custom_table',
						'target_slug' => $target,
						'per_page'    => 50,
					)
				)['items'],
			);
		}

		$post_type_obj = function_exists( 'get_post_type_object' ) ? get_post_type_object( $target ) : null;
		$cpt_row       = $this->repository->find_by_slug( 'post_types', $target );
		if ( null === $post_type_obj && null === $cpt_row ) {
			return new \WP_Error( 'alkamy_post_type_not_found', __( 'Post type not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$singular = $post_type_obj ? (string) ( $post_type_obj->labels->singular_name ?? $target ) : (string) ( $cpt_row['singular_label'] ?? $target );
		$plural   = $post_type_obj ? (string) ( $post_type_obj->labels->name ?? $target ) : (string) ( $cpt_row['plural_label'] ?? $target );
		$cfg      = $this->settings->get();
		$replaced = is_array( $cfg['replace_classic_lists'] ?? null ) ? $cfg['replace_classic_lists'] : array();
		$is_repl  = in_array( $target, $replaced, true )
			|| ( is_array( $cpt_row ) && is_array( $cpt_row['args'] ?? null ) && ! empty( $cpt_row['args']['replace_classic_list'] ) );

		$classic_url = 'post' === $target
			? admin_url( 'edit.php?classic=1' )
			: admin_url( 'edit.php?post_type=' . $target . '&classic=1' );
		$add_url     = 'post' === $target
			? admin_url( 'post-new.php' )
			: admin_url( 'post-new.php?post_type=' . $target );

		return array(
			'kind'                 => 'post_type',
			'slug'                 => $target,
			'singular_label'       => $singular,
			'plural_label'         => $plural,
			'native_list_url'      => $classic_url,
			'native_add_url'       => $add_url,
			'replace_classic_list' => $is_repl,
			'fields'               => $this->registrar->get_fields_for_target( 'post_type', $target ),
			'taxonomies'           => $this->describe_post_taxonomies( $target ),
			'classic_columns'      => ! empty( $cfg['enable_classic_column_bridge'] )
				? $this->classic_bridge->discover_columns( $target )
				: array(),
			'saved_views'          => $this->repository->query(
				'views',
				array(
					'target_kind' => 'post_type',
					'target_slug' => $target,
					'per_page'    => 50,
				)
			)['items'],
		);
	}

	/**
	 * Query records for a post_type or custom_table target with server-side sort and filters.
	 *
	 * @param string               $kind   Target kind.
	 * @param string               $target Target slug.
	 * @param array<string, mixed> $args   Pagination, search, status, filters, orderby, order.
	 * @return array{items: array<int, array<string, mixed>>, total: int, total_pages: int}|\WP_Error
	 */
	public function list_records( string $kind, string $target, array $args = array() ) {
		$kind   = sanitize_key( $kind );
		$target = sanitize_key( $target );

		if ( 'custom_table' === $kind ) {
			return $this->table_manager->query_records( $target, $args );
		}

		if ( ! post_type_exists( $target ) ) {
			return new \WP_Error( 'alkamy_post_type_not_found', __( 'Post type is not registered.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$fields    = $this->registrar->get_fields_for_target( 'post_type', $target );
		$field_map = array();
		foreach ( $fields as $f ) {
			$field_map[ (string) $f['name'] ] = $f;
		}
		$taxonomies = $this->describe_post_taxonomies( $target );
		$tax_slugs  = array_map( static fn( array $t ): string => (string) $t['slug'], $taxonomies );

		$page             = max( 1, (int) ( $args['page'] ?? 1 ) );
		$per_page         = min( 100, max( 1, (int) ( $args['per_page'] ?? 20 ) ) );
		$status           = sanitize_key( (string) ( $args['status'] ?? '' ) );
		$allowed_statuses = array( 'publish', 'draft', 'pending', 'private', 'future' );
		$post_status      = in_array( $status, $allowed_statuses, true ) ? array( $status ) : $allowed_statuses;

		$raw_orderby = sanitize_key( (string) ( $args['orderby'] ?? 'updated_gmt' ) );
		$order       = strtoupper( (string) ( $args['order'] ?? 'DESC' ) );
		$order       = ( 'ASC' === $order ) ? 'ASC' : 'DESC';

		$query_args = array(
			'post_type'      => $target,
			'post_status'    => $post_status,
			'posts_per_page' => $per_page,
			'paged'          => $page,
			'order'          => $order,
		);

		$core_order_map = array(
			'id'          => 'ID',
			'title'       => 'title',
			'date'        => 'date',
			'created_gmt' => 'date',
			'modified'    => 'modified',
			'updated_gmt' => 'modified',
			'menu_order'  => 'menu_order',
			'author'      => 'author',
		);

		if ( isset( $core_order_map[ $raw_orderby ] ) ) {
			$query_args['orderby'] = $core_order_map[ $raw_orderby ];
		} elseif ( 0 === strpos( $raw_orderby, 'f_' ) ) {
			$meta_key = substr( $raw_orderby, 2 );
			if ( isset( $field_map[ $meta_key ] ) ) {
				$ftype = (string) ( $field_map[ $meta_key ]['type'] ?? 'text' );
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- Admin user-initiated sort on allowlisted custom field.
				$query_args['meta_key'] = $meta_key;
				$query_args['orderby']  = in_array( $ftype, array( 'number', 'range' ), true ) ? 'meta_value_num' : 'meta_value';
			} else {
				$query_args['orderby'] = 'modified';
			}
		} else {
			$query_args['orderby'] = 'modified';
		}

		if ( ! empty( $args['search'] ) ) {
			$query_args['s'] = sanitize_text_field( (string) $args['search'] );
		}

		// Apply structured DataViews filters (`[{ field, operator, value }]`).
		$filters = is_array( $args['filters'] ?? null ) ? $args['filters'] : array();
		if ( ! empty( $filters ) ) {
			$meta_query = array();
			$tax_query  = array();

			foreach ( $filters as $filter ) {
				if ( ! is_array( $filter ) ) {
					continue;
				}
				$field_id = sanitize_key( (string) ( $filter['field'] ?? '' ) );
				$operator = sanitize_text_field( (string) ( $filter['operator'] ?? 'is' ) );
				$value    = $filter['value'] ?? null;

				if ( '' === $field_id || null === $value || '' === $value || ( is_array( $value ) && empty( $value ) ) ) {
					continue;
				}

				if ( 'status' === $field_id ) {
					$vals = is_array( $value )
						? array_values( array_intersect( array_map( 'sanitize_key', array_map( 'strval', $value ) ), $allowed_statuses ) )
						: array_values( array_intersect( array( sanitize_key( (string) $value ) ), $allowed_statuses ) );
					if ( ! empty( $vals ) ) {
						if ( in_array( $operator, array( 'isNot', 'isNone', 'isNotAll' ), true ) ) {
							$remaining                 = array_values( array_diff( $allowed_statuses, $vals ) );
							$query_args['post_status'] = ! empty( $remaining ) ? $remaining : array( 'alkamy_none' );
						} else {
							$query_args['post_status'] = $vals;
						}
					}
					continue;
				}

				if ( 0 === strpos( $field_id, 'tax_' ) ) {
					$tax_name = substr( $field_id, 4 );
					if ( ! in_array( $tax_name, $tax_slugs, true ) ) {
						continue;
					}
					$term_ids = is_array( $value )
						? array_values( array_filter( array_map( 'absint', $value ) ) )
						: array_values( array_filter( array( absint( $value ) ) ) );
					if ( ! empty( $term_ids ) ) {
						$tax_query[] = array(
							'taxonomy' => $tax_name,
							'field'    => 'term_id',
							'terms'    => $term_ids,
							'operator' => in_array( $operator, array( 'isNot', 'isNone', 'isNotAll' ), true ) ? 'NOT IN' : 'IN',
						);
					}
					continue;
				}

				if ( 0 === strpos( $field_id, 'f_' ) ) {
					$meta_key = substr( $field_id, 2 );
					if ( ! isset( $field_map[ $meta_key ] ) ) {
						continue;
					}
					$meta_query[] = $this->build_meta_filter_clause( $meta_key, $field_map[ $meta_key ], $operator, $value );
				}
			}

			if ( ! empty( $meta_query ) ) {
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- Admin user-initiated filter on allowlisted custom fields.
				$query_args['meta_query'] = array_merge( array( 'relation' => 'AND' ), $meta_query );
			}
			if ( ! empty( $tax_query ) ) {
				// phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query -- Admin user-initiated filter on registered post taxonomies.
				$query_args['tax_query'] = array_merge( array( 'relation' => 'AND' ), $tax_query );
			}
		}

		$cfg          = $this->settings->get();
		$classic_keys = ! empty( $cfg['enable_classic_column_bridge'] )
			? array_map( static fn( array $c ): string => (string) $c['key'], $this->classic_bridge->discover_columns( $target ) )
			: array();

		$query = new \WP_Query( $query_args );
		$items = array();

		foreach ( $query->posts as $post ) {
			if ( $post instanceof \WP_Post ) {
				$items[] = $this->hydrate_post( $post, $fields, $tax_slugs, $classic_keys );
			}
		}

		return array(
			'items'       => $items,
			'total'       => (int) $query->found_posts,
			'total_pages' => (int) $query->max_num_pages,
		);
	}

	/**
	 * Fetch a single record.
	 *
	 * @param string $kind   Target kind.
	 * @param string $target Target slug.
	 * @param int    $id     Record ID.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function get_record( string $kind, string $target, int $id ) {
		if ( 'custom_table' === sanitize_key( $kind ) ) {
			return $this->table_manager->get_record( $target, $id );
		}

		$post = get_post( $id );
		if ( ! $post instanceof \WP_Post || sanitize_key( $target ) !== $post->post_type ) {
			return new \WP_Error( 'alkamy_record_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		$fields       = $this->registrar->get_fields_for_target( 'post_type', $post->post_type );
		$tax_slugs    = array_map( static fn( array $t ): string => (string) $t['slug'], $this->describe_post_taxonomies( $post->post_type ) );
		$cfg          = $this->settings->get();
		$classic_keys = ! empty( $cfg['enable_classic_column_bridge'] )
			? array_map( static fn( array $c ): string => (string) $c['key'], $this->classic_bridge->discover_columns( $post->post_type ) )
			: array();

		return $this->hydrate_post( $post, $fields, $tax_slugs, $classic_keys );
	}

	/**
	 * Create a new record in either a post type or custom entity table.
	 *
	 * @param string               $kind    Target kind.
	 * @param string               $target  Target slug.
	 * @param array<string, mixed> $payload Payload (`title`, `status`, `content`, `fields`, `taxonomies`).
	 * @return array<string, mixed>|\WP_Error
	 */
	public function create_record( string $kind, string $target, array $payload ) {
		$kind   = sanitize_key( $kind );
		$target = sanitize_key( $target );

		if ( 'custom_table' === $kind ) {
			return $this->table_manager->create_record( $target, $payload );
		}

		if ( ! post_type_exists( $target ) ) {
			return new \WP_Error( 'alkamy_post_type_not_found', __( 'Post type is not registered.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$title = sanitize_text_field( (string) ( $payload['title'] ?? '' ) );
		if ( '' === $title ) {
			return new \WP_Error( 'alkamy_missing_title', __( 'Title is required.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$status = sanitize_key( (string) ( $payload['status'] ?? 'draft' ) );
		if ( ! in_array( $status, array( 'publish', 'draft', 'pending', 'private' ), true ) ) {
			$status = 'draft';
		}

		$fields        = $this->registrar->get_fields_for_target( 'post_type', $target );
		$incoming_meta = is_array( $payload['fields'] ?? null ) ? $payload['fields'] : array();
		$clean_meta    = $this->validate_meta_payload( $fields, $incoming_meta, true );
		if ( is_wp_error( $clean_meta ) ) {
			return $clean_meta;
		}

		$post_id = wp_insert_post(
			array(
				'post_type'    => $target,
				'post_title'   => $title,
				'post_content' => wp_kses_post( (string) ( $payload['content'] ?? '' ) ),
				'post_status'  => $status,
			),
			true
		);

		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}

		$this->persist_post_meta_and_relations( (int) $post_id, $fields, $clean_meta );
		if ( isset( $payload['taxonomies'] ) && is_array( $payload['taxonomies'] ) ) {
			$this->persist_post_taxonomies( (int) $post_id, $target, $payload['taxonomies'] );
		}
		return $this->get_record( 'post_type', $target, (int) $post_id );
	}

	/**
	 * Update an existing record (full quick-edit or partial single-cell inline edit).
	 *
	 * @param string               $kind    Target kind.
	 * @param string               $target  Target slug.
	 * @param int                  $id      Record ID.
	 * @param array<string, mixed> $payload Update payload.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function update_record( string $kind, string $target, int $id, array $payload ) {
		$kind   = sanitize_key( $kind );
		$target = sanitize_key( $target );

		if ( 'custom_table' === $kind ) {
			return $this->table_manager->update_record( $target, $id, $payload );
		}

		$post = get_post( $id );
		if ( ! $post instanceof \WP_Post || $post->post_type !== $target ) {
			return new \WP_Error( 'alkamy_record_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$fields        = $this->registrar->get_fields_for_target( 'post_type', $target );
		$incoming_meta = is_array( $payload['fields'] ?? null ) ? $payload['fields'] : array();
		$clean_meta    = $this->validate_meta_payload( $fields, $incoming_meta, false );
		if ( is_wp_error( $clean_meta ) ) {
			return $clean_meta;
		}

		$post_update = array( 'ID' => $id );
		if ( array_key_exists( 'title', $payload ) ) {
			$post_update['post_title'] = sanitize_text_field( (string) $payload['title'] );
		}
		if ( array_key_exists( 'content', $payload ) ) {
			$post_update['post_content'] = wp_kses_post( (string) $payload['content'] );
		}
		if ( array_key_exists( 'status', $payload ) ) {
			$st = sanitize_key( (string) $payload['status'] );
			if ( in_array( $st, array( 'publish', 'draft', 'pending', 'private', 'trash' ), true ) ) {
				$post_update['post_status'] = $st;
			}
		}

		if ( count( $post_update ) > 1 ) {
			$updated = wp_update_post( $post_update, true );
			if ( is_wp_error( $updated ) ) {
				return $updated;
			}
		}

		$this->persist_post_meta_and_relations( $id, $fields, $clean_meta );
		if ( isset( $payload['taxonomies'] ) && is_array( $payload['taxonomies'] ) ) {
			$this->persist_post_taxonomies( $id, $target, $payload['taxonomies'] );
		}

		return $this->get_record( 'post_type', $target, $id );
	}

	/**
	 * Delete (or trash) a record.
	 *
	 * @param string $kind   Target kind.
	 * @param string $target Target slug.
	 * @param int    $id     Record ID.
	 * @return bool|\WP_Error
	 */
	public function delete_record( string $kind, string $target, int $id ) {
		if ( 'custom_table' === sanitize_key( $kind ) ) {
			return $this->table_manager->delete_record( $target, $id );
		}

		$post = get_post( $id );
		if ( ! $post instanceof \WP_Post || sanitize_key( $target ) !== $post->post_type ) {
			return new \WP_Error( 'alkamy_record_not_found', __( 'Record not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		$deleted = wp_delete_post( $id, true );
		return false !== $deleted;
	}

	/**
	 * Export records as CSV string or JSON array (respecting active search/filters/sort).
	 *
	 * @param string               $kind   Target kind.
	 * @param string               $target Target slug.
	 * @param string               $format Export format: csv | json.
	 * @param array<string, mixed> $args   Optional query filters/sort args.
	 * @return array{filename: string, content_type: string, body: string}|\WP_Error
	 */
	public function export_records( string $kind, string $target, string $format = 'csv', array $args = array() ) {
		$list = $this->list_records(
			$kind,
			$target,
			array_merge(
				$args,
				array(
					'page'     => 1,
					'per_page' => 100,
				)
			)
		);
		if ( is_wp_error( $list ) ) {
			return $list;
		}

		$items  = $list['items'];
		$format = 'json' === sanitize_key( $format ) ? 'json' : 'csv';
		$slug   = sanitize_file_name( $target );

		if ( 'json' === $format ) {
			return array(
				'filename'     => "{$slug}-export.json",
				'content_type' => 'application/json; charset=utf-8',
				'body'         => (string) wp_json_encode( $items, JSON_PRETTY_PRINT ),
			);
		}

		$headers = array( 'id', 'status' );
		if ( 'post_type' === sanitize_key( $kind ) ) {
			$headers[] = 'title';
		}
		$field_keys = array();
		$tax_keys   = array();
		foreach ( $items as $item ) {
			if ( isset( $item['fields'] ) && is_array( $item['fields'] ) ) {
				foreach ( array_keys( $item['fields'] ) as $k ) {
					$field_keys[ (string) $k ] = true;
				}
			}
			if ( isset( $item['taxonomies'] ) && is_array( $item['taxonomies'] ) ) {
				foreach ( array_keys( $item['taxonomies'] ) as $tk ) {
					$tax_keys[ (string) $tk ] = true;
				}
			}
		}
		$headers   = array_merge(
			$headers,
			array_keys( $field_keys ),
			array_map( static fn( string $tk ): string => 'tax:' . $tk, array_keys( $tax_keys ) ),
			array( 'updated_gmt' )
		);
		$csv_lines = array( $this->csv_row( $headers ) );

		foreach ( $items as $item ) {
			$row = array();
			foreach ( $headers as $h ) {
				if ( in_array( $h, array( 'id', 'status', 'title', 'updated_gmt' ), true ) ) {
					$val = $item[ $h ] ?? '';
				} elseif ( 0 === strpos( $h, 'tax:' ) ) {
					$tk    = substr( $h, 4 );
					$terms = is_array( $item['taxonomies'][ $tk ] ?? null ) ? $item['taxonomies'][ $tk ] : array();
					$val   = implode( ', ', array_map( static fn( array $t ): string => (string) ( $t['name'] ?? '' ), $terms ) );
				} else {
					$val = $item['fields'][ $h ] ?? '';
				}
				if ( is_array( $val ) || is_object( $val ) ) {
					$val = (string) wp_json_encode( $val );
				} elseif ( is_bool( $val ) ) {
					$val = $val ? 'true' : 'false';
				}
				$row[] = $this->neutralize_csv_cell( (string) $val );
			}
			$csv_lines[] = $this->csv_row( $row );
		}

		return array(
			'filename'     => "{$slug}-export.csv",
			'content_type' => 'text/csv; charset=utf-8',
			'body'         => implode( "\n", $csv_lines ),
		);
	}

	/**
	 * Build a single WP_Query meta_query clause from a DataViews filter item.
	 *
	 * @param string               $meta_key  Allowlisted field key.
	 * @param array<string, mixed> $field_def Field definition.
	 * @param string               $operator  DataViews filter operator.
	 * @param mixed                $value     Filter value.
	 * @return array<string, mixed>
	 */
	private function build_meta_filter_clause( string $meta_key, array $field_def, string $operator, $value ): array {
		$ftype     = (string) ( $field_def['type'] ?? 'text' );
		$meta_type = in_array( $ftype, array( 'number', 'range' ), true )
			? 'NUMERIC'
			: ( 'date' === $ftype ? 'DATE' : 'CHAR' );

		if ( 'toggle' === $ftype ) {
			$bool = filter_var( $value, FILTER_VALIDATE_BOOLEAN );
			if ( in_array( $operator, array( 'isNot', 'isNone' ), true ) ) {
				$bool = ! $bool;
			}
			return array(
				'key'     => $meta_key,
				'value'   => $bool ? '1' : '0',
				'compare' => '=',
			);
		}

		if ( in_array( $operator, array( 'isAny', 'isNone', 'isNotAll' ), true ) ) {
			$vals = is_array( $value )
				? array_values( array_map( static fn( $v ): string => sanitize_text_field( (string) $v ), $value ) )
				: array( sanitize_text_field( (string) $value ) );
			return array(
				'key'     => $meta_key,
				'value'   => $vals,
				'compare' => 'isAny' === $operator ? 'IN' : 'NOT IN',
			);
		}

		if ( 'between' === $operator && is_array( $value ) && count( $value ) >= 2 ) {
			return array(
				'key'     => $meta_key,
				'value'   => array(
					sanitize_text_field( (string) $value[0] ),
					sanitize_text_field( (string) $value[1] ),
				),
				'compare' => 'BETWEEN',
				'type'    => $meta_type,
			);
		}

		$clean   = is_array( $value ) ? sanitize_text_field( (string) ( $value[0] ?? '' ) ) : sanitize_text_field( (string) $value );
		$compare = match ( $operator ) {
			'isNot'              => '!=',
			'contains'           => 'LIKE',
			'notContains'        => 'NOT LIKE',
			'startsWith'         => 'REGEXP',
			'greaterThan', 'after' => '>',
			'lessThan', 'before' => '<',
			'greaterThanOrEqual', 'afterInc' => '>=',
			'lessThanOrEqual', 'beforeInc'   => '<=',
			default              => '=',
		};

		if ( 'startsWith' === $operator ) {
			$clean = '^' . preg_quote( $clean, '/' );
		}

		return array(
			'key'     => $meta_key,
			'value'   => $clean,
			'compare' => $compare,
			'type'    => $meta_type,
		);
	}

	/**
	 * Describe attached taxonomies and their terms for a post type.
	 *
	 * @param string $post_type Post type slug.
	 * @return array<int, array<string, mixed>>
	 */
	private function describe_post_taxonomies( string $post_type ): array {
		if ( ! function_exists( 'get_object_taxonomies' ) ) {
			return array();
		}
		$objs = get_object_taxonomies( $post_type, 'objects' );
		$out  = array();
		foreach ( $objs as $tax ) {
			if ( ! is_object( $tax ) || empty( $tax->show_ui ) ) {
				continue;
			}
			$terms_list = array();
			if ( function_exists( 'get_terms' ) ) {
				$raw_terms = get_terms(
					array(
						'taxonomy'   => (string) $tax->name,
						'hide_empty' => false,
						'number'     => 200,
					)
				);
				if ( is_array( $raw_terms ) ) {
					foreach ( $raw_terms as $term ) {
						if ( is_object( $term ) ) {
							$terms_list[] = array(
								'id'   => (int) $term->term_id,
								'slug' => (string) $term->slug,
								'name' => (string) $term->name,
							);
						}
					}
				}
			}
			$out[] = array(
				'slug'         => (string) $tax->name,
				'label'        => (string) ( $tax->labels->name ?? $tax->name ),
				'hierarchical' => ! empty( $tax->hierarchical ),
				'terms'        => $terms_list,
			);
		}
		return $out;
	}

	/**
	 * Hydrate a WP_Post with custom fields, taxonomies, and bridged classic plugin columns.
	 *
	 * @param \WP_Post                         $post         Post object.
	 * @param array<int, array<string, mixed>> $fields       Allowed fields.
	 * @param array<int, string>               $tax_slugs    Attached taxonomy slugs.
	 * @param array<int, string>               $classic_keys Bridged classic column keys.
	 * @return array<string, mixed>
	 */
	private function hydrate_post( \WP_Post $post, array $fields, array $tax_slugs = array(), array $classic_keys = array() ): array {
		$field_values = array();
		foreach ( $fields as $field ) {
			$name                  = (string) $field['name'];
			$raw                   = get_post_meta( $post->ID, $name, true );
			$field_values[ $name ] = '' === $raw ? ( $field['default_value'] ?? '' ) : $raw;
		}

		$tax_values = array();
		if ( function_exists( 'wp_get_object_terms' ) ) {
			foreach ( $tax_slugs as $tax_slug ) {
				$terms = wp_get_object_terms( $post->ID, $tax_slug );
				$list  = array();
				if ( is_array( $terms ) ) {
					foreach ( $terms as $term ) {
						if ( is_object( $term ) ) {
							$list[] = array(
								'id'   => (int) $term->term_id,
								'slug' => (string) $term->slug,
								'name' => (string) $term->name,
							);
						}
					}
				}
				$tax_values[ $tax_slug ] = $list;
			}
		}

		$classic_values = ! empty( $classic_keys )
			? $this->classic_bridge->render_columns_for_post( (string) $post->post_type, (int) $post->ID, $classic_keys )
			: array();

		return array(
			'id'              => (int) $post->ID,
			'post_type'       => (string) $post->post_type,
			'title'           => (string) $post->post_title,
			'status'          => (string) $post->post_status,
			'content'         => (string) $post->post_content,
			'created_gmt'     => (string) $post->post_date_gmt,
			'updated_gmt'     => (string) $post->post_modified_gmt,
			'native_edit_url' => admin_url( 'post.php?post=' . $post->ID . '&action=edit' ),
			'permalink'       => function_exists( 'get_permalink' ) ? (string) get_permalink( $post->ID ) : '',
			'fields'          => $field_values,
			'taxonomies'      => $tax_values,
			'classic_columns' => $classic_values,
		);
	}

	/**
	 * Persist taxonomy term IDs for a post (only for taxonomies attached to that post type).
	 *
	 * @param int                  $post_id    Post ID.
	 * @param string               $post_type  Post type slug.
	 * @param array<string, mixed> $taxonomies Map of taxonomy => term_ids.
	 * @return void
	 */
	private function persist_post_taxonomies( int $post_id, string $post_type, array $taxonomies ): void {
		if ( ! function_exists( 'wp_set_object_terms' ) || ! function_exists( 'get_object_taxonomies' ) ) {
			return;
		}
		$allowed = get_object_taxonomies( $post_type );
		foreach ( $taxonomies as $tax_slug => $raw_terms ) {
			$clean_tax = sanitize_key( (string) $tax_slug );
			if ( ! in_array( $clean_tax, $allowed, true ) ) {
				continue;
			}
			$term_ids = is_array( $raw_terms )
				? array_values( array_filter( array_map( 'absint', $raw_terms ) ) )
				: array_values( array_filter( array( absint( $raw_terms ) ) ) );
			wp_set_object_terms( $post_id, $term_ids, $clean_tax );
		}
	}

	/**
	 * Validate incoming post meta against allowlisted Field Group definitions.
	 *
	 * @param array<int, array<string, mixed>> $fields    Allowed fields.
	 * @param array<string, mixed>             $incoming  Incoming key => value map.
	 * @param bool                             $is_create Whether required fields must be checked.
	 * @return array<string, mixed>|\WP_Error
	 */
	private function validate_meta_payload( array $fields, array $incoming, bool $is_create ) {
		$field_map = array();
		foreach ( $fields as $field ) {
			$field_map[ (string) $field['name'] ] = $field;
		}

		foreach ( array_keys( $incoming ) as $key ) {
			if ( ! isset( $field_map[ (string) $key ] ) ) {
				return new \WP_Error(
					'alkamy_unknown_field',
					sprintf(
						/* translators: %s: field key */
						__( 'Field "%s" is not available for this item.', 'alkamy-custom-types' ),
						sanitize_text_field( (string) $key )
					),
					array( 'status' => 400 )
				);
			}
		}

		$clean = array();
		foreach ( $field_map as $name => $field ) {
			$has = array_key_exists( $name, $incoming );
			if ( ! $has && ! $is_create ) {
				continue;
			}
			$val = $has ? $incoming[ $name ] : ( $field['default_value'] ?? '' );
			$res = $this->sanitizer->sanitize_value( $field, $val );
			if ( is_wp_error( $res ) ) {
				return $res;
			}
			$clean[ $name ] = $res;
		}

		return $clean;
	}

	/**
	 * Write validated meta values and sync bidirectional relationships.
	 *
	 * @param int                              $post_id    Post ID.
	 * @param array<int, array<string, mixed>> $fields     Allowed fields.
	 * @param array<string, mixed>             $clean_meta Sanitized meta map.
	 * @return void
	 */
	private function persist_post_meta_and_relations( int $post_id, array $fields, array $clean_meta ): void {
		$field_map = array();
		foreach ( $fields as $f ) {
			$field_map[ (string) $f['name'] ] = $f;
		}

		foreach ( $clean_meta as $name => $val ) {
			update_post_meta( $post_id, $name, $val );
			$def = $field_map[ $name ] ?? null;
			if ( is_array( $def ) && 'relationship' === ( $def['type'] ?? '' ) && is_array( $val ) ) {
				$this->relations->sync(
					(string) $def['key'],
					'post',
					$post_id,
					'post',
					array_map( 'intval', $val ),
					! empty( $def['bidirectional'] )
				);
			}
		}
	}

	/**
	 * Prevent CSV formula injection on cells starting with =, +, -, @, tab, or CR.
	 *
	 * @param string $cell Cell string.
	 * @return string
	 */
	private function neutralize_csv_cell( string $cell ): string {
		if ( '' !== $cell && in_array( $cell[0], array( '=', '+', '-', '@', "\t", "\r" ), true ) ) {
			return "'" . $cell;
		}
		return $cell;
	}

	/**
	 * Format a single RFC-4180 CSV line without filesystem calls.
	 *
	 * @param array<int, string> $cells Row cells.
	 * @return string
	 */
	private function csv_row( array $cells ): string {
		$escaped = array();
		foreach ( $cells as $cell ) {
			$escaped[] = '"' . str_replace( '"', '""', $cell ) . '"';
		}
		return implode( ',', $escaped );
	}
}
