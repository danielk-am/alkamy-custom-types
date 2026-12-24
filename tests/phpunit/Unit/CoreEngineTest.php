<?php
/**
 * Core unit tests for Alkamy Custom Types schema, dynamic tables, sanitizer, settings, and forms.
 *
 * @package Alkamy\CustomTypes\Tests
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Tests\Unit;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\Database\SchemaManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\TypeRegistrar;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\FieldSanitizer;
use Alkamy\CustomTypes\Service\FormService;
use Alkamy\CustomTypes\Service\RecordsService;
use Alkamy\CustomTypes\Service\RelationService;
use Alkamy\CustomTypes\Service\SettingsService;
use PHPUnit\Framework\TestCase;

final class CoreEngineTest extends TestCase {
	protected function setUp(): void {
		$GLOBALS['alkamy_test_options']   = array();
		$GLOBALS['alkamy_test_logged_in'] = false;
		$GLOBALS['alkamy_test_caps']      = array();
	}

	public function test_schema_manager_defines_nine_readable_dbdelta_tables(): void {
		$suffixes = SchemaManager::table_suffixes();
		$this->assertCount( 9, $suffixes );

		foreach ( $suffixes as $suffix ) {
			$this->assertStringStartsWith( 'alkamy_types_', $suffix );
			$this->assertLessThanOrEqual( 48, strlen( $suffix ) );
		}

		$sqls = SchemaManager::get_schema_sql( 'wp_', 'DEFAULT CHARACTER SET utf8mb4' );
		$this->assertCount( 9, $sqls );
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

	public function test_form_service_merge_tag_interpolation(): void {
		$repo    = new SchemaRepository();
		$dtm     = new DynamicTableManager( $repo );
		$san     = new FieldSanitizer();
		$rel     = new RelationService();
		$set     = new SettingsService();
		$reg     = new TypeRegistrar( $repo, $san, $rel, $set );
		$records = new RecordsService( $repo, $dtm, $reg, $san, $rel );
		$forms   = new FormService( $repo, $records, $dtm, $san );

		$out = $forms->interpolate_merge_tags(
			'Lead #{entry_id} from {field:full_name} on {site_name}',
			array( 'title' => 'Lead Capture' ),
			array( 'id' => 42 ),
			array( 'full_name' => '<b>Jane Doe</b>' )
		);
		$this->assertSame( 'Lead #42 from Jane Doe on Alkamy Test Site', $out );
	}

	public function test_form_service_resolves_inline_fields_order_and_overrides(): void {
		$repo    = new SchemaRepository();
		$dtm     = new DynamicTableManager( $repo );
		$san     = new FieldSanitizer();
		$rel     = new RelationService();
		$set     = new SettingsService();
		$reg     = new TypeRegistrar( $repo, $san, $rel, $set );
		$records = new RecordsService( $repo, $dtm, $reg, $san, $rel );
		$forms   = new FormService( $repo, $records, $dtm, $san );

		$form = array(
			'action_type'     => 'entry',
			'field_group_ids' => array(),
			'settings'        => array(
				'custom_fields'   => array(
					array( 'name' => 'first_name', 'label' => 'First Name', 'type' => 'text', 'required' => true ),
					array( 'name' => 'email', 'label' => 'Email', 'type' => 'email', 'required' => true ),
					array( 'name' => 'internal_code', 'label' => 'Internal', 'type' => 'text' ),
				),
				'field_order'     => array( 'email', 'first_name' ),
				'field_overrides' => array(
					'first_name'    => array( 'width' => 'half', 'placeholder' => 'Jane' ),
					'email'         => array( 'width' => 'half', 'label' => 'Work Email' ),
					'internal_code' => array( 'hidden' => true ),
				),
			),
		);

		$visible = $forms->resolve_form_fields( $form, false );
		$this->assertCount( 2, $visible );
		$this->assertSame( 'email', $visible[0]['name'] );
		$this->assertSame( 'Work Email', $visible[0]['label'] );
		$this->assertSame( 'half', $visible[0]['width'] );
		$this->assertSame( 'first_name', $visible[1]['name'] );
		$this->assertSame( 'Jane', $visible[1]['placeholder'] );

		$all = $forms->resolve_form_fields( $form, true );
		$this->assertCount( 3, $all );
	}

	public function test_settings_service_sanitizes_replace_classic_lists_and_column_bridge(): void {
		$settings = new SettingsService();
		$defaults = SettingsService::defaults();
		$this->assertSame( array(), $defaults['replace_classic_lists'] );
		$this->assertTrue( $defaults['enable_classic_column_bridge'] );

		$updated = $settings->update(
			array(
				'replace_classic_lists'        => array( 'Portfolio', 'post', 'post', '!!invalid!!' ),
				'enable_classic_column_bridge' => false,
			)
		);
		$this->assertSame( array( 'portfolio', 'post', 'invalid' ), $updated['replace_classic_lists'] );
		$this->assertFalse( $updated['enable_classic_column_bridge'] );
	}
}
