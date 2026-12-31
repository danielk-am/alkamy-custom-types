<?php
/**
 * Core unit tests for Alkamy Custom Types schema, dynamic tables, sanitizer, settings, blueprints, and FormsBridge.
 *
 * @package Alkamy\CustomTypes\Tests
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Tests\Unit;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\Database\SchemaManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\FormsBridge;
use Alkamy\CustomTypes\Integration\TypeRegistrar;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\BlueprintService;
use Alkamy\CustomTypes\Service\FieldSanitizer;
use Alkamy\CustomTypes\Service\RelationService;
use Alkamy\CustomTypes\Service\SettingsService;
use PHPUnit\Framework\TestCase;

final class CoreEngineTest extends TestCase {
	private mixed $original_wpdb;

	protected function setUp(): void {
		$this->original_wpdb              = $GLOBALS['wpdb'];
		$GLOBALS['alkamy_test_options']   = array();
		$GLOBALS['alkamy_test_logged_in'] = false;
		$GLOBALS['alkamy_test_caps']      = array();
		$GLOBALS['alkamy_test_hooks']     = array();
	}

	protected function tearDown(): void {
		$GLOBALS['wpdb'] = $this->original_wpdb;
	}

	public function test_schema_manager_defines_seven_readable_dbdelta_tables_without_forms_or_entries(): void {
		$suffixes = SchemaManager::table_suffixes();
		$this->assertCount( 7, $suffixes );
		$this->assertArrayNotHasKey( 'forms', $suffixes );
		$this->assertArrayNotHasKey( 'entries', $suffixes );

		foreach ( array( 'post_types', 'taxonomies', 'field_groups', 'options_pages', 'tables', 'views', 'relations' ) as $key ) {
			$this->assertArrayHasKey( $key, $suffixes );
		}

		foreach ( $suffixes as $suffix ) {
			$this->assertStringStartsWith( 'alkamy_types_', $suffix );
			$this->assertLessThanOrEqual( 48, strlen( $suffix ) );
		}

		$sqls = SchemaManager::get_schema_sql( 'wp_', 'DEFAULT CHARACTER SET utf8mb4' );
		$this->assertCount( 7, $sqls );
		$this->assertArrayNotHasKey( 'forms', $sqls );
		$this->assertArrayNotHasKey( 'entries', $sqls );
		foreach ( $sqls as $ddl ) {
			$this->assertStringContainsString( 'PRIMARY KEY  (id)', $ddl );
			$this->assertStringContainsString( 'DEFAULT CHARACTER SET utf8mb4', $ddl );
		}
	}

	public function test_dynamic_table_manager_builds_valid_ddl_and_strips_reserved_columns(): void {
		$repo = new SchemaRepository();
		$dtm  = new DynamicTableManager( $repo );

		$ddl = $dtm->build_ddl(
			array(
				'slug'    => 'CRM Leads!!',
				'columns' => array(
					array( 'name' => 'id', 'label' => 'Reserved', 'type' => 'integer' ),
					array( 'name' => 'email', 'label' => 'Email', 'type' => 'string', 'unique' => true ),
					array( 'name' => 'deal_value', 'label' => 'Deal Value', 'type' => 'decimal', 'indexed' => true ),
					array( 'name' => 'stage', 'label' => 'Stage', 'type' => 'enum', 'choices' => array( 'new', 'won' ) ),
				),
			),
			'DEFAULT CHARACTER SET utf8mb4'
		);

		$this->assertIsString( $ddl );
		$this->assertStringContainsString( 'CREATE TABLE wp_alkamy_entity_crm_leads', $ddl );
		$this->assertStringContainsString( 'UNIQUE KEY uniq_email (email(191))', $ddl );
		$this->assertStringContainsString( 'KEY idx_deal_value (deal_value)', $ddl );
		$this->assertStringContainsString( 'PRIMARY KEY  (id)', $ddl );
	}

	public function test_field_sanitizer_validates_scalar_relational_and_repeater_fields(): void {
		$sanitizer = new FieldSanitizer();

		$this->assertSame( 'hello@alkamy.dev', $sanitizer->sanitize_value( array( 'type' => 'email', 'label' => 'Email' ), 'hello@alkamy.dev' ) );
		$this->assertTrue( is_wp_error( $sanitizer->sanitize_value( array( 'type' => 'email', 'label' => 'Email' ), 'not-an-email' ) ) );
		$this->assertSame( '#3858e9', $sanitizer->sanitize_value( array( 'type' => 'color', 'label' => 'Color' ), '#3858e9' ) );
		$this->assertTrue( is_wp_error( $sanitizer->sanitize_value( array( 'type' => 'color', 'label' => 'Color' ), 'javascript:alert(1)' ) ) );
		$this->assertSame( array( 10, 22 ), $sanitizer->sanitize_value( array( 'type' => 'relationship', 'label' => 'Related' ), array( '10', 0, '22' ) ) );

		$repeater_schema = array(
			'type'       => 'repeater',
			'label'      => 'Items',
			'sub_fields' => array(
				array( 'name' => 'title', 'label' => 'Title', 'type' => 'text', 'required' => true ),
				array( 'name' => 'qty', 'label' => 'Qty', 'type' => 'number', 'min' => 1 ),
			),
		);
		$clean_rows = $sanitizer->sanitize_value(
			$repeater_schema,
			array(
				array( 'title' => '<b>Widget</b>', 'qty' => '3' ),
			)
		);
		$this->assertSame(
			array(
				array( 'title' => 'Widget', 'qty' => 3.0 ),
			),
			$clean_rows
		);
	}

	public function test_conditional_logic_evaluates_rules(): void {
		$sanitizer = new FieldSanitizer();
		$field     = array(
			'conditional_logic' => array(
				array( 'field' => 'status', 'operator' => 'equals', 'value' => 'active' ),
				array( 'field' => 'budget', 'operator' => 'gt', 'value' => '100' ),
			),
		);
		$this->assertTrue( $sanitizer->evaluate_conditional_logic( $field, array( 'status' => 'active', 'budget' => 250 ) ) );
		$this->assertFalse( $sanitizer->evaluate_conditional_logic( $field, array( 'status' => 'active', 'budget' => 50 ) ) );
	}

	public function test_settings_service_enforces_private_by_default_mcp(): void {
		$settings = new SettingsService();
		$this->assertFalse( $settings->is_mcp_public( 'schema' ) );
		$this->assertFalse( $settings->is_mcp_public( 'post_type', 'portfolio' ) );
		$this->assertFalse( $settings->is_mcp_public( 'table', 'leads' ) );

		$settings->update(
			array(
				'mcp_public_schema'     => true,
				'mcp_public_post_types' => array( 'portfolio' ),
			)
		);
		$this->assertTrue( $settings->is_mcp_public( 'schema' ) );
		$this->assertTrue( $settings->is_mcp_public( 'post_type', 'portfolio' ) );
		$this->assertFalse( $settings->is_mcp_public( 'post_type', 'secret_cpt' ) );
	}

	public function test_capabilities_map_meta_cap_resolves_object_caps(): void {
		$caps = new Capabilities();
		$this->assertSame( array( Capabilities::READ ), $caps->map_meta_cap( array(), Capabilities::META_READ, 1, array() ) );
		$this->assertSame( array( Capabilities::EDIT ), $caps->map_meta_cap( array(), Capabilities::META_EDIT, 1, array() ) );
		$this->assertSame( array( Capabilities::DELETE ), $caps->map_meta_cap( array(), Capabilities::META_DELETE, 1, array() ) );
		$this->assertSame( array( 'edit_posts' ), $caps->map_meta_cap( array( 'edit_posts' ), 'edit_posts', 1, array() ) );
	}

	public function test_type_registrar_location_matching(): void {
		$repo      = new SchemaRepository();
		$sanitizer = new FieldSanitizer();
		$relations = new RelationService();
		$settings  = new SettingsService();
		$registrar = new TypeRegistrar( $repo, $sanitizer, $relations, $settings );

		$rules = array(
			array( 'param' => 'post_type', 'operator' => '==', 'value' => 'portfolio' ),
		);
		$this->assertTrue( $registrar->matches_location( $rules, 'post_type', 'portfolio' ) );
		$this->assertFalse( $registrar->matches_location( $rules, 'post_type', 'post' ) );
		$this->assertTrue( $registrar->matches_location( array( array( 'param' => 'post_type', 'operator' => '!=', 'value' => 'page' ) ), 'post_type', 'portfolio' ) );
	}

	public function test_settings_service_sanitizes_replace_classic_lists_and_column_bridge(): void {
		$settings = new SettingsService();
		$defaults = SettingsService::defaults();
		$this->assertSame( array(), $defaults['replace_classic_lists'] );
		$this->assertTrue( $defaults['enable_classic_column_bridge'] );
		$this->assertArrayNotHasKey( 'mcp_public_forms', $defaults );

		$updated = $settings->update(
			array(
				'replace_classic_lists'        => array( 'Portfolio', 'post', 'post', '!!invalid!!' ),
				'enable_classic_column_bridge' => false,
			)
		);
		$this->assertSame( array( 'portfolio', 'post', 'invalid' ), $updated['replace_classic_lists'] );
		$this->assertFalse( $updated['enable_classic_column_bridge'] );
	}

	public function test_scf_import_preserves_values_and_visibility(): void {
		$GLOBALS['wpdb'] = $this->create_in_memory_wpdb();
		$repo            = new SchemaRepository();
		$sanitizer       = new FieldSanitizer();
		$service         = new BlueprintService( $repo, new DynamicTableManager( $repo ), $sanitizer );
		$page            = array(
			'key'        => 'ui_options_page_demo',
			'menu_slug'  => 'demo',
			'page_title' => 'Demo',
		);
		$group           = array(
			'key'    => 'group_demo',
			'fields' => array(
				array(
					'type' => 'tab',
					'key'  => 'field_section',
				),
				array(
					'type'       => 'group',
					'name'       => 'settings',
					'sub_fields' => array(
						array(
							'type' => 'true_false',
							'name' => 'enabled',
							'key'  => 'field_flag',
						),
						array(
							'type'              => 'image',
							'name'              => 'image',
							'return_format'     => 'id',
							'conditional_logic' => array(
								array(
									array(
										'field'    => 'field_flag',
										'operator' => '==',
										'value'    => '1',
									),
								),
							),
						),
					),
				),
			),
		);
		$result          = $service->import_acf_json( array( $page, $group ) );
		$this->assertSame( 1, $result['options_pages'] );
		$record = $repo->find_by_slug( 'options_pages', 'demo' );
		$repo->update( 'options_pages', $record['id'], array( 'values' => array( 'keep' => 42 ) ) );
		$service->import_acf_json( $page );
		$this->assertSame( 42, $repo->find_by_slug( 'options_pages', 'demo' )['values']['keep'] );
		$fields = $repo->find_by_slug( 'field_groups', 'group_demo' )['fields'];
		$this->assertSame( 'tab', $fields[0]['type'] );
		$image = $fields[1]['sub_fields'][1];
		$this->assertSame( 'id', $image['return_format'] );
		$this->assertFalse( $sanitizer->evaluate_conditional_logic( $image, array( 'enabled' => false ) ) );
		$this->assertTrue( $sanitizer->evaluate_conditional_logic( $image, array( 'enabled' => true ) ) );
		$group['key'] = 'group_bad';
		$group['fields'][0]['type'] = 'unsupported';
		$this->assertInstanceOf( \WP_Error::class, $service->import_acf_json( $group ) );
		$this->assertSame( $fields, $repo->find_by_slug( 'field_groups', 'group_demo' )['fields'] );
		$this->assertInstanceOf(
			\WP_Error::class,
			$sanitizer->sanitize_value(
				array(
					'type' => 'google_map',
					'name' => 'map',
				),
				array(
					'lat' => 91,
					'lng' => 1,
				)
			)
		);
	}

	public function test_blueprint_export_omits_forms_and_legacy_blueprint_import_ignores_forms_key(): void {
		$mock_wpdb        = $this->create_in_memory_wpdb();
		$GLOBALS['wpdb']  = $mock_wpdb;
		$repo             = new SchemaRepository();
		$dtm              = new DynamicTableManager( $repo );
		$sanitizer        = new FieldSanitizer();
		$blueprints       = new BlueprintService( $repo, $dtm, $sanitizer );

		$exported = $blueprints->export_blueprint();
		$this->assertArrayNotHasKey( 'forms', $exported );
		$this->assertArrayHasKey( 'post_types', $exported );
		$this->assertArrayHasKey( 'tables', $exported );
		$this->assertArrayHasKey( 'views', $exported );

		$legacy_blueprint = array(
			'schema'     => 'alkamy-custom-types/blueprint-v1',
			'version'    => '1.3.2',
			'post_types' => array(
				array(
					'slug'           => 'portfolio',
					'singular_label' => 'Project',
					'plural_label'   => 'Portfolio',
					'status'         => 'active',
				),
			),
			'tables'     => array(
				array(
					'slug'           => 'leads',
					'singular_label' => 'Lead',
					'plural_label'   => 'CRM Leads',
					'status'         => 'active',
					'columns'        => array(
						array( 'name' => 'full_name', 'label' => 'Full Name', 'type' => 'string', 'required' => true ),
					),
				),
			),
			'forms'      => array(
				array(
					'slug'        => 'legacy-lead-capture',
					'title'       => 'Legacy Lead Form',
					'action_type' => 'custom_table',
					'target_slug' => 'leads',
				),
			),
		);

		$summary = $blueprints->import_blueprint( $legacy_blueprint );
		$this->assertArrayNotHasKey( 'forms', $summary );
		$this->assertSame( 1, $summary['post_types'] );
		$this->assertSame( 1, $summary['tables'] );
		$this->assertCount( 1, $mock_wpdb->rows['wp_alkamy_types_post_types'] ?? array() );
		$this->assertCount( 1, $mock_wpdb->rows['wp_alkamy_types_tables'] ?? array() );
	}

	public function test_forms_bridge_registers_hooks_exposes_targets_and_dispatches_custom_table_rows(): void {
		$mock_wpdb       = $this->create_in_memory_wpdb();
		$GLOBALS['wpdb'] = $mock_wpdb;

		$mock_wpdb->rows['wp_alkamy_types_tables'][1] = array(
			'id'             => 1,
			'slug'           => 'leads',
			'singular_label' => 'Lead',
			'plural_label'   => 'CRM Leads',
			'description'    => 'Inbound leads',
			'table_name'     => 'wp_alkamy_entity_leads',
			'status'         => 'active',
			'schema_version' => 1,
			'columns_json'   => (string) wp_json_encode(
				array(
					array( 'name' => 'full_name', 'label' => 'Full Name', 'type' => 'string', 'required' => true ),
					array( 'name' => 'deal_value', 'label' => 'Deal Value', 'type' => 'decimal' ),
				)
			),
			'indexes_json'   => '[]',
			'settings_json'  => '{}',
			'created_gmt'    => '2026-12-28 00:00:00',
			'updated_gmt'    => '2026-12-28 00:00:00',
		);

		$mock_wpdb->rows['wp_alkamy_types_field_groups'][1] = array(
			'id'                  => 1,
			'slug'                => 'lead_details',
			'title'               => 'Lead Details',
			'description'         => 'Extra lead metadata',
			'status'              => 'active',
			'position'            => 'normal',
			'priority'            => 'high',
			'location_rules_json' => '[]',
			'fields_json'         => (string) wp_json_encode(
				array(
					array( 'name' => 'company', 'label' => 'Company', 'type' => 'text' ),
					array( 'name' => 'secret_pin', 'label' => 'Secret PIN', 'type' => 'password' ),
				)
			),
			'settings_json'       => '{}',
			'created_gmt'         => '2026-12-28 00:00:00',
			'updated_gmt'         => '2026-12-28 00:00:00',
		);

		$repo   = new SchemaRepository();
		$dtm    = new DynamicTableManager( $repo );
		$bridge = new FormsBridge( $repo, $dtm );
		$bridge->register_hooks();

		$this->assertArrayHasKey( 'alkamy_forms_external_targets', $GLOBALS['alkamy_test_hooks']['filters'] );
		$this->assertArrayHasKey( 'alkamy_forms_dispatch_custom_table', $GLOBALS['alkamy_test_hooks']['actions'] );

		$targets = $bridge->filter_external_targets(
			array(
				'custom_tables' => array(
					array( 'slug' => 'existing', 'title' => 'Existing' ),
				),
			)
		);

		$this->assertCount( 2, $targets['custom_tables'] );
		$this->assertSame( 'leads', $targets['custom_tables'][1]['slug'] );
		$this->assertSame( 'CRM Leads', $targets['custom_tables'][1]['title'] );
		$this->assertCount( 2, $targets['custom_tables'][1]['columns'] );

		$this->assertCount( 1, $targets['field_groups'] );
		$this->assertSame( 'lead_details', $targets['field_groups'][0]['slug'] );
		$this->assertSame( 'Lead Details', $targets['field_groups'][0]['title'] );
		$this->assertCount( 1, $targets['field_groups'][0]['fields'] );
		$this->assertSame( 'company', $targets['field_groups'][0]['fields'][0]['name'] );

		$bridge->handle_dispatch_custom_table(
			'leads',
			array(
				'full_name'  => '<b>Jane Tan</b>',
				'deal_value' => '1250.5',
			),
			array( 'slug' => 'lead-capture' ),
			77
		);

		$result = $bridge->get_last_dispatch_result( 77 );
		$this->assertIsArray( $result );
		$this->assertGreaterThan( 0, $result['id'] );
		$this->assertSame( 'Jane Tan', $result['fields']['full_name'] );
		$this->assertSame( 1250.5, $result['fields']['deal_value'] );
	}

	/**
	 * Build a lightweight in-memory $wpdb double for repository, blueprint, and FormsBridge tests.
	 */
	private function create_in_memory_wpdb(): object {
		return new class() {
			public string $prefix = 'wp_';
			public int $insert_id = 0;
			/** @var array<string, array<int, array<string, mixed>>> */
			public array $rows = array();
			/** @var array<string, int> */
			private array $seq = array();

			public function get_charset_collate(): string {
				return 'DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci';
			}

			public function esc_like( string $text ): string {
				return addcslashes( $text, '_%\\' );
			}

			public function prepare( string $query, mixed ...$args ): string {
				$idx = 0;
				return (string) preg_replace_callback(
					'/%[sdif]/',
					static function ( array $m ) use ( $args, &$idx ): string {
						$val = $args[ $idx++ ] ?? '';
						if ( '%i' === $m[0] ) {
							return (string) $val;
						}
						if ( '%d' === $m[0] ) {
							return (string) (int) $val;
						}
						return "'" . addslashes( (string) $val ) . "'";
					},
					$query
				);
			}

			public function get_var( string $sql = '' ): mixed {
				if ( preg_match( "/SHOW TABLES LIKE '([^']+)'/", $sql, $m ) ) {
					return $m[1];
				}
				return null;
			}

			public function get_row( string $sql = '', string $output = 'OBJECT' ): mixed {
				if ( preg_match( "/FROM\s+([a-zA-Z0-9_]+)\s+WHERE\s+slug\s*=\s*'([^']+)'/", $sql, $m ) ) {
					foreach ( $this->rows[ $m[1] ] ?? array() as $row ) {
						if ( (string) ( $row['slug'] ?? '' ) === $m[2] ) {
							return $row;
						}
					}
				}
				if ( preg_match( '/FROM\s+([a-zA-Z0-9_]+)\s+WHERE\s+id\s*=\s*(\d+)/', $sql, $m ) ) {
					$id = (int) $m[2];
					return $this->rows[ $m[1] ][ $id ] ?? null;
				}
				return null;
			}

			public function get_results( string $sql = '', string $output = 'OBJECT' ): array {
				if ( preg_match( '/FROM\s+([a-zA-Z0-9_]+)/', $sql, $m ) ) {
					$table_rows = array_values( $this->rows[ $m[1] ] ?? array() );
					if ( preg_match( "/WHERE\s+status\s*=\s*'([^']+)'/", $sql, $sm ) ) {
						$table_rows = array_values(
							array_filter(
								$table_rows,
								static fn( array $r ): bool => (string) ( $r['status'] ?? '' ) === $sm[1]
							)
						);
					}
					return $table_rows;
				}
				return array();
			}

			public function insert( string $table, array $data, array|string $format = '' ): int|false {
				$next                     = ( $this->seq[ $table ] ?? 0 ) + 1;
				$this->seq[ $table ]      = $next;
				$this->insert_id          = $next;
				$row                      = array_merge( array( 'id' => $next ), $data );
				$this->rows[ $table ][ $next ] = $row;
				return 1;
			}

			public function update( string $table, array $data, array $where, array|string $format = '', array|string $where_format = '' ): int|false {
				$id = (int) ( $where['id'] ?? 0 );
				if ( isset( $this->rows[ $table ][ $id ] ) ) {
					$this->rows[ $table ][ $id ] = array_merge( $this->rows[ $table ][ $id ], $data );
					return 1;
				}
				return 0;
			}
		};
	}

	/** Import preserves ordered selections and compact dates without trusting arbitrary link targets. */
	public function test_legacy_editor_storage_contracts(): void {
		$GLOBALS['wpdb'] = $this->create_in_memory_wpdb();
		$repo            = new SchemaRepository();
		$san             = new FieldSanitizer();
		$import          = new BlueprintService( $repo, new DynamicTableManager( $repo ), $san );
		$import->import_acf_json(
			array(
				array(
					'menu_slug'  => 'example',
					'page_title' => 'Example',
					'capability' => 'edit_posts',
				),
				array(
					'key'    => 'group_review',
					'title'  => 'Review',
					'fields' => array(
						array(
							'type'     => 'post_object',
							'key'      => 'field_refs',
							'name'     => 'refs',
							'multiple' => 1,
						),
						array(
							'type' => 'date_picker',
							'key'  => 'field_date',
							'name' => 'day',
						),
						array(
							'type'    => 'message',
							'key'     => 'field_link',
							'message' => '<a href="edit.php?post_type=menu_item">Open</a>',
						),
						array(
							'type'    => 'message',
							'key'     => 'field_bad',
							'message' => '<a href="https://example.invalid">Open</a>',
						),
					),
				),
			)
		);
		$fields = $repo->find_by_slug( 'field_groups', 'group_review' )['fields'];
		$this->assertSame( 'manage_options', $repo->find_by_slug( 'options_pages', 'example' )['capability'] );
		$this->assertSame( array( 15, 12 ), $san->sanitize_value( $fields[0], array( '15', '12' ) ) );
		$this->assertInstanceOf( \WP_Error::class, $san->sanitize_value( $fields[0], '15,12' ) );
		$this->assertInstanceOf( \WP_Error::class, $san->sanitize_value( $fields[0], array( '-1' ) ) );
		$this->assertSame( '20270403', $san->sanitize_value( $fields[1], '2027-04-03' ) );
		$this->assertSame( '20270403', $san->sanitize_value( $fields[1], '20270403' ) );
		$this->assertInstanceOf( \WP_Error::class, $san->sanitize_value( $fields[1], '2027-02-29' ) );
		$this->assertSame( 'menu_item', $fields[2]['list_post_type'] );
		$this->assertSame( '', $fields[3]['list_post_type'] );
	}

	/** Optional multi-post fields return an empty list when empty inside groups or repeaters, while required ones fail. */
	public function test_multi_post_object_empty_and_required_contracts_in_nested_containers(): void {
		$sanitizer  = new FieldSanitizer();
		$multi_post = array(
			'type'     => 'post_object',
			'name'     => 'related_items',
			'label'    => 'Related Items',
			'multiple' => true,
			'required' => false,
		);

		$this->assertSame( array(), $sanitizer->sanitize_value( $multi_post, '' ) );
		$this->assertSame( array(), $sanitizer->sanitize_value( $multi_post, array() ) );

		$group = array(
			'type'       => 'group',
			'name'       => 'featured_block',
			'sub_fields' => array( $multi_post ),
		);
		$this->assertSame(
			array( 'related_items' => array() ),
			$sanitizer->sanitize_value( $group, array() )
		);
		$this->assertSame(
			array( 'related_items' => array() ),
			$sanitizer->sanitize_value( $group, array( 'related_items' => '' ) )
		);

		$repeater = array(
			'type'       => 'repeater',
			'name'       => 'sections',
			'sub_fields' => array( $multi_post ),
		);
		$this->assertSame(
			array( array( 'related_items' => array() ) ),
			$sanitizer->sanitize_value( $repeater, array( array( 'related_items' => '' ) ) )
		);

		$required_multi             = $multi_post;
		$required_multi['required'] = true;
		$err                        = $sanitizer->sanitize_value( $required_multi, '' );
		$this->assertInstanceOf( \WP_Error::class, $err );
		$this->assertSame( 'alkamy_field_required', $err->get_error_code() );
	}

	/** Optional google_map clears cleanly from empty or blank form inputs while required google_map enforces alkamy_field_required. */
	public function test_google_map_empty_blank_and_required_contracts(): void {
		$sanitizer    = new FieldSanitizer();
		$optional_map = array(
			'type'     => 'google_map',
			'name'     => 'venue_map',
			'label'    => 'Venue Map',
			'required' => false,
		);
		$blank_form   = array(
			'address' => '',
			'lat'     => '',
			'lng'     => '',
		);

		$this->assertSame( '', $sanitizer->sanitize_value( $optional_map, '' ) );
		$this->assertSame( '', $sanitizer->sanitize_value( $optional_map, array() ) );
		$this->assertSame( '', $sanitizer->sanitize_value( $optional_map, $blank_form ) );

		$nested_group = array(
			'type'       => 'group',
			'name'       => 'venue',
			'sub_fields' => array( $optional_map ),
		);
		$this->assertSame(
			array( 'venue_map' => '' ),
			$sanitizer->sanitize_value( $nested_group, array() )
		);

		$required_map             = $optional_map;
		$required_map['required'] = true;
		$blank_err                = $sanitizer->sanitize_value( $required_map, $blank_form );
		$this->assertInstanceOf( \WP_Error::class, $blank_err );
		$this->assertSame( 'alkamy_field_required', $blank_err->get_error_code() );

		$partial_err = $sanitizer->sanitize_value(
			$optional_map,
			array(
				'address' => '1 Example Street',
				'lat'     => '',
				'lng'     => '',
			)
		);
		$this->assertInstanceOf( \WP_Error::class, $partial_err );
		$this->assertSame( 'alkamy_coordinates', $partial_err->get_error_code() );
	}

	/** Conditionally hidden required sub-fields are skipped inside groups and repeaters without deadlocking save. */
	public function test_nested_conditional_logic_skips_hidden_required_subfields(): void {
		$sanitizer  = new FieldSanitizer();
		$sub_fields = array(
			array(
				'type'     => 'toggle',
				'name'     => 'has_cta',
				'label'    => 'Show CTA',
				'required' => false,
			),
			array(
				'type'              => 'text',
				'name'              => 'cta_label',
				'label'             => 'CTA Label',
				'required'          => true,
				'conditional_logic' => array(
					array(
						'field'    => 'has_cta',
						'operator' => 'equals',
						'value'    => '1',
					),
				),
			),
		);

		$group = array(
			'type'       => 'group',
			'name'       => 'hero',
			'sub_fields' => $sub_fields,
		);
		$this->assertSame(
			array( 'has_cta' => false ),
			$sanitizer->sanitize_value( $group, array( 'has_cta' => false ) )
		);

		$group_missing_err = $sanitizer->sanitize_value( $group, array( 'has_cta' => true ) );
		$this->assertInstanceOf( \WP_Error::class, $group_missing_err );
		$this->assertSame( 'alkamy_field_required', $group_missing_err->get_error_code() );

		$this->assertSame(
			array(
				'has_cta'   => true,
				'cta_label' => 'Book Now',
			),
			$sanitizer->sanitize_value(
				$group,
				array(
					'has_cta'   => true,
					'cta_label' => 'Book Now',
				)
			)
		);

		$repeater = array(
			'type'       => 'repeater',
			'name'       => 'cards',
			'sub_fields' => $sub_fields,
		);
		$this->assertSame(
			array(
				array( 'has_cta' => false ),
				array(
					'has_cta'   => true,
					'cta_label' => 'Learn More',
				),
			),
			$sanitizer->sanitize_value(
				$repeater,
				array(
					array( 'has_cta' => '0' ),
					array(
						'has_cta'   => '1',
						'cta_label' => 'Learn More',
					),
				)
			)
		);

		$repeater_missing_err = $sanitizer->sanitize_value(
			$repeater,
			array(
				array( 'has_cta' => '1' ),
			)
		);
		$this->assertInstanceOf( \WP_Error::class, $repeater_missing_err );
		$this->assertSame( 'alkamy_field_required', $repeater_missing_err->get_error_code() );
	}

	/** Product-scoped field groups register compact Product data tab labels cleanly. */
	public function test_type_registrar_product_tab_label_formatting(): void {
		$repo      = new SchemaRepository();
		$registrar = new TypeRegistrar( $repo, new FieldSanitizer(), new RelationService(), new SettingsService() );

		$this->assertSame( 'Ticket listing text', $registrar->format_product_tab_label( 'Products — Ticket listing text' ) );
		$this->assertSame( 'Ticket listing text', $registrar->format_product_tab_label( 'Products - Ticket listing text' ) );
		$this->assertSame( 'Booking Details', $registrar->format_product_tab_label( 'Product: Booking Details' ) );
		$this->assertSame( 'Quantity / Price Suffix', $registrar->format_product_tab_label( 'Quantity / Price Suffix' ) );
		$this->assertSame( 'Products —', $registrar->format_product_tab_label( 'Products —' ) );
	}
}
