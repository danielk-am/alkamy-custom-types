<?php
/**
 * Optional loose integration bridge for standalone Alkamy Forms.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Integration;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Service\FieldSanitizer;

/**
 * Exposes active Custom Tables and Field Groups to Alkamy Forms via WordPress hooks
 * without requiring tight coupling between plugins.
 */
final class FormsBridge {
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
	 * Results from recent custom table dispatches, keyed by entry ID.
	 *
	 * @var array<int, array<string, mixed>|\WP_Error>
	 */
	private array $dispatch_results = array();

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository    $repository    Schema repository.
	 * @param DynamicTableManager $table_manager Dynamic table manager.
	 */
	public function __construct(
		SchemaRepository $repository,
		DynamicTableManager $table_manager
	) {
		$this->repository    = $repository;
		$this->table_manager = $table_manager;
	}

	/**
	 * Attach loose integration hooks consumed by Alkamy Forms.
	 *
	 * @return void
	 */
	public function register_hooks(): void {
		add_filter( 'alkamy_forms_external_targets', array( $this, 'filter_external_targets' ), 10, 1 );
		add_action( 'alkamy_forms_dispatch_custom_table', array( $this, 'handle_dispatch_custom_table' ), 10, 4 );
	}

	/**
	 * Expose active Custom Tables and Field Groups to standalone Alkamy Forms.
	 *
	 * @param mixed $targets Existing external target map passed through the filter.
	 * @return array<string, mixed>
	 */
	public function filter_external_targets( $targets ): array {
		$out = is_array( $targets ) ? $targets : array();

		$existing_tables = isset( $out['custom_tables'] ) && is_array( $out['custom_tables'] )
			? $out['custom_tables']
			: array();

		$custom_tables = array();
		foreach ( $this->repository->all( 'tables', true ) as $table ) {
			$slug = sanitize_key( (string) ( $table['slug'] ?? '' ) );
			if ( '' === $slug ) {
				continue;
			}
			$plural   = (string) ( $table['plural_label'] ?? '' );
			$singular = (string) ( $table['singular_label'] ?? '' );
			$title    = '' !== $plural ? $plural : ( '' !== $singular ? $singular : $slug );
			$columns  = $this->table_manager->normalize_columns(
				is_array( $table['columns'] ?? null ) ? $table['columns'] : array()
			);

			$custom_tables[] = array(
				'slug'           => $slug,
				'title'          => $title,
				'singular_label' => $singular,
				'plural_label'   => $plural,
				'table_name'     => (string) ( $table['table_name'] ?? '' ),
				'columns'        => $columns,
			);
		}

		$existing_groups = isset( $out['field_groups'] ) && is_array( $out['field_groups'] )
			? $out['field_groups']
			: array();

		$field_groups = array();
		foreach ( $this->repository->all( 'field_groups', true ) as $group ) {
			$slug = sanitize_key( (string) ( $group['slug'] ?? '' ) );
			if ( '' === $slug ) {
				continue;
			}
			$raw_fields = is_array( $group['fields'] ?? null ) ? $group['fields'] : array();
			$exposable  = array();
			foreach ( $raw_fields as $field ) {
				if ( is_array( $field ) && FieldSanitizer::is_exposable( $field ) ) {
					$exposable[] = $field;
				}
			}

			$field_groups[] = array(
				'id'     => (int) ( $group['id'] ?? 0 ),
				'slug'   => $slug,
				'title'  => ! empty( $group['title'] ) ? (string) $group['title'] : $slug,
				'fields' => $exposable,
			);
		}

		$out['custom_tables'] = array_values( array_merge( $existing_tables, $custom_tables ) );
		$out['field_groups']  = array_values( array_merge( $existing_groups, $field_groups ) );

		return $out;
	}

	/**
	 * Insert a sanitized row into a Custom Table when Alkamy Forms dispatches a submission.
	 *
	 * @param string               $table_slug Target custom table slug.
	 * @param array<string, mixed> $payload    Sanitized submission fields (or wrapper with `fields` key).
	 * @param array<string, mixed> $form       Submitting form metadata.
	 * @param int                  $entry_id   Associated Alkamy Forms entry ID.
	 * @return void
	 */
	public function handle_dispatch_custom_table(
		string $table_slug,
		array $payload,
		array $form = array(),
		int $entry_id = 0
	): void {
		$clean_slug = $this->table_manager->sanitize_identifier( $table_slug, 32 );
		if ( '' === $clean_slug ) {
			return;
		}

		$status = sanitize_key( (string) ( $payload['status'] ?? 'active' ) );
		if ( '' === $status ) {
			$status = 'active';
		}
		$fields = is_array( $payload['fields'] ?? null ) ? $payload['fields'] : $payload;

		$result = $this->table_manager->create_record(
			$clean_slug,
			array(
				'status' => $status,
				'fields' => $fields,
			)
		);

		$this->dispatch_results[ $entry_id ] = $result;

		/**
		 * Fires after Alkamy Custom Types processes a Custom Table dispatch from Alkamy Forms.
		 *
		 * @param string                        $clean_slug Target custom table slug.
		 * @param array<string, mixed>|\WP_Error $result     Created record array or WP_Error.
		 * @param array<string, mixed>          $form       Submitting form metadata.
		 * @param int                           $entry_id   Associated Alkamy Forms entry ID.
		 */
		do_action( 'alkamy_custom_types_forms_dispatched_custom_table', $clean_slug, $result, $form, $entry_id );
	}

	/**
	 * Return the last dispatch result for a given entry ID (useful for diagnostics and tests).
	 *
	 * @param int $entry_id Entry ID passed to handle_dispatch_custom_table().
	 * @return array<string, mixed>|\WP_Error|null
	 */
	public function get_last_dispatch_result( int $entry_id = 0 ) {
		return $this->dispatch_results[ $entry_id ] ?? null;
	}
}
