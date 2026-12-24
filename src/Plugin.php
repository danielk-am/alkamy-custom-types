<?php
/**
 * Main plugin bootstrapper for Alkamy Custom Types.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes;

use Alkamy\CustomTypes\Abilities\AbilitiesRegistrar;
use Alkamy\CustomTypes\Admin\AdminScreens;
use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\Database\SchemaManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Frontend\FormRenderer;
use Alkamy\CustomTypes\Integration\ClassicColumnsBridge;
use Alkamy\CustomTypes\Integration\TypeRegistrar;
use Alkamy\CustomTypes\Rest\RestController;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\BlueprintService;
use Alkamy\CustomTypes\Service\FieldSanitizer;
use Alkamy\CustomTypes\Service\FormService;
use Alkamy\CustomTypes\Service\RecordsService;
use Alkamy\CustomTypes\Service\RelationService;
use Alkamy\CustomTypes\Service\SettingsService;

/**
 * Coordinates lifecycle installation, services, REST, Abilities, and WPDS admin screens.
 */
final class Plugin {
	/**
	 * Singleton instance.
	 *
	 * @var self|null
	 */
	private static ?self $instance = null;

	/**
	 * Whether boot() has run.
	 *
	 * @var bool
	 */
	private bool $booted = false;

	/**
	 * Return singleton instance.
	 *
	 * @return self
	 */
	public static function instance(): self {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Activation routine: install HPOS tables, grant capabilities, schedule rewrite flush.
	 *
	 * @return void
	 */
	public static function activate(): void {
		SchemaManager::install();
		TypeRegistrar::schedule_rewrite_flush();
	}

	/**
	 * Deactivation routine: flush rewrite rules cleanly.
	 *
	 * @return void
	 */
	public static function deactivate(): void {
		if ( function_exists( 'flush_rewrite_rules' ) ) {
			flush_rewrite_rules( false );
		}
	}

	/**
	 * Boot all plugin subsystems.
	 *
	 * @return void
	 */
	public function boot(): void {
		if ( $this->booted ) {
			return;
		}
		$this->booted = true;

		SchemaManager::maybe_upgrade();

		$capabilities   = new Capabilities();
		$repository     = new SchemaRepository();
		$table_manager  = new DynamicTableManager( $repository );
		$sanitizer      = new FieldSanitizer();
		$relations      = new RelationService();
		$settings       = new SettingsService();
		$registrar      = new TypeRegistrar( $repository, $sanitizer, $relations, $settings );
		$classic_bridge = new ClassicColumnsBridge();
		$records        = new RecordsService( $repository, $table_manager, $registrar, $sanitizer, $relations, $settings, $classic_bridge );
		$blueprints     = new BlueprintService( $repository, $table_manager, $sanitizer );
		$forms          = new FormService( $repository, $records, $table_manager, $sanitizer );
		$form_renderer  = new FormRenderer( $repository, $forms );
		$rest           = new RestController( $repository, $table_manager, $registrar, $records, $blueprints, $forms, $sanitizer, $settings );
		$abilities      = new AbilitiesRegistrar( $repository, $records, $blueprints, $settings );
		$admin          = new AdminScreens( $repository, $registrar, $settings );

		$capabilities->register();
		$registrar->register_hooks();
		$classic_bridge->register_hooks();
		$form_renderer->register_hooks();
		add_action( 'rest_api_init', array( $rest, 'register_routes' ) );
		$abilities->register_hooks();
		$admin->register_hooks();
	}
}
