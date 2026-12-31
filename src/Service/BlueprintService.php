<?php
/**
 * Starter Blueprints, full Blueprint Export/Import, and ACF/SCF JSON Importer.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\TypeRegistrar;

/**
 * Installs curated starter models and imports/exports portable JSON blueprints or ACF/SCF JSON.
 */
final class BlueprintService {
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
	 * Field sanitizer.
	 *
	 * @var FieldSanitizer
	 */
	private FieldSanitizer $sanitizer;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository    $repository    Schema repository.
	 * @param DynamicTableManager $table_manager Dynamic table manager.
	 * @param FieldSanitizer      $sanitizer     Field sanitizer.
	 */
	public function __construct(
		SchemaRepository $repository,
		DynamicTableManager $table_manager,
		FieldSanitizer $sanitizer
	) {
		$this->repository    = $repository;
		$this->table_manager = $table_manager;
		$this->sanitizer     = $sanitizer;
	}

	/**
	 * Return curated starter blueprints selectable from the Overview screen.
	 *
	 * @return array<int, array<string, mixed>>
	 */
	public function catalog(): array {
		return array(
			array(
				'id'          => 'portfolio',
				'title'       => __( 'Portfolio & Case Studies', 'alkamy-custom-types' ),
				'description' => __( 'Portfolio post type, Industry taxonomy, 6 project fields, and a ready-to-use Admin View.', 'alkamy-custom-types' ),
				'includes'    => array( 'Post Type: Portfolio', 'Taxonomy: Industries', 'Field Group (6 fields)', 'Admin View' ),
			),
			array(
				'id'          => 'team_directory',
				'title'       => __( 'Team & Staff Directory', 'alkamy-custom-types' ),
				'description' => __( 'Team Member post type, Department taxonomy, 5 staff profile fields, and a Team Directory Admin View.', 'alkamy-custom-types' ),
				'includes'    => array( 'Post Type: Team Members', 'Taxonomy: Departments', 'Field Group (5 fields)', 'Admin View' ),
			),
			array(
				'id'          => 'crm_leads_table',
				'title'       => __( 'CRM Leads Custom Table', 'alkamy-custom-types' ),
				'description' => __( 'A dedicated Leads custom table with indexed columns and a pipeline Admin View.', 'alkamy-custom-types' ),
				'includes'    => array( 'Custom Table: CRM Leads', 'Admin View' ),
			),
			array(
				'id'          => 'site_brand_options',
				'title'       => __( 'Site Brand & Contact Options Page', 'alkamy-custom-types' ),
				'description' => __( 'A Brand & Contact settings page with tagline, email, phone, office hours, and announcement fields.', 'alkamy-custom-types' ),
				'includes'    => array( 'Options Page: Brand Settings', 'Field Group (5 fields)' ),
			),
		);
	}

	/**
	 * Install a starter blueprint by ID idempotently.
	 *
	 * @param string $blueprint_id Blueprint identifier.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function install_starter( string $blueprint_id ) {
		$payload = $this->starter_payload( sanitize_key( $blueprint_id ) );
		if ( null === $payload ) {
			return new \WP_Error( 'alkamy_unknown_blueprint', __( 'Unknown starter blueprint.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		return $this->import_blueprint( $payload );
	}

	/**
	 * Export the full Alkamy Custom Types model as a portable JSON blueprint array.
	 *
	 * @return array<string, mixed>
	 */
	public function export_blueprint(): array {
		return array(
			'schema'        => 'alkamy-custom-types/blueprint-v1',
			'version'       => ALKAMY_CUSTOM_TYPES_VERSION,
			'exported_gmt'  => gmdate( 'c' ),
			'post_types'    => $this->repository->all( 'post_types', false ),
			'taxonomies'    => $this->repository->all( 'taxonomies', false ),
			'field_groups'  => $this->repository->all( 'field_groups', false ),
			'options_pages' => $this->repository->all( 'options_pages', false ),
			'tables'        => $this->repository->all( 'tables', false ),
			'views'         => $this->repository->all( 'views', false ),
		);
	}

	/**
	 * Import a portable Alkamy blueprint payload idempotently (updates existing slugs, inserts new ones).
	 *
	 * Gracefully ignores legacy `forms` keys present in v1.x blueprints so older exports
	 * still import Post Types, Taxonomies, Field Groups, Options Pages, Tables, and Views cleanly.
	 *
	 * @param array<string, mixed> $blueprint Blueprint data.
	 * @return array<string, int>
	 */
	public function import_blueprint( array $blueprint ): array {
		$summary = array(
			'post_types'    => 0,
			'taxonomies'    => 0,
			'field_groups'  => 0,
			'options_pages' => 0,
			'tables'        => 0,
			'views'         => 0,
		);

		foreach ( array_keys( $summary ) as $entity ) {
			if ( empty( $blueprint[ $entity ] ) || ! is_array( $blueprint[ $entity ] ) ) {
				continue;
			}
			foreach ( $blueprint[ $entity ] as $item ) {
				if ( ! is_array( $item ) || empty( $item['slug'] ) ) {
					continue;
				}
				unset( $item['id'], $item['created_gmt'], $item['updated_gmt'] );

				if ( 'field_groups' === $entity && isset( $item['fields'] ) && is_array( $item['fields'] ) ) {
					$item['fields'] = $this->sanitizer->normalize_field_definitions( $item['fields'] );
				}

				if ( 'tables' === $entity ) {
					$item['columns']    = $this->table_manager->normalize_columns( is_array( $item['columns'] ?? null ) ? $item['columns'] : array() );
					$item['table_name'] = $this->table_manager->resolve_table_name( (string) $item['slug'] );
				}

				$existing = $this->repository->find_by_slug( $entity, (string) $item['slug'] );
				if ( null !== $existing ) {
					$res = $this->repository->update( $entity, (int) $existing['id'], $item );
				} else {
					$res = $this->repository->create( $entity, $item );
				}

				if ( ! is_wp_error( $res ) ) {
					++$summary[ $entity ];
					if ( 'tables' === $entity ) {
						$this->table_manager->provision( $res );
					}
				}
			}
		}

		if ( $summary['post_types'] > 0 || $summary['taxonomies'] > 0 ) {
			TypeRegistrar::schedule_rewrite_flush();
		}

		return $summary;
	}

	/**
	 * Parse and import an ACF or SCF exported JSON payload (field groups, post types, taxonomies).
	 *
	 * @param array<int|string, mixed> $acf_json Decoded ACF/SCF JSON (list or single object).
	 * @return array<string, int>|\WP_Error
	 */
	public function import_acf_json( array $acf_json ) {
		$items = array_is_list( $acf_json ) ? $acf_json : array( $acf_json );

		$blueprint = array(
			'post_types'   => array(),
			'taxonomies'   => array(),
			'field_groups' => array(),
		);

		foreach ( $items as $item ) {
			if ( ! is_array( $item ) ) {
				continue;
			}
			$key = (string) ( $item['key'] ?? '' );

			if ( str_starts_with( $key, 'ui_options_page_' ) || isset( $item['menu_slug'], $item['page_title'] ) ) {
				$slug = sanitize_key( (string) ( $item['menu_slug'] ?? '' ) );
				if ( '' === $slug || strlen( $slug ) > 64 ) {
					return new \WP_Error( 'alkamy_options_slug', __( 'A settings page needs a valid menu slug.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
				}
				if ( null !== $this->repository->find_by_slug( 'options_pages', $slug ) ) {
					return new \WP_Error( 'alkamy_existing_page', __( 'This settings page already exists. The existing page and values have been retained.', 'alkamy-custom-types' ), array( 'status' => 409 ) );
				}
				// Only a reviewed server-side route may delegate settings to post editors.
				$delegate = 'edit_posts' === ( $item['capability'] ?? '' ) && true === apply_filters( 'alkamy_types_allow_post_editors', false, $slug );
				// Omit values on purpose. Schema imports must never reset saved settings.
				$blueprint['options_pages'][] = array(
					'slug'        => $slug,
					'page_title'  => sanitize_text_field( (string) ( $item['page_title'] ?? $item['title'] ?? $slug ) ),
					'menu_title'  => sanitize_text_field( (string) ( $item['menu_title'] ?? $item['title'] ?? $slug ) ),
					'parent_slug' => $delegate ? 'edit.php' : 'alkamy-custom-types',
					'capability'  => $delegate ? 'edit_posts' : 'manage_options',
					'status'      => 'paused',
				);
				continue;
			}

			if ( 0 === strpos( $key, 'post_type_' ) || isset( $item['post_type'] ) ) {
				$slug = sanitize_key( (string) ( $item['post_type'] ?? $item['key'] ?? '' ) );
				if ( '' !== $slug ) {
					$blueprint['post_types'][] = array(
						'slug'           => substr( $slug, 0, 20 ),
						'singular_label' => sanitize_text_field( (string) ( $item['labels']['singular_name'] ?? $item['title'] ?? ucfirst( $slug ) ) ),
						'plural_label'   => sanitize_text_field( (string) ( $item['labels']['name'] ?? $item['title'] ?? ucfirst( $slug ) . 's' ) ),
						'description'    => sanitize_textarea_field( (string) ( $item['description'] ?? '' ) ),
						'status'         => empty( $item['active'] ) && array_key_exists( 'active', $item ) ? 'paused' : 'active',
						'menu_icon'      => sanitize_text_field( (string) ( $item['menu_icon'] ?? 'dashicons-admin-post' ) ),
						'is_public'      => ! empty( $item['public'] ) ? 1 : 0,
						'show_in_rest'   => array_key_exists( 'show_in_rest', $item ) ? (int) ! empty( $item['show_in_rest'] ) : 1,
						'has_archive'    => ! empty( $item['has_archive'] ) ? 1 : 0,
						'hierarchical'   => ! empty( $item['hierarchical'] ) ? 1 : 0,
						'supports'       => is_array( $item['supports'] ?? null ) ? $item['supports'] : array( 'title', 'editor', 'custom-fields' ),
					);
				}
				continue;
			}

			if ( 0 === strpos( $key, 'taxonomy_' ) || isset( $item['taxonomy'] ) ) {
				$slug = sanitize_key( (string) ( $item['taxonomy'] ?? $item['key'] ?? '' ) );
				if ( '' !== $slug ) {
					$blueprint['taxonomies'][] = array(
						'slug'              => substr( $slug, 0, 32 ),
						'singular_label'    => sanitize_text_field( (string) ( $item['labels']['singular_name'] ?? $item['title'] ?? ucfirst( $slug ) ) ),
						'plural_label'      => sanitize_text_field( (string) ( $item['labels']['name'] ?? $item['title'] ?? ucfirst( $slug ) . 's' ) ),
						'description'       => sanitize_textarea_field( (string) ( $item['description'] ?? '' ) ),
						'status'            => empty( $item['active'] ) && array_key_exists( 'active', $item ) ? 'paused' : 'active',
						'object_types'      => is_array( $item['object_type'] ?? null ) ? $item['object_type'] : array( 'post' ),
						'is_public'         => ! empty( $item['public'] ) ? 1 : 0,
						'show_in_rest'      => array_key_exists( 'show_in_rest', $item ) ? (int) ! empty( $item['show_in_rest'] ) : 1,
						'hierarchical'      => ! empty( $item['hierarchical'] ) ? 1 : 0,
						'show_admin_column' => ! empty( $item['show_admin_column'] ) ? 1 : 0,
					);
				}
				continue;
			}

			if ( 0 === strpos( $key, 'group_' ) || isset( $item['fields'] ) ) {
				$title = sanitize_text_field( (string) ( $item['title'] ?? 'Imported Field Group' ) );
				$slug  = sanitize_key( (string) ( $item['key'] ?? sanitize_title( $title ) ) );
				if ( '' === $slug ) {
					$slug = 'imported_' . substr( md5( $title ), 0, 8 );
				}

				$rules = array();
				if ( ! empty( $item['location'] ) && is_array( $item['location'] ) ) {
					foreach ( $item['location'] as $or_group ) {
						if ( ! is_array( $or_group ) ) {
							continue;
						}
						if ( count( $or_group ) > 1 ) {
							return new \WP_Error( 'alkamy_location_and', __( 'Review combined location conditions before import.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
						}
						foreach ( $or_group as $r ) {
							if ( ! is_array( $r ) || empty( $r['param'] ) ) {
								continue;
							}
							$rules[] = array(
								'param'    => sanitize_key( (string) $r['param'] ),
								'operator' => ( '!=' === ( $r['operator'] ?? '' ) ) ? '!=' : '==',
								'value'    => 'post_category' === $r['param'] ? sanitize_text_field( (string) ( $r['value'] ?? '' ) ) : sanitize_key( (string) ( $r['value'] ?? '' ) ),
							);
						}
					}
				}

				if ( null !== $this->repository->find_by_slug( 'field_groups', substr( $slug, 0, 64 ) ) ) {
					return new \WP_Error( 'alkamy_existing_group', __( 'This group already exists. Review it before replacing the definition.', 'alkamy-custom-types' ), array( 'status' => 409 ) );
				}
				try {
					$mapped_fields = $this->map_siblings( (array) ( $item['fields'] ?? array() ) );
				} catch ( \InvalidArgumentException $error ) {
					return new \WP_Error( 'alkamy_field_review', $error->getMessage(), array( 'status' => 400 ) );
				}

				$blueprint['field_groups'][] = array(
					'slug'           => substr( $slug, 0, 64 ),
					'title'          => $title,
					'description'    => sanitize_textarea_field( (string) ( $item['description'] ?? '' ) ),
					'status'         => 'paused',
					'location_rules' => $rules,
					'fields'         => $mapped_fields,
				);
			}
		}

		if ( empty( $blueprint['options_pages'] ) && empty( $blueprint['post_types'] ) && empty( $blueprint['taxonomies'] ) && empty( $blueprint['field_groups'] ) ) {
			return new \WP_Error( 'alkamy_invalid_acf_json', __( 'No recognizable ACF/SCF post types, taxonomies, or field groups were found in this JSON.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		return $this->import_blueprint( $blueprint );
	}

	/**
	 * Resolve SCF sibling keys before normalisation, including forward references.
	 *
	 * @param array<mixed> $fields Sibling definitions.
	 * @return array<int,array<string,mixed>>
	 * @throws \InvalidArgumentException On a lossy conversion.
	 */
	private function map_siblings( array $fields ): array {
		$names     = array_column( $fields, 'name', 'key' );
		$operators = array(
			'=='         => 'equals',
			'!='         => 'not_equals',
			'>'          => 'gt',
			'<'          => 'lt',
			'==empty'    => 'empty',
			'!=empty'    => 'not_empty',
			'==contains' => 'contains',
		);
		$mapped    = array();
		foreach ( $fields as $field ) {
			if ( ! is_array( $field ) ) {
				throw new \InvalidArgumentException( esc_html__( 'Invalid field definition.', 'alkamy-custom-types' ) );
			}
			$row = $this->map_acf_field( $field );
			if ( ! in_array( $row['type'], array_column( FieldSanitizer::field_types(), 'type' ), true ) ) {
				throw new \InvalidArgumentException( esc_html__( 'Unsupported field type. Review the source group.', 'alkamy-custom-types' ) );
			}
			$groups = empty( $field['conditional_logic'] ) ? array() : $field['conditional_logic'];
			if ( ! is_array( $groups ) || count( $groups ) > 1 ) {
				throw new \InvalidArgumentException( esc_html__( 'Review alternative condition groups before importing.', 'alkamy-custom-types' ) );
			}
			foreach ( (array) ( $groups[0] ?? array() ) as $rule ) {
				$name     = $names[ $rule['field'] ?? '' ] ?? '';
				$operator = $operators[ $rule['operator'] ?? '' ] ?? '';
				if ( ! $name || ! $operator ) {
					throw new \InvalidArgumentException( esc_html__( 'Unresolved field condition.', 'alkamy-custom-types' ) );
				}
				$row['conditional_logic'][] = array(
					'field'    => $name,
					'operator' => $operator,
					'value'    => $rule['value'] ?? '',
				);
			}
			$mapped[] = $row;
		}
		if ( count( $this->sanitizer->normalize_field_definitions( $mapped ) ) !== count( $fields ) ) {
			throw new \InvalidArgumentException( esc_html__( 'Review missing or duplicate field names.', 'alkamy-custom-types' ) );
		}
		return $mapped;
	}

	/**
	 * Translate an ACF/SCF field schema entry to an Alkamy Custom Types field entry.
	 *
	 * @param array<string, mixed> $f ACF field array.
	 * @return array<string, mixed>
	 */
	private function map_acf_field( array $f ): array {
		$acf_type = sanitize_key( (string) ( $f['type'] ?? 'text' ) );
		$type     = match ( $acf_type ) {
			'true_false'       => 'toggle',
			'color_picker'     => 'color',
			'date_picker'      => 'date',
			'date_time_picker' => 'datetime',
			'time_picker'      => 'time',
			'taxonomy'         => 'taxonomy_term',
			'button_group'     => 'radio',
			default            => $acf_type,
		};

		if ( 'select' === $type && ! empty( $f['multiple'] ) ) {
			$type = 'multi_select';
		}

		$list_type = '';
		if ( 'message' === $type && preg_match( '~href="edit[.]php[?]post_type=([a-z0-9_-]{1,20})"~', (string) ( $f['message'] ?? '' ), $match ) ) {
			$list_type = $match[1];
		}
		$sub_fields = $this->map_siblings( (array) ( $f['sub_fields'] ?? array() ) );
		$layout     = in_array( $type, array( 'tab', 'message' ), true );
		return array(
			'key'                  => sanitize_key( (string) ( $f['key'] ?? '' ) ),
			'name'                 => sanitize_key( (string) ( $layout ? ( $f['key'] ?? '' ) : ( $f['name'] ?? '' ) ) ),
			'list_post_type'       => $list_type,
			'multiple'             => 'post_object' === $type && ! empty( $f['multiple'] ),
			'compact_date'         => 'date_picker' === $acf_type,
			'message'              => sanitize_textarea_field( (string) ( $f['message'] ?? '' ) ),
			'return_format'        => sanitize_text_field( (string) ( $f['return_format'] ?? '' ) ),
			'show_in_rest'         => false,
			'label'                => sanitize_text_field( (string) ( $f['label'] ?? '' ) ),
			'type'                 => $type,
			'instructions'         => sanitize_text_field( (string) ( $f['instructions'] ?? '' ) ),
			'placeholder'          => sanitize_text_field( (string) ( $f['placeholder'] ?? '' ) ),
			'default_value'        => is_scalar( $f['default_value'] ?? null ) ? (string) $f['default_value'] : '',
			'required'             => ! empty( $f['required'] ),
			'allow_in_bindings'    => ! empty( $f['allow_in_bindings'] ),
			'preserve_choice_keys' => true,
			'choices'              => is_array( $f['choices'] ?? null ) ? $f['choices'] : array(),
			'min'                  => $f['min'] ?? null,
			'max'                  => $f['max'] ?? null,
			'maxlength'            => $f['maxlength'] ?? null,
			'sub_fields'           => $sub_fields,
		);
	}

	/**
	 * Build a starter blueprint payload by ID.
	 *
	 * @param string $id Starter ID.
	 * @return array<string, mixed>|null
	 */
	private function starter_payload( string $id ): ?array {
		switch ( $id ) {
			case 'portfolio':
				return array(
					'post_types'   => array(
						array(
							'slug'           => 'portfolio',
							'singular_label' => 'Project',
							'plural_label'   => 'Portfolio',
							'description'    => 'Showcase client case studies and completed work.',
							'status'         => 'active',
							'menu_icon'      => 'dashicons-portfolio',
							'is_public'      => 1,
							'show_in_rest'   => 1,
							'has_archive'    => 1,
							'hierarchical'   => 0,
							'supports'       => array( 'title', 'editor', 'thumbnail', 'excerpt', 'custom-fields' ),
							'taxonomies'     => array( 'project_industry' ),
						),
					),
					'taxonomies'   => array(
						array(
							'slug'              => 'project_industry',
							'singular_label'    => 'Industry',
							'plural_label'      => 'Industries',
							'status'            => 'active',
							'object_types'      => array( 'portfolio' ),
							'is_public'         => 1,
							'show_in_rest'      => 1,
							'hierarchical'      => 1,
							'show_admin_column' => 1,
						),
					),
					'field_groups' => array(
						array(
							'slug'           => 'portfolio_details',
							'title'          => 'Project Details',
							'description'    => 'Structured metadata for portfolio case studies.',
							'status'         => 'active',
							'location_rules' => array(
								array(
									'param'    => 'post_type',
									'operator' => '==',
									'value'    => 'portfolio',
								),
							),
							'fields'         => array(
								array(
									'name'              => 'client_name',
									'label'             => 'Client Name',
									'type'              => 'text',
									'required'          => true,
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'project_url',
									'label'             => 'Live URL',
									'type'              => 'url',
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'launch_date',
									'label'             => 'Launch Date',
									'type'              => 'date',
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'project_stage',
									'label'             => 'Stage',
									'type'              => 'select',
									'choices'           => array(
										'discovery'   => 'Discovery',
										'in_progress' => 'In Progress',
										'launched'    => 'Launched',
									),
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'featured_case',
									'label'             => 'Featured',
									'type'              => 'toggle',
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'       => 'deliverables',
									'label'      => 'Deliverables',
									'type'       => 'repeater',
									'sub_fields' => array(
										array(
											'name'  => 'item',
											'label' => 'Deliverable',
											'type'  => 'text',
										),
									),
								),
							),
						),
					),
					'views'        => array(
						array(
							'slug'        => 'portfolio_default',
							'title'       => 'Portfolio Overview',
							'target_kind' => 'post_type',
							'target_slug' => 'portfolio',
							'is_default'  => 1,
							'layout_type' => 'table',
							'columns'     => array( 'title', 'status', 'client_name', 'project_stage', 'launch_date', 'featured_case' ),
						),
					),
				);

			case 'team_directory':
				return array(
					'post_types'   => array(
						array(
							'slug'           => 'team_member',
							'singular_label' => 'Team Member',
							'plural_label'   => 'Team Members',
							'description'    => 'Company leadership and staff profiles.',
							'status'         => 'active',
							'menu_icon'      => 'dashicons-groups',
							'is_public'      => 1,
							'show_in_rest'   => 1,
							'has_archive'    => 1,
							'supports'       => array( 'title', 'editor', 'thumbnail', 'custom-fields' ),
							'taxonomies'     => array( 'department' ),
						),
					),
					'taxonomies'   => array(
						array(
							'slug'              => 'department',
							'singular_label'    => 'Department',
							'plural_label'      => 'Departments',
							'status'            => 'active',
							'object_types'      => array( 'team_member' ),
							'is_public'         => 1,
							'show_in_rest'      => 1,
							'hierarchical'      => 1,
							'show_admin_column' => 1,
						),
					),
					'field_groups' => array(
						array(
							'slug'           => 'team_profile',
							'title'          => 'Staff Profile',
							'status'         => 'active',
							'location_rules' => array(
								array(
									'param'    => 'post_type',
									'operator' => '==',
									'value'    => 'team_member',
								),
							),
							'fields'         => array(
								array(
									'name'              => 'job_title',
									'label'             => 'Job Title',
									'type'              => 'text',
									'required'          => true,
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'work_email',
									'label'             => 'Work Email',
									'type'              => 'email',
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'linkedin_url',
									'label'             => 'LinkedIn URL',
									'type'              => 'url',
									'allow_in_bindings' => true,
								),
								array(
									'name'              => 'location',
									'label'             => 'Office Location',
									'type'              => 'text',
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
								array(
									'name'              => 'is_leadership',
									'label'             => 'Leadership Team',
									'type'              => 'toggle',
									'allow_in_bindings' => true,
									'show_in_dataview'  => true,
								),
							),
						),
					),
					'views'        => array(
						array(
							'slug'        => 'team_default',
							'title'       => 'Team Directory',
							'target_kind' => 'post_type',
							'target_slug' => 'team_member',
							'is_default'  => 1,
							'layout_type' => 'table',
							'columns'     => array( 'title', 'job_title', 'work_email', 'location', 'is_leadership' ),
						),
					),
				);

			case 'crm_leads_table':
				return array(
					'tables' => array(
						array(
							'slug'           => 'leads',
							'singular_label' => 'Lead',
							'plural_label'   => 'CRM Leads',
							'description'    => 'Custom table for inbound sales enquiries.',
							'status'         => 'active',
							'columns'        => array(
								array(
									'name'         => 'full_name',
									'label'        => 'Full Name',
									'type'         => 'string',
									'required'     => true,
									'indexed'      => true,
									'show_in_view' => true,
								),
								array(
									'name'         => 'email',
									'label'        => 'Email',
									'type'         => 'string',
									'required'     => true,
									'indexed'      => true,
									'show_in_view' => true,
								),
								array(
									'name'         => 'company',
									'label'        => 'Company',
									'type'         => 'string',
									'indexed'      => true,
									'show_in_view' => true,
								),
								array(
									'name'         => 'deal_value',
									'label'        => 'Est. Value',
									'type'         => 'decimal',
									'indexed'      => true,
									'show_in_view' => true,
								),
								array(
									'name'          => 'stage',
									'label'         => 'Stage',
									'type'          => 'enum',
									'choices'       => array( 'new', 'qualified', 'proposal', 'won', 'lost' ),
									'default_value' => 'new',
									'indexed'       => true,
									'show_in_view'  => true,
								),
								array(
									'name'         => 'notes',
									'label'        => 'Notes',
									'type'         => 'text',
									'show_in_view' => false,
								),
							),
						),
					),
					'views'  => array(
						array(
							'slug'        => 'leads_pipeline',
							'title'       => 'Leads Pipeline',
							'target_kind' => 'custom_table',
							'target_slug' => 'leads',
							'is_default'  => 1,
							'layout_type' => 'table',
							'columns'     => array( 'full_name', 'email', 'company', 'deal_value', 'stage', 'status' ),
						),
					),
				);

			case 'site_brand_options':
				return array(
					'options_pages' => array(
						array(
							'slug'        => 'brand-settings',
							'page_title'  => 'Brand & Contact Settings',
							'menu_title'  => 'Brand Settings',
							'parent_slug' => 'alkamy-custom-types',
							'capability'  => 'manage_options',
							'status'      => 'active',
							'values'      => array(
								'brand_tagline' => 'Crafted with WordPress.',
								'support_email' => 'hello@example.com',
								'phone_number'  => '+65 6000 0000',
								'office_hours'  => 'Mon–Fri, 9:00 AM – 6:00 PM SGT',
							),
						),
					),
					'field_groups'  => array(
						array(
							'slug'           => 'brand_settings_fields',
							'title'          => 'Brand Identity & Contact',
							'status'         => 'active',
							'location_rules' => array(
								array(
									'param'    => 'options_page',
									'operator' => '==',
									'value'    => 'brand-settings',
								),
							),
							'fields'         => array(
								array(
									'name'              => 'brand_tagline',
									'label'             => 'Brand Tagline',
									'type'              => 'text',
									'allow_in_bindings' => true,
								),
								array(
									'name'              => 'support_email',
									'label'             => 'Support Email',
									'type'              => 'email',
									'allow_in_bindings' => true,
								),
								array(
									'name'              => 'phone_number',
									'label'             => 'Phone Number',
									'type'              => 'text',
									'allow_in_bindings' => true,
								),
								array(
									'name'              => 'office_hours',
									'label'             => 'Office Hours',
									'type'              => 'text',
									'allow_in_bindings' => true,
								),
								array(
									'name'              => 'announcement_enabled',
									'label'             => 'Show Announcement Banner',
									'type'              => 'toggle',
									'allow_in_bindings' => true,
								),
							),
						),
					),
				);

			default:
				return null;
		}
	}
}
