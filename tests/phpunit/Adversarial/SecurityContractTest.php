<?php
/**
 * Adversarial security and contract tests for Alkamy Custom Types.
 *
 * @package Alkamy\CustomTypes\Tests
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Tests\Adversarial;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\TypeRegistrar;
use Alkamy\CustomTypes\Rest\RestController;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\BlueprintService;
use Alkamy\CustomTypes\Service\FieldSanitizer;
use Alkamy\CustomTypes\Service\FormService;
use Alkamy\CustomTypes\Service\RecordsService;
use Alkamy\CustomTypes\Service\RelationService;
use Alkamy\CustomTypes\Service\SettingsService;
use PHPUnit\Framework\TestCase;

final class SecurityContractTest extends TestCase {
	private RestController $rest;

	protected function setUp(): void {
		$GLOBALS['alkamy_test_options']   = array();
		$GLOBALS['alkamy_test_logged_in'] = false;
		$GLOBALS['alkamy_test_caps']      = array();

		$repo       = new SchemaRepository();
		$dtm        = new DynamicTableManager( $repo );
		$sanitizer  = new FieldSanitizer();
		$relations  = new RelationService();
		$settings   = new SettingsService();
		$registrar  = new TypeRegistrar( $repo, $sanitizer, $relations, $settings );
		$records    = new RecordsService( $repo, $dtm, $registrar, $sanitizer, $relations );
		$blueprints = new BlueprintService( $repo, $dtm, $sanitizer );
		$forms      = new FormService( $repo, $records, $dtm, $sanitizer );
		$this->rest = new RestController( $repo, $dtm, $registrar, $records, $blueprints, $forms, $sanitizer, $settings );
	}

	public function test_unauthenticated_rest_access_returns_401(): void {
		$GLOBALS['alkamy_test_logged_in'] = false;
		$res                              = $this->rest->check_cap( Capabilities::READ );
		$this->assertTrue( is_wp_error( $res ) );
		$this->assertSame( 401, $res->get_error_data()['status'] );
	}

	public function test_unauthorized_logged_in_user_returns_403(): void {
		$GLOBALS['alkamy_test_logged_in'] = true;
		$GLOBALS['alkamy_test_caps']      = array();
		$res                              = $this->rest->check_cap( Capabilities::MANAGE_TABLES );
		$this->assertTrue( is_wp_error( $res ) );
		$this->assertSame( 403, $res->get_error_data()['status'] );
	}

	public function test_password_fields_are_hard_blocked_from_exposure_and_sanitization(): void {
		$sanitizer = new FieldSanitizer();
		$this->assertFalse( FieldSanitizer::is_exposable( array( 'name' => 'secret', 'type' => 'password' ) ) );
		$res = $sanitizer->sanitize_value( array( 'name' => 'secret', 'type' => 'password', 'label' => 'Secret' ), 'hunter2' );
		$this->assertTrue( is_wp_error( $res ) );
		$this->assertSame( 'alkamy_blocked_field', $res->get_error_code() );
	}

	public function test_sql_injection_payloads_in_table_and_column_identifiers_are_neutralized(): void {
		$dtm   = new DynamicTableManager( new SchemaRepository() );
		$clean = $dtm->sanitize_identifier( "leads; DROP TABLE wp_users; --", 32 );
		$this->assertSame( 'leads_drop_table_wp_users', $clean );
		$this->assertMatchesRegularExpression( '/^[a-z][a-z0-9_]*$/', $clean );
	}

	public function test_table_exists_rejects_non_alkamy_entity_table_names(): void {
		$dtm = new DynamicTableManager( new SchemaRepository() );
		$this->assertFalse( $dtm->table_exists( 'wp_users' ) );
		$this->assertFalse( $dtm->table_exists( 'wp_options' ) );
	}

	public function test_inactive_and_logged_in_only_forms_reject_public_visitors(): void {
		$repo    = new SchemaRepository();
		$dtm     = new DynamicTableManager( $repo );
		$san     = new FieldSanitizer();
		$rel     = new RelationService();
		$set     = new SettingsService();
		$reg     = new TypeRegistrar( $repo, $san, $rel, $set );
		$records = new RecordsService( $repo, $dtm, $reg, $san, $rel );
		$forms   = new FormService( $repo, $records, $dtm, $san );

		$paused = $forms->check_access( array( 'status' => 'paused', 'restrictions' => array( 'access' => 'everyone' ) ) );
		$this->assertTrue( is_wp_error( $paused ) );
		$this->assertSame( 403, $paused->get_error_data()['status'] );

		$login_req = $forms->check_access( array( 'status' => 'active', 'restrictions' => array( 'access' => 'logged_in' ) ) );
		$this->assertTrue( is_wp_error( $login_req ) );
		$this->assertSame( 401, $login_req->get_error_data()['status'] );
	}

	public function test_acf_importer_rejects_unrecognized_json(): void {
		$bp  = new BlueprintService( new SchemaRepository(), new DynamicTableManager( new SchemaRepository() ), new FieldSanitizer() );
		$res = $bp->import_acf_json( array( 'hello' => 'world' ) );
		$this->assertTrue( is_wp_error( $res ) );
		$this->assertSame( 'alkamy_invalid_acf_json', $res->get_error_code() );
	}
}
