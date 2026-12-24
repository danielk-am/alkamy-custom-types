<?php
/**
 * Namespaced REST API controller (`alkamy-custom-types/v1`).
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Rest;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\TypeRegistrar;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\BlueprintService;
use Alkamy\CustomTypes\Service\FieldSanitizer;
use Alkamy\CustomTypes\Service\FormService;
use Alkamy\CustomTypes\Service\RecordsService;
use Alkamy\CustomTypes\Service\SettingsService;
use WP_Error;
use WP_REST_Controller;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

/**
 * Exposes CRUD, Records DataViews, Exports, Blueprints, Forms, and Settings over REST.
 */
final class RestController extends WP_REST_Controller {
	/**
	 * REST API namespace.
	 */
	public const API_NAMESPACE = 'alkamy-custom-types/v1';

	/**
	 * Map REST collection paths to repository entity keys.
	 *
	 * @var array<string, string>
	 */
	private const ENTITY_ROUTES = array(
		'post-types'    => 'post_types',
		'taxonomies'    => 'taxonomies',
		'field-groups'  => 'field_groups',
		'options-pages' => 'options_pages',
		'tables'        => 'tables',
		'views'         => 'views',
		'forms'         => 'forms',
		'entries'       => 'entries',
	);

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
	 * Form service.
	 *
	 * @var FormService
	 */
	private FormService $forms;

	/**
	 * Field sanitizer.
	 *
	 * @var FieldSanitizer
	 */
	private FieldSanitizer $sanitizer;

	/**
	 * Settings service.
	 *
	 * @var SettingsService
	 */
	private SettingsService $settings;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository    $repository    Schema repository.
	 * @param DynamicTableManager $table_manager Dynamic table manager.
	 * @param TypeRegistrar       $registrar     Type registrar.
	 * @param RecordsService      $records       Records service.
	 * @param BlueprintService    $blueprints    Blueprint service.
	 * @param FormService         $forms         Form service.
	 * @param FieldSanitizer      $sanitizer     Field sanitizer.
	 * @param SettingsService     $settings      Settings service.
	 */
	public function __construct(
		SchemaRepository $repository,
		DynamicTableManager $table_manager,
		TypeRegistrar $registrar,
		RecordsService $records,
		BlueprintService $blueprints,
		FormService $forms,
		FieldSanitizer $sanitizer,
		SettingsService $settings
	) {
		$this->namespace     = self::API_NAMESPACE;
		$this->repository    = $repository;
		$this->table_manager = $table_manager;
		$this->registrar     = $registrar;
		$this->records       = $records;
		$this->blueprints    = $blueprints;
		$this->forms         = $forms;
		$this->sanitizer     = $sanitizer;
		$this->settings      = $settings;
	}

	/**
	 * Register all REST routes on rest_api_init.
	 *
	 * @return void
	 */
	public function register_routes(): void {
		// Overview summary & field catalog.
		register_rest_route(
			$this->namespace,
			'/overview',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_overview' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
			)
		);

		// Standard schema collections CRUD.
		foreach ( self::ENTITY_ROUTES as $route => $entity ) {
			$write_cap = ( 'tables' === $entity ) ? Capabilities::MANAGE_TABLES : Capabilities::EDIT;

			register_rest_route(
				$this->namespace,
				'/' . $route,
				array(
					array(
						'methods'             => WP_REST_Server::READABLE,
						'callback'            => fn( WP_REST_Request $req ) => $this->list_entity( $entity, $req ),
						'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
					),
					array(
						'methods'             => WP_REST_Server::CREATABLE,
						'callback'            => fn( WP_REST_Request $req ) => $this->create_entity( $entity, $req ),
						'permission_callback' => fn() => $this->check_cap( $write_cap ),
					),
				)
			);

			register_rest_route(
				$this->namespace,
				'/' . $route . '/(?P<id>\d+)',
				array(
					array(
						'methods'             => WP_REST_Server::READABLE,
						'callback'            => fn( WP_REST_Request $req ) => $this->get_entity( $entity, $req ),
						'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
					),
					array(
						'methods'             => WP_REST_Server::EDITABLE,
						'callback'            => fn( WP_REST_Request $req ) => $this->update_entity( $entity, $req ),
						'permission_callback' => fn() => $this->check_cap( $write_cap ),
					),
					array(
						'methods'             => WP_REST_Server::DELETABLE,
						'callback'            => fn( WP_REST_Request $req ) => $this->delete_entity( $entity, $req ),
						'permission_callback' => fn() => $this->check_cap( Capabilities::DELETE ),
					),
				)
			);
		}

		// Provision / migrate a custom entity table via dbDelta().
		register_rest_route(
			$this->namespace,
			'/tables/(?P<slug>[a-z0-9_-]+)/provision',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'provision_table' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::MANAGE_TABLES ),
			)
		);

		// Options Page values read & save.
		register_rest_route(
			$this->namespace,
			'/options-pages/(?P<slug>[a-z0-9_-]+)/values',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_options_values' ),
					'permission_callback' => fn( WP_REST_Request $req ) => $this->check_options_cap( $req ),
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'callback'            => array( $this, 'save_options_values' ),
					'permission_callback' => fn( WP_REST_Request $req ) => $this->check_options_cap( $req ),
				),
			)
		);

		// Unified Records DataViews backend for post_type and custom_table.
		register_rest_route(
			$this->namespace,
			'/records/(?P<kind>post_type|custom_table)/(?P<target>[a-z0-9_-]+)/schema',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'describe_records_target' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
			)
		);

		register_rest_route(
			$this->namespace,
			'/records/(?P<kind>post_type|custom_table)/(?P<target>[a-z0-9_-]+)/export',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'export_records' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
			)
		);

		register_rest_route(
			$this->namespace,
			'/records/(?P<kind>post_type|custom_table)/(?P<target>[a-z0-9_-]+)',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'list_records' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'callback'            => array( $this, 'create_record' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::EDIT ),
				),
			)
		);

		register_rest_route(
			$this->namespace,
			'/records/(?P<kind>post_type|custom_table)/(?P<target>[a-z0-9_-]+)/(?P<id>\d+)',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_record' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'callback'            => array( $this, 'update_record' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::EDIT ),
				),
				array(
					'methods'             => WP_REST_Server::DELETABLE,
					'callback'            => array( $this, 'delete_record' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::DELETE ),
				),
			)
		);

		// Unified Editor context for all dedicated WPDS editor screens.
		register_rest_route(
			$this->namespace,
			'/editor-context',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_form_editor_context' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
			)
		);

		// Form Editor context (alias kept for backwards compatibility).
		register_rest_route(
			$this->namespace,
			'/forms/editor-context',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_form_editor_context' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
			)
		);

		// Frontend form submission endpoint (honors per-form access restrictions, honeypot, rate limit).
		register_rest_route(
			$this->namespace,
			'/forms/(?P<slug>[a-z0-9_-]+)/submit',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'submit_form' ),
				'permission_callback' => array( $this, 'check_form_submit_permission' ),
			)
		);

		// Blueprints & ACF/SCF JSON importer.
		register_rest_route(
			$this->namespace,
			'/blueprints',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_blueprints' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::READ ),
			)
		);
		register_rest_route(
			$this->namespace,
			'/blueprints/install',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'install_starter_blueprint' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::MANAGE ),
			)
		);
		register_rest_route(
			$this->namespace,
			'/blueprints/import',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'import_blueprint' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::MANAGE ),
			)
		);
		register_rest_route(
			$this->namespace,
			'/blueprints/import-acf',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'import_acf_json' ),
				'permission_callback' => fn() => $this->check_cap( Capabilities::MANAGE ),
			)
		);

		// Plugin Settings & MCP opt-in.
		register_rest_route(
			$this->namespace,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'callback'            => array( $this, 'get_settings' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::MANAGE ),
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'callback'            => array( $this, 'update_settings' ),
					'permission_callback' => fn() => $this->check_cap( Capabilities::MANAGE ),
				),
			)
		);
	}

	/**
	 * Enforce authenticated user + specific Alkamy capability.
	 *
	 * @param string $cap Required capability.
	 * @return true|WP_Error
	 */
	public function check_cap( string $cap ) {
		if ( ! is_user_logged_in() ) {
			return new WP_Error( 'rest_not_logged_in', __( 'Authentication required.', 'alkamy-custom-types' ), array( 'status' => 401 ) );
		}
		if ( ! current_user_can( $cap ) && ! current_user_can( 'manage_options' ) ) {
			return new WP_Error( 'rest_forbidden', __( 'You do not have permission to perform this action.', 'alkamy-custom-types' ), array( 'status' => 403 ) );
		}
		return true;
	}

	/**
	 * Check permission for reading/saving a specific Options Page.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return true|WP_Error
	 */
	public function check_options_cap( WP_REST_Request $request ) {
		if ( ! is_user_logged_in() ) {
			return new WP_Error( 'rest_not_logged_in', __( 'Authentication required.', 'alkamy-custom-types' ), array( 'status' => 401 ) );
		}
		$slug = sanitize_key( (string) $request->get_param( 'slug' ) );
		$page = $this->repository->find_by_slug( 'options_pages', $slug );
		$cap  = ( is_array( $page ) && ! empty( $page['capability'] ) ) ? sanitize_key( (string) $page['capability'] ) : 'manage_options';
		if ( ! current_user_can( $cap ) && ! current_user_can( Capabilities::MANAGE ) ) {
			return new WP_Error( 'rest_forbidden', __( 'You do not have permission to manage this options page.', 'alkamy-custom-types' ), array( 'status' => 403 ) );
		}
		return true;
	}

	/**
	 * Permission callback for frontend form submission; checks form existence and access rules.
	 *
	 * @param WP_REST_Request $request REST request.
	 * @return true|WP_Error
	 */
	public function check_form_submit_permission( WP_REST_Request $request ) {
		$slug = sanitize_key( (string) $request->get_param( 'slug' ) );
		$form = $this->repository->find_by_slug( 'forms', $slug );
		if ( null === $form ) {
			return new WP_Error( 'alkamy_form_not_found', __( 'Form not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		return $this->forms->check_access( $form );
	}

	/**
	 * GET /overview — summary counts, starter blueprints, field types, and registered targets.
	 *
	 * @return WP_REST_Response
	 */
	public function get_overview(): WP_REST_Response {
		$tables = $this->repository->all( 'tables', false );
		foreach ( $tables as &$t ) {
			$t['row_count']   = $this->table_manager->count_records( (string) $t['slug'] );
			$t['provisioned'] = $this->table_manager->table_exists( (string) $t['table_name'] );
		}
		unset( $t );

		return new WP_REST_Response(
			array(
				'counts'        => $this->repository->counts(),
				'starters'      => $this->blueprints->catalog(),
				'field_types'   => FieldSanitizer::field_types(),
				'column_types'  => array_keys( DynamicTableManager::COLUMN_TYPES ),
				'post_types'    => $this->repository->all( 'post_types', false ),
				'tables'        => $tables,
				'options_pages' => $this->repository->all( 'options_pages', false ),
				'forms'         => $this->repository->all( 'forms', false ),
				'wp_post_types' => $this->available_post_types(),
			),
			200
		);
	}

	/**
	 * List schema collection rows with X-WP-Total headers.
	 *
	 * @param string          $entity  Entity key.
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	private function list_entity( string $entity, WP_REST_Request $request ): WP_REST_Response {
		$result = $this->repository->query(
			$entity,
			array(
				'search'      => (string) $request->get_param( 'search' ),
				'status'      => (string) $request->get_param( 'status' ),
				'target_kind' => (string) $request->get_param( 'target_kind' ),
				'target_slug' => (string) $request->get_param( 'target_slug' ),
				'form_id'     => (int) $request->get_param( 'form_id' ),
				'form_slug'   => (string) $request->get_param( 'form_slug' ),
				'orderby'     => ! empty( $request->get_param( 'orderby' ) ) ? (string) $request->get_param( 'orderby' ) : 'updated_gmt',
				'order'       => ! empty( $request->get_param( 'order' ) ) ? (string) $request->get_param( 'order' ) : 'DESC',
				'page'        => ! empty( $request->get_param( 'page' ) ) ? (int) $request->get_param( 'page' ) : 1,
				'per_page'    => ! empty( $request->get_param( 'per_page' ) ) ? (int) $request->get_param( 'per_page' ) : 20,
			)
		);

		$items = $result['items'];
		if ( 'tables' === $entity ) {
			foreach ( $items as &$t ) {
				$t['row_count']   = $this->table_manager->count_records( (string) $t['slug'] );
				$t['provisioned'] = $this->table_manager->table_exists( (string) $t['table_name'] );
			}
			unset( $t );
		}

		$response = new WP_REST_Response(
			array(
				'items'       => $items,
				'total'       => $result['total'],
				'total_pages' => $result['total_pages'],
			),
			200
		);
		$response->header( 'X-WP-Total', (string) $result['total'] );
		$response->header( 'X-WP-TotalPages', (string) $result['total_pages'] );
		return $response;
	}

	/**
	 * Fetch single schema entity by ID.
	 *
	 * @param string          $entity  Entity key.
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	private function get_entity( string $entity, WP_REST_Request $request ) {
		$row = $this->repository->find( $entity, (int) $request->get_param( 'id' ) );
		if ( null === $row ) {
			return new WP_Error( 'alkamy_not_found', __( 'Item not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		if ( 'tables' === $entity ) {
			$row['row_count']   = $this->table_manager->count_records( (string) $row['slug'] );
			$row['provisioned'] = $this->table_manager->table_exists( (string) $row['table_name'] );
			global $wpdb;
			$ddl        = $this->table_manager->build_ddl( $row, $wpdb->get_charset_collate() );
			$row['ddl'] = is_wp_error( $ddl ) ? '' : $ddl;
		}
		return new WP_REST_Response( $row, 200 );
	}

	/**
	 * Create a schema entity row (and provision table / schedule rewrite flush as needed).
	 *
	 * @param string          $entity  Entity key.
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	private function create_entity( string $entity, WP_REST_Request $request ) {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			$body = $request->get_params();
		}

		if ( 'field_groups' === $entity && isset( $body['fields'] ) && is_array( $body['fields'] ) ) {
			$body['fields'] = $this->sanitizer->normalize_field_definitions( $body['fields'] );
		}

		if ( 'tables' === $entity ) {
			$body['columns']    = $this->table_manager->normalize_columns( is_array( $body['columns'] ?? null ) ? $body['columns'] : array() );
			$body['table_name'] = $this->table_manager->resolve_table_name( (string) ( $body['slug'] ?? '' ) );
		}

		if ( 'forms' === $entity && isset( $body['settings']['custom_fields'] ) && is_array( $body['settings']['custom_fields'] ) ) {
			$body['settings']['custom_fields'] = $this->sanitizer->normalize_field_definitions( $body['settings']['custom_fields'] );
		}

		$created = $this->repository->create( $entity, $body );
		if ( is_wp_error( $created ) ) {
			return $created;
		}

		if ( in_array( $entity, array( 'post_types', 'taxonomies' ), true ) ) {
			TypeRegistrar::schedule_rewrite_flush();
		} elseif ( 'tables' === $entity ) {
			$prov                   = $this->table_manager->provision( $created );
			$created['provisioned'] = ! is_wp_error( $prov ) && ! empty( $prov['provisioned'] );
			$created['row_count']   = 0;
		}

		return new WP_REST_Response( $created, 201 );
	}

	/**
	 * Update a schema entity row.
	 *
	 * @param string          $entity  Entity key.
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	private function update_entity( string $entity, WP_REST_Request $request ) {
		$id   = (int) $request->get_param( 'id' );
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			$body = $request->get_params();
		}

		if ( 'field_groups' === $entity && isset( $body['fields'] ) && is_array( $body['fields'] ) ) {
			$body['fields'] = $this->sanitizer->normalize_field_definitions( $body['fields'] );
		}

		if ( 'tables' === $entity ) {
			if ( isset( $body['columns'] ) && is_array( $body['columns'] ) ) {
				$body['columns'] = $this->table_manager->normalize_columns( $body['columns'] );
			}
			$existing = $this->repository->find( 'tables', $id );
			if ( null !== $existing ) {
				$body['schema_version'] = (int) $existing['schema_version'] + 1;
				$slug                   = (string) ( $body['slug'] ?? $existing['slug'] );
				$body['table_name']     = $this->table_manager->resolve_table_name( $slug );
			}
		}

		if ( 'forms' === $entity && isset( $body['settings']['custom_fields'] ) && is_array( $body['settings']['custom_fields'] ) ) {
			$body['settings']['custom_fields'] = $this->sanitizer->normalize_field_definitions( $body['settings']['custom_fields'] );
		}

		$updated = $this->repository->update( $entity, $id, $body );
		if ( is_wp_error( $updated ) ) {
			return $updated;
		}

		if ( in_array( $entity, array( 'post_types', 'taxonomies' ), true ) ) {
			TypeRegistrar::schedule_rewrite_flush();
		} elseif ( 'tables' === $entity ) {
			$prov                   = $this->table_manager->provision( $updated );
			$updated['provisioned'] = ! is_wp_error( $prov ) && ! empty( $prov['provisioned'] );
			$updated['row_count']   = $this->table_manager->count_records( (string) $updated['slug'] );
		}

		return new WP_REST_Response( $updated, 200 );
	}

	/**
	 * Delete a schema entity row.
	 *
	 * @param string          $entity  Entity key.
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	private function delete_entity( string $entity, WP_REST_Request $request ) {
		$res = $this->repository->delete( $entity, (int) $request->get_param( 'id' ) );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		if ( in_array( $entity, array( 'post_types', 'taxonomies' ), true ) ) {
			TypeRegistrar::schedule_rewrite_flush();
		}
		return new WP_REST_Response( array( 'deleted' => true ), 200 );
	}

	/**
	 * POST /tables/{slug}/provision — run dbDelta() on a custom entity table.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function provision_table( WP_REST_Request $request ) {
		$slug = sanitize_key( (string) $request->get_param( 'slug' ) );
		$def  = $this->repository->find_by_slug( 'tables', $slug );
		if ( null === $def ) {
			return new WP_Error( 'alkamy_table_not_found', __( 'Custom table definition not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		$res = $this->table_manager->provision( $def );
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		return new WP_REST_Response( $res, 200 );
	}

	/**
	 * GET /options-pages/{slug}/values — read Options Page schema and stored values.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_options_values( WP_REST_Request $request ) {
		$slug = sanitize_key( (string) $request->get_param( 'slug' ) );
		$page = $this->repository->find_by_slug( 'options_pages', $slug );
		if ( null === $page ) {
			return new WP_Error( 'alkamy_options_not_found', __( 'Options page not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}
		return new WP_REST_Response(
			array(
				'page'   => $page,
				'fields' => $this->registrar->get_fields_for_target( 'options_page', $slug ),
				'values' => is_array( $page['values'] ?? null ) ? $page['values'] : array(),
			),
			200
		);
	}

	/**
	 * PUT /options-pages/{slug}/values — validate & persist Options Page values.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function save_options_values( WP_REST_Request $request ) {
		$slug = sanitize_key( (string) $request->get_param( 'slug' ) );
		$page = $this->repository->find_by_slug( 'options_pages', $slug );
		if ( null === $page ) {
			return new WP_Error( 'alkamy_options_not_found', __( 'Options page not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$body     = $request->get_json_params();
		$incoming = is_array( $body['values'] ?? null ) ? $body['values'] : ( is_array( $body ) ? $body : array() );
		$fields   = $this->registrar->get_fields_for_target( 'options_page', $slug );
		$clean    = is_array( $page['values'] ?? null ) ? $page['values'] : array();

		foreach ( $fields as $field ) {
			$name = (string) $field['name'];
			if ( ! array_key_exists( $name, $incoming ) ) {
				continue;
			}
			$sanitized = $this->sanitizer->sanitize_value( $field, $incoming[ $name ] );
			if ( is_wp_error( $sanitized ) ) {
				return $sanitized;
			}
			$clean[ $name ] = $sanitized;
		}

		$updated = $this->repository->update( 'options_pages', (int) $page['id'], array( 'values' => $clean ) );
		if ( is_wp_error( $updated ) ) {
			return $updated;
		}

		return new WP_REST_Response(
			array(
				'page'   => $updated,
				'values' => $updated['values'],
			),
			200
		);
	}

	/**
	 * GET /records/{kind}/{target}/schema.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function describe_records_target( WP_REST_Request $request ) {
		$res = $this->records->describe_target( (string) $request->get_param( 'kind' ), (string) $request->get_param( 'target' ) );
		return is_wp_error( $res ) ? $res : new WP_REST_Response( $res, 200 );
	}

	/**
	 * GET /records/{kind}/{target}.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function list_records( WP_REST_Request $request ) {
		$raw_filters = $request->get_param( 'filters' );
		$filters     = array();
		if ( is_string( $raw_filters ) && '' !== $raw_filters ) {
			$decoded = json_decode( $raw_filters, true );
			if ( is_array( $decoded ) ) {
				$filters = $decoded;
			}
		} elseif ( is_array( $raw_filters ) ) {
			$filters = $raw_filters;
		}

		$res = $this->records->list_records(
			(string) $request->get_param( 'kind' ),
			(string) $request->get_param( 'target' ),
			array(
				'search'   => (string) $request->get_param( 'search' ),
				'status'   => (string) $request->get_param( 'status' ),
				'filters'  => $filters,
				'orderby'  => (string) $request->get_param( 'orderby' ),
				'order'    => (string) $request->get_param( 'order' ),
				'page'     => ! empty( $request->get_param( 'page' ) ) ? (int) $request->get_param( 'page' ) : 1,
				'per_page' => ! empty( $request->get_param( 'per_page' ) ) ? (int) $request->get_param( 'per_page' ) : 20,
			)
		);
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$response = new WP_REST_Response( $res, 200 );
		$response->header( 'X-WP-Total', (string) $res['total'] );
		$response->header( 'X-WP-TotalPages', (string) $res['total_pages'] );
		return $response;
	}

	/**
	 * GET /records/{kind}/{target}/{id}.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function get_record( WP_REST_Request $request ) {
		$res = $this->records->get_record(
			(string) $request->get_param( 'kind' ),
			(string) $request->get_param( 'target' ),
			(int) $request->get_param( 'id' )
		);
		return is_wp_error( $res ) ? $res : new WP_REST_Response( $res, 200 );
	}

	/**
	 * POST /records/{kind}/{target}.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function create_record( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		$res  = $this->records->create_record(
			(string) $request->get_param( 'kind' ),
			(string) $request->get_param( 'target' ),
			is_array( $body ) ? $body : array()
		);
		return is_wp_error( $res ) ? $res : new WP_REST_Response( $res, 201 );
	}

	/**
	 * PUT/PATCH /records/{kind}/{target}/{id}.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function update_record( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		$res  = $this->records->update_record(
			(string) $request->get_param( 'kind' ),
			(string) $request->get_param( 'target' ),
			(int) $request->get_param( 'id' ),
			is_array( $body ) ? $body : array()
		);
		return is_wp_error( $res ) ? $res : new WP_REST_Response( $res, 200 );
	}

	/**
	 * DELETE /records/{kind}/{target}/{id}.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function delete_record( WP_REST_Request $request ) {
		$res = $this->records->delete_record(
			(string) $request->get_param( 'kind' ),
			(string) $request->get_param( 'target' ),
			(int) $request->get_param( 'id' )
		);
		return is_wp_error( $res ) ? $res : new WP_REST_Response( array( 'deleted' => true ), 200 );
	}

	/**
	 * GET /records/{kind}/{target}/export?format=csv|json.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function export_records( WP_REST_Request $request ) {
		$raw_filters = $request->get_param( 'filters' );
		$filters     = array();
		if ( is_string( $raw_filters ) && '' !== $raw_filters ) {
			$decoded = json_decode( $raw_filters, true );
			if ( is_array( $decoded ) ) {
				$filters = $decoded;
			}
		} elseif ( is_array( $raw_filters ) ) {
			$filters = $raw_filters;
		}
		$res = $this->records->export_records(
			(string) $request->get_param( 'kind' ),
			(string) $request->get_param( 'target' ),
			! empty( $request->get_param( 'format' ) ) ? (string) $request->get_param( 'format' ) : 'csv',
			array(
				'search'  => (string) $request->get_param( 'search' ),
				'filters' => $filters,
				'orderby' => (string) $request->get_param( 'orderby' ),
				'order'   => (string) $request->get_param( 'order' ),
			)
		);
		return is_wp_error( $res ) ? $res : new WP_REST_Response( $res, 200 );
	}

	/**
	 * GET /forms/editor-context — real pickers payload for the 2-column Visual Form Editor.
	 *
	 * @return WP_REST_Response
	 */
	public function get_form_editor_context(): WP_REST_Response {
		global $wpdb;
		return new WP_REST_Response(
			array(
				'field_groups'  => $this->repository->all( 'field_groups', false ),
				'post_types'    => $this->repository->all( 'post_types', false ),
				'wp_post_types' => $this->available_post_types(),
				'taxonomies'    => $this->repository->all( 'taxonomies', false ),
				'wp_taxonomies' => $this->available_taxonomies(),
				'options_pages' => $this->repository->all( 'options_pages', false ),
				'tables'        => $this->repository->all( 'tables', false ),
				'field_types'   => FieldSanitizer::field_types(),
				'table_prefix'  => $wpdb->prefix . DynamicTableManager::ENTITY_TABLE_PREFIX,
				'site_url'      => function_exists( 'home_url' ) ? home_url( '/' ) : 'https://example.test/',
			),
			200
		);
	}

	/**
	 * POST /forms/{slug}/submit.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function submit_form( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			$body = $request->get_params();
		}
		$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$res = $this->forms->submit( (string) $request->get_param( 'slug' ), $body, $ip );
		return is_wp_error( $res ) ? $res : new WP_REST_Response( $res, 201 );
	}

	/**
	 * GET /blueprints — catalog + live blueprint JSON export.
	 *
	 * @return WP_REST_Response
	 */
	public function get_blueprints(): WP_REST_Response {
		return new WP_REST_Response(
			array(
				'starters' => $this->blueprints->catalog(),
				'export'   => $this->blueprints->export_blueprint(),
			),
			200
		);
	}

	/**
	 * POST /blueprints/install.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function install_starter_blueprint( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		$id   = sanitize_key( (string) ( $body['id'] ?? $request->get_param( 'id' ) ?? '' ) );
		$res  = $this->blueprints->install_starter( $id );
		return is_wp_error( $res ) ? $res : new WP_REST_Response( array( 'installed' => $res ), 200 );
	}

	/**
	 * POST /blueprints/import.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function import_blueprint( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			return new WP_Error( 'alkamy_invalid_json', __( 'Invalid blueprint JSON payload.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}
		$payload = is_array( $body['blueprint'] ?? null ) ? $body['blueprint'] : $body;
		return new WP_REST_Response( array( 'imported' => $this->blueprints->import_blueprint( $payload ) ), 200 );
	}

	/**
	 * POST /blueprints/import-acf.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public function import_acf_json( WP_REST_Request $request ) {
		$body = $request->get_json_params();
		if ( ! is_array( $body ) ) {
			return new WP_Error( 'alkamy_invalid_json', __( 'Invalid ACF/SCF JSON payload.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}
		$payload = isset( $body['acf_json'] ) && is_array( $body['acf_json'] ) ? $body['acf_json'] : $body;
		$res     = $this->blueprints->import_acf_json( $payload );
		return is_wp_error( $res ) ? $res : new WP_REST_Response( array( 'imported' => $res ), 200 );
	}

	/**
	 * GET /settings.
	 *
	 * @return WP_REST_Response
	 */
	public function get_settings(): WP_REST_Response {
		return new WP_REST_Response(
			array(
				'settings'      => $this->settings->get(),
				'post_types'    => $this->repository->all( 'post_types', false ),
				'wp_post_types' => $this->available_post_types(),
				'tables'        => $this->repository->all( 'tables', false ),
				'forms'         => $this->repository->all( 'forms', false ),
			),
			200
		);
	}

	/**
	 * PUT /settings.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public function update_settings( WP_REST_Request $request ): WP_REST_Response {
		$body    = $request->get_json_params();
		$updated = $this->settings->update( is_array( $body ) ? $body : array() );
		return new WP_REST_Response( array( 'settings' => $updated ), 200 );
	}

	/**
	 * Return public/show_ui WordPress post types for pickers.
	 *
	 * @return array<int, array{slug: string, label: string}>
	 */
	private function available_post_types(): array {
		if ( ! function_exists( 'get_post_types' ) ) {
			return array();
		}
		$objs = get_post_types( array( 'show_ui' => true ), 'objects' );
		$out  = array();
		foreach ( $objs as $pt ) {
			if ( is_object( $pt ) && ! in_array( $pt->name, array( 'attachment', 'wp_navigation', 'wp_block' ), true ) ) {
				$out[] = array(
					'slug'  => (string) $pt->name,
					'label' => (string) ( $pt->labels->name ?? $pt->name ),
				);
			}
		}
		return $out;
	}

	/**
	 * Return public/show_ui WordPress taxonomies for pickers.
	 *
	 * @return array<int, array{slug: string, label: string}>
	 */
	private function available_taxonomies(): array {
		if ( ! function_exists( 'get_taxonomies' ) ) {
			return array();
		}
		$objs = get_taxonomies( array( 'show_ui' => true ), 'objects' );
		$out  = array();
		foreach ( $objs as $tax ) {
			if ( is_object( $tax ) ) {
				$out[] = array(
					'slug'  => (string) $tax->name,
					'label' => (string) ( $tax->labels->name ?? $tax->name ),
				);
			}
		}
		return $out;
	}
}
