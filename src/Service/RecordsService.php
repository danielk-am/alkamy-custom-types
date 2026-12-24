<?php
/**
 * Unified Records service powering WPDS DataViews, DataForm, REST, Abilities, and CSV/JSON export
 * for both Custom Post Types and HPOS Custom Entity Tables.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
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
	 * Constructor.
	 *
	 * @param SchemaRepository    $repository    Schema repository.
	 * @param DynamicTableManager $table_manager Dynamic table manager.
	 * @param TypeRegistrar       $registrar     Type registrar.
	 * @param FieldSanitizer      $sanitizer     Field sanitizer.
	 * @param RelationService     $relations     Relation service.
	 */
	public function __construct(
		SchemaRepository $repository,
		DynamicTableManager $table_manager,
		TypeRegistrar $registrar,
		FieldSanitizer $sanitizer,
		RelationService $relations
	) {
		$this->repository    = $repository;
		$this->table_manager = $table_manager;
		$this->registrar     = $registrar;
		$this->sanitizer     = $sanitizer;
		$this->relations     = $relations;
	}

	/**
	 * Describe the schema (columns/fields) for a post_type or custom_table target.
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
				'kind'           => 'custom_table',
				'slug'           => $target,
				'singular_label' => (string) $def['singular_label'],
				'plural_label'   => (string) $def['plural_label'],
				'table_name'     => (string) $def['table_name'],
				'fields'         => $columns,
				'saved_views'    => $this->repository->query(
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

		return array(
			'kind'            => 'post_type',
			'slug'            => $target,
			'singular_label'  => $singular,
			'plural_label'    => $plural,
			'native_list_url' => admin_url( 'edit.php?post_type=' . $target ),
			'fields'          => $this->registrar->get_fields_for_target( 'post_type', $target ),
			'saved_views'     => $this->repository->query(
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
	 * Query records for a post_type or custom_table target.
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

		$page             = max( 1, (int) ( $args['page'] ?? 1 ) );
		$per_page         = min( 100, max( 1, (int) ( $args['per_page'] ?? 20 ) ) );
		$status           = sanitize_key( (string) ( $args['status'] ?? '' ) );
		$allowed_statuses = array( 'publish', 'draft', 'pending', 'private', 'future' );
		$post_status      = in_array( $status, $allowed_statuses, true ) ? $status : array( 'publish', 'draft', 'pending', 'private', 'future' );

		$orderby       = sanitize_key( (string) ( $args['orderby'] ?? 'modified' ) );
		$allowed_order = array( 'ID', 'title', 'date', 'modified', 'menu_order' );
		if ( ! in_array( $orderby, $allowed_order, true ) ) {
			$orderby = 'modified';
		}
		$order = strtoupper( (string) ( $args['order'] ?? 'DESC' ) );
		$order = ( 'ASC' === $order ) ? 'ASC' : 'DESC';

		$query_args = array(
			'post_type'      => $target,
			'post_status'    => $post_status,
			'posts_per_page' => $per_page,
			'paged'          => $page,
			'orderby'        => $orderby,
			'order'          => $order,
		);

		if ( ! empty( $args['search'] ) ) {
			$query_args['s'] = sanitize_text_field( (string) $args['search'] );
		}

		$query  = new \WP_Query( $query_args );
		$fields = $this->registrar->get_fields_for_target( 'post_type', $target );
		$items  = array();

		foreach ( $query->posts as $post ) {
			if ( $post instanceof \WP_Post ) {
				$items[] = $this->hydrate_post( $post, $fields );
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
		$fields = $this->registrar->get_fields_for_target( 'post_type', $post->post_type );
		return $this->hydrate_post( $post, $fields );
	}

	/**
	 * Create a new record in either a post type or custom entity table.
	 *
	 * @param string               $kind    Target kind.
	 * @param string               $target  Target slug.
	 * @param array<string, mixed> $payload Payload (`title`, `status`, `content`, `fields`).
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
		return $this->get_record( 'post_type', $target, (int) $post_id );
	}

	/**
	 * Update an existing record.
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
	 * Export records as CSV string or JSON array (Admin Columns Pro parity).
	 *
	 * @param string $kind   Target kind.
	 * @param string $target Target slug.
	 * @param string $format Export format: csv | json.
	 * @return array{filename: string, content_type: string, body: string}|\WP_Error
	 */
	public function export_records( string $kind, string $target, string $format = 'csv' ) {
		$list = $this->list_records(
			$kind,
			$target,
			array(
				'page'     => 1,
				'per_page' => 100,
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
		foreach ( $items as $item ) {
			if ( isset( $item['fields'] ) && is_array( $item['fields'] ) ) {
				foreach ( array_keys( $item['fields'] ) as $k ) {
					$field_keys[ (string) $k ] = true;
				}
			}
		}
		$headers   = array_merge( $headers, array_keys( $field_keys ), array( 'updated_gmt' ) );
		$csv_lines = array( $this->csv_row( $headers ) );

		foreach ( $items as $item ) {
			$row = array();
			foreach ( $headers as $h ) {
				if ( in_array( $h, array( 'id', 'status', 'title', 'updated_gmt' ), true ) ) {
					$val = $item[ $h ] ?? '';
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
	 * Hydrate a WP_Post with its allowlisted custom field values.
	 *
	 * @param \WP_Post                         $post   Post object.
	 * @param array<int, array<string, mixed>> $fields Allowed fields.
	 * @return array<string, mixed>
	 */
	private function hydrate_post( \WP_Post $post, array $fields ): array {
		$field_values = array();
		foreach ( $fields as $field ) {
			$name                  = (string) $field['name'];
			$raw                   = get_post_meta( $post->ID, $name, true );
			$field_values[ $name ] = '' === $raw ? ( $field['default_value'] ?? '' ) : $raw;
		}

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
		);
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
						__( 'Field "%s" is not allowlisted for this target.', 'alkamy-custom-types' ),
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
