<?php
/**
 * WordPress 6.9+ Abilities API and MCP Adapter registration (private by default).
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Abilities;

use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\BlueprintService;
use Alkamy\CustomTypes\Service\RecordsService;
use Alkamy\CustomTypes\Service\SettingsService;

/**
 * Registers schema and per-target CRUD abilities backed by the shared services and capabilities.
 */
final class AbilitiesRegistrar {
	/**
	 * Ability category slug.
	 */
	public const CATEGORY = 'alkamy-custom-types';

	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

	/**
	 * Records service.
	 *
	 * @var RecordsService
	 */
	private RecordsService $records;

	/**
	 * Blueprint service.
	 *
	 * @var BlueprintService
	 */
	private BlueprintService $blueprints;

	/**
	 * Settings service.
	 *
	 * @var SettingsService
	 */
	private SettingsService $settings;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository $repository Schema repository.
	 * @param RecordsService   $records    Records service.
	 * @param BlueprintService $blueprints Blueprint service.
	 * @param SettingsService  $settings   Settings service.
	 */
	public function __construct(
		SchemaRepository $repository,
		RecordsService $records,
		BlueprintService $blueprints,
		SettingsService $settings
	) {
		$this->repository = $repository;
		$this->records    = $records;
		$this->blueprints = $blueprints;
		$this->settings   = $settings;
	}

	/**
	 * Attach Abilities API hooks.
	 *
	 * @return void
	 */
	public function register_hooks(): void {
		add_action( 'wp_abilities_api_categories_init', array( $this, 'register_category' ) );
		add_action( 'wp_abilities_api_init', array( $this, 'register_abilities' ) );
	}

	/**
	 * Register the `alkamy-custom-types` ability category.
	 *
	 * @return void
	 */
	public function register_category(): void {
		if ( ! function_exists( 'wp_register_ability_category' ) ) {
			return;
		}
		wp_register_ability_category(
			self::CATEGORY,
			array(
				'label'       => __( 'Alkamy Custom Types', 'alkamy-custom-types' ),
				'description' => __( 'Inspect and manage custom post types, custom fields, custom tables, and admin views.', 'alkamy-custom-types' ),
			)
		);
	}

	/**
	 * Register schema and per-target record abilities with opt-in MCP exposure.
	 *
	 * @return void
	 */
	public function register_abilities(): void {
		if ( ! function_exists( 'wp_register_ability' ) ) {
			return;
		}

		$schema_public = $this->settings->is_mcp_public( 'schema' );

		wp_register_ability(
			self::CATEGORY . '/export-blueprint',
			array(
				'label'               => __( 'Export Custom Types Blueprint', 'alkamy-custom-types' ),
				'description'         => __( 'Returns the full Alkamy Custom Types blueprint (post types, taxonomies, field groups, custom tables, options pages, and admin views).', 'alkamy-custom-types' ),
				'category'            => self::CATEGORY,
				'input_schema'        => array(
					'type'                 => 'object',
					'properties'           => array(),
					'additionalProperties' => false,
				),
				'output_schema'       => array( 'type' => 'object' ),
				'permission_callback' => static fn(): bool => current_user_can( Capabilities::READ ) || current_user_can( 'manage_options' ),
				'execute_callback'    => fn(): array => $this->blueprints->export_blueprint(),
				'meta'                => array(
					'annotations' => array(
						'readonly'    => true,
						'destructive' => false,
						'idempotent'  => true,
					),
					'mcp'         => array(
						'public' => $schema_public,
						'type'   => 'tool',
					),
				),
			)
		);

		wp_register_ability(
			self::CATEGORY . '/list-tables',
			array(
				'label'               => __( 'List Custom Tables', 'alkamy-custom-types' ),
				'description'         => __( 'Lists all custom tables and their column definitions.', 'alkamy-custom-types' ),
				'category'            => self::CATEGORY,
				'input_schema'        => array(
					'type'                 => 'object',
					'properties'           => array(),
					'additionalProperties' => false,
				),
				'output_schema'       => array( 'type' => 'array' ),
				'permission_callback' => static fn(): bool => current_user_can( Capabilities::READ ) || current_user_can( 'manage_options' ),
				'execute_callback'    => fn(): array => $this->repository->all( 'tables', false ),
				'meta'                => array(
					'annotations' => array(
						'readonly'    => true,
						'destructive' => false,
						'idempotent'  => true,
					),
					'mcp'         => array(
						'public' => $schema_public,
						'type'   => 'tool',
					),
				),
			)
		);

		// Per-target abilities for active Custom Post Types.
		foreach ( $this->repository->all( 'post_types', true ) as $cpt ) {
			$slug      = sanitize_key( (string) ( $cpt['slug'] ?? '' ) );
			$label     = ! empty( $cpt['plural_label'] ) ? (string) $cpt['plural_label'] : $slug;
			$is_public = $this->settings->is_mcp_public( 'post_type', $slug );
			$this->register_target_abilities( 'post_type', $slug, $label, $is_public );
		}

		// Per-target abilities for active Custom Tables.
		foreach ( $this->repository->all( 'tables', true ) as $table ) {
			$slug      = sanitize_key( (string) ( $table['slug'] ?? '' ) );
			$label     = ! empty( $table['plural_label'] ) ? (string) $table['plural_label'] : $slug;
			$is_public = $this->settings->is_mcp_public( 'table', $slug );
			$this->register_target_abilities( 'custom_table', $slug, $label, $is_public );
		}
	}

	/**
	 * Register list/create/update abilities for one CPT or Custom Table target.
	 *
	 * @param string $kind      Target kind: post_type | custom_table.
	 * @param string $slug      Target slug.
	 * @param string $label     Human label.
	 * @param bool   $is_public Whether opted in for public MCP exposure.
	 * @return void
	 */
	private function register_target_abilities( string $kind, string $slug, string $label, bool $is_public ): void {
		$prefix = 'custom_table' === $kind ? 'table-' : 'cpt-';

		wp_register_ability(
			self::CATEGORY . '/' . $prefix . $slug . '-list',
			array(
				'label'               => sprintf(
					/* translators: %s: entity plural label */
					__( 'List %s Records', 'alkamy-custom-types' ),
					$label
				),
				'description'         => sprintf(
					/* translators: %s: entity plural label */
					__( 'List and search %s records with pagination.', 'alkamy-custom-types' ),
					$label
				),
				'category'            => self::CATEGORY,
				'input_schema'        => array(
					'type'                 => 'object',
					'properties'           => array(
						'search'   => array( 'type' => 'string' ),
						'status'   => array( 'type' => 'string' ),
						'page'     => array(
							'type'    => 'integer',
							'minimum' => 1,
						),
						'per_page' => array(
							'type'    => 'integer',
							'minimum' => 1,
							'maximum' => 100,
						),
					),
					'additionalProperties' => false,
				),
				'output_schema'       => array( 'type' => 'object' ),
				'permission_callback' => static fn(): bool => current_user_can( Capabilities::READ ) || current_user_can( 'manage_options' ),
				'execute_callback'    => fn( array $input = array() ) => $this->records->list_records( $kind, $slug, $input ),
				'meta'                => array(
					'annotations' => array(
						'readonly'    => true,
						'destructive' => false,
						'idempotent'  => true,
					),
					'mcp'         => array(
						'public' => $is_public,
						'type'   => 'tool',
					),
				),
			)
		);

		wp_register_ability(
			self::CATEGORY . '/' . $prefix . $slug . '-create',
			array(
				'label'               => sprintf(
					/* translators: %s: entity plural label */
					__( 'Create %s Record', 'alkamy-custom-types' ),
					$label
				),
				'description'         => sprintf(
					/* translators: %s: entity plural label */
					__( 'Create a new %s record.', 'alkamy-custom-types' ),
					$label
				),
				'category'            => self::CATEGORY,
				'input_schema'        => array(
					'type'                 => 'object',
					'properties'           => array(
						'title'  => array( 'type' => 'string' ),
						'status' => array( 'type' => 'string' ),
						'fields' => array( 'type' => 'object' ),
					),
					'additionalProperties' => false,
				),
				'output_schema'       => array( 'type' => 'object' ),
				'permission_callback' => static fn(): bool => current_user_can( Capabilities::EDIT ) || current_user_can( 'manage_options' ),
				'execute_callback'    => fn( array $input = array() ) => $this->records->create_record( $kind, $slug, $input ),
				'meta'                => array(
					'annotations' => array(
						'readonly'    => false,
						'destructive' => false,
						'idempotent'  => false,
					),
					'mcp'         => array(
						'public' => $is_public,
						'type'   => 'tool',
					),
				),
			)
		);
	}
}
