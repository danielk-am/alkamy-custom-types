<?php
/**
 * Multi-screen, server-routed wp-admin pages and gated WPDS React asset enqueues.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Admin;

use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Integration\TypeRegistrar;
use Alkamy\CustomTypes\Security\Capabilities;
use Alkamy\CustomTypes\Service\SettingsService;

/**
 * Registers discrete wp-admin screens, dynamic Options Pages, and Block Editor field sidebar.
 */
final class AdminScreens {
	/**
	 * Top-level menu slug.
	 */
	public const TOP_SLUG = 'alkamy-custom-types';

	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

	/**
	 * Type registrar.
	 *
	 * @var TypeRegistrar
	 */
	private TypeRegistrar $registrar;

	/**
	 * Settings service.
	 *
	 * @var SettingsService
	 */
	private SettingsService $settings;

	/**
	 * Registered hook suffixes mapped to screen boot config.
	 *
	 * @var array<string, array<string, mixed>>
	 */
	private array $screen_hooks = array();

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository $repository Schema repository.
	 * @param TypeRegistrar    $registrar  Type registrar.
	 * @param SettingsService  $settings   Settings service.
	 */
	public function __construct(
		SchemaRepository $repository,
		TypeRegistrar $registrar,
		SettingsService $settings
	) {
		$this->repository = $repository;
		$this->registrar  = $registrar;
		$this->settings   = $settings;
	}

	/**
	 * Attach admin lifecycle hooks.
	 *
	 * @return void
	 */
	public function register_hooks(): void {
		add_action( 'admin_menu', array( $this, 'register_menus' ), 20 );
		add_action( 'load-edit.php', array( $this, 'maybe_redirect_classic_list' ) );
		add_filter( 'parent_file', array( $this, 'filter_parent_file' ) );
		add_filter( 'submenu_file', array( $this, 'filter_submenu_file' ), 10, 2 );
		add_action( 'admin_enqueue_scripts', array( $this, 'enqueue_admin_assets' ) );
		add_action( 'enqueue_block_editor_assets', array( $this, 'enqueue_editor_assets' ) );
		add_filter( 'admin_body_class', array( $this, 'filter_admin_body_class' ) );
	}

	/**
	 * Determine whether a post type's classic `edit.php` list screen should open in WPDS Admin Views.
	 *
	 * @param string $post_type Post type slug.
	 * @return bool
	 */
	public function is_classic_list_replaced( string $post_type ): bool {
		$post_type = sanitize_key( $post_type );
		if ( '' === $post_type ) {
			return false;
		}
		$cfg      = $this->settings->get();
		$replaced = is_array( $cfg['replace_classic_lists'] ?? null ) ? $cfg['replace_classic_lists'] : array();
		if ( in_array( $post_type, $replaced, true ) ) {
			return true;
		}
		$cpt = $this->repository->find_by_slug( 'post_types', $post_type );
		if ( is_array( $cpt ) && is_array( $cpt['args'] ?? null ) && ! empty( $cpt['args']['replace_classic_list'] ) ) {
			return true;
		}
		return false;
	}

	/**
	 * Safely redirect classic `edit.php?post_type=*` GET requests to the WPDS Admin View
	 * when enabled for that post type (preserving `?classic=1` escape hatch and bulk actions).
	 *
	 * @return void
	 */
	public function maybe_redirect_classic_list(): void {
		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) : 'GET';
		if ( 'GET' !== $method ) {
			return;
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( isset( $_GET['classic'] ) || isset( $_GET['action'] ) || isset( $_GET['action2'] ) || isset( $_GET['trashed'] ) || isset( $_GET['untrashed'] ) || isset( $_GET['deleted'] ) ) {
			return;
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$post_type = isset( $_GET['post_type'] ) ? sanitize_key( wp_unslash( $_GET['post_type'] ) ) : 'post';
		if ( ! $this->is_classic_list_replaced( $post_type ) || ! post_type_exists( $post_type ) ) {
			return;
		}
		$pt_obj = get_post_type_object( $post_type );
		$cap    = ( $pt_obj && isset( $pt_obj->cap->edit_posts ) ) ? (string) $pt_obj->cap->edit_posts : Capabilities::READ;
		if ( ! current_user_can( $cap ) && ! current_user_can( Capabilities::READ ) ) {
			return;
		}

		$is_alkamy_cpt = null !== $this->repository->find_by_slug( 'post_types', $post_type );
		$target_url    = $is_alkamy_cpt
			? admin_url( 'admin.php?page=alkamy-records-cpt-' . $post_type )
			: admin_url( 'admin.php?page=alkamy-custom-types-records&kind=post_type&target=' . $post_type );

		wp_safe_redirect( $target_url );
		exit;
	}

	/**
	 * Keep the native post type parent menu expanded when viewing its WPDS Admin View.
	 *
	 * @param string $parent_file Current parent menu file.
	 * @return string
	 */
	public function filter_parent_file( string $parent_file ): string {
		$pt = $this->current_records_post_type();
		if ( '' !== $pt && $this->is_classic_list_replaced( $pt ) ) {
			return 'post' === $pt ? 'edit.php' : 'edit.php?post_type=' . $pt;
		}
		return $parent_file;
	}

	/**
	 * Keep "All {Plural}" highlighted in the native post type submenu when classic list replacement is active.
	 *
	 * @param string|null $submenu_file Current submenu file.
	 * @param string      $parent_file  Current parent file.
	 * @return string|null
	 */
	public function filter_submenu_file( ?string $submenu_file, string $parent_file ): ?string {
		$pt = $this->current_records_post_type();
		if ( '' !== $pt && $this->is_classic_list_replaced( $pt ) ) {
			$expected_parent = 'post' === $pt ? 'edit.php' : 'edit.php?post_type=' . $pt;
			if ( $parent_file === $expected_parent ) {
				return $expected_parent;
			}
		}
		return $submenu_file;
	}

	/**
	 * Resolve post type slug if the current wp-admin page is a WPDS post_type Records screen.
	 *
	 * @return string
	 */
	private function current_records_post_type(): string {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$page = isset( $_GET['page'] ) ? sanitize_key( wp_unslash( $_GET['page'] ) ) : '';
		if ( 0 === strpos( $page, 'alkamy-records-cpt-' ) ) {
			return sanitize_key( substr( $page, strlen( 'alkamy-records-cpt-' ) ) );
		}
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended
		$kind = isset( $_GET['kind'] ) ? sanitize_key( wp_unslash( $_GET['kind'] ) ) : '';
		if ( 'alkamy-custom-types-records' === $page && 'post_type' === $kind ) {
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended
			return isset( $_GET['target'] ) ? sanitize_key( wp_unslash( $_GET['target'] ) ) : '';
		}
		return '';
	}

	/**
	 * Register server-routed wp-admin screens (no SPA router).
	 *
	 * @return void
	 */
	public function register_menus(): void {
		$hook = add_menu_page(
			__( 'Custom Types', 'alkamy-custom-types' ),
			__( 'Custom Types', 'alkamy-custom-types' ),
			Capabilities::READ,
			self::TOP_SLUG,
			array( $this, 'render_root' ),
			'dashicons-database',
			26
		);
		if ( is_string( $hook ) ) {
			$this->screen_hooks[ $hook ] = array( 'screen' => 'overview' );
		}

		$submenus = array(
			array( self::TOP_SLUG, __( 'Overview', 'alkamy-custom-types' ), Capabilities::READ, 'overview' ),
			array( 'alkamy-custom-types-post-types', __( 'Post Types', 'alkamy-custom-types' ), Capabilities::READ, 'post_types' ),
			array( 'alkamy-custom-types-taxonomies', __( 'Taxonomies', 'alkamy-custom-types' ), Capabilities::READ, 'taxonomies' ),
			array( 'alkamy-custom-types-field-groups', __( 'Field Groups', 'alkamy-custom-types' ), Capabilities::READ, 'field_groups' ),
			array( 'alkamy-custom-types-tables', __( 'Custom Tables', 'alkamy-custom-types' ), Capabilities::READ, 'tables' ),
			array( 'alkamy-custom-types-views', __( 'Admin Views', 'alkamy-custom-types' ), Capabilities::READ, 'views' ),
			array( 'alkamy-custom-types-options-pages', __( 'Options Pages', 'alkamy-custom-types' ), Capabilities::READ, 'options_pages' ),
			array( 'alkamy-custom-types-forms', __( 'Forms', 'alkamy-custom-types' ), Capabilities::READ, 'forms' ),
			array( 'alkamy-custom-types-settings', __( 'Tools & Settings', 'alkamy-custom-types' ), Capabilities::MANAGE, 'settings' ),
		);

		foreach ( $submenus as $item ) {
			$sub_hook = add_submenu_page(
				self::TOP_SLUG,
				$item[1],
				$item[1],
				$item[2],
				$item[0],
				array( $this, 'render_root' )
			);
			if ( is_string( $sub_hook ) ) {
				$this->screen_hooks[ $sub_hook ] = array( 'screen' => $item[3] );
			}
		}

		// Hidden server-routed Records DataView browser (`?page=alkamy-custom-types-records&kind=...&target=...`).
		$records_hook = add_submenu_page(
			'',
			__( 'Records', 'alkamy-custom-types' ),
			__( 'Records', 'alkamy-custom-types' ),
			Capabilities::READ,
			'alkamy-custom-types-records',
			array( $this, 'render_root' )
		);
		if ( is_string( $records_hook ) ) {
			$this->screen_hooks[ $records_hook ] = array( 'screen' => 'records' );
		}

		// Hidden server-routed dedicated WPDS editor screens (`?page=alkamy-custom-types-<entity>-editor[&id=<id>]`).
		$hidden_editors = array(
			array( 'alkamy-custom-types-post-type-editor', __( 'Post Type Editor', 'alkamy-custom-types' ), Capabilities::EDIT, 'post_type_editor' ),
			array( 'alkamy-custom-types-taxonomy-editor', __( 'Taxonomy Editor', 'alkamy-custom-types' ), Capabilities::EDIT, 'taxonomy_editor' ),
			array( 'alkamy-custom-types-field-group-editor', __( 'Field Group Editor', 'alkamy-custom-types' ), Capabilities::EDIT, 'field_group_editor' ),
			array( 'alkamy-custom-types-table-editor', __( 'Custom Table Editor', 'alkamy-custom-types' ), Capabilities::MANAGE_TABLES, 'table_editor' ),
			array( 'alkamy-custom-types-view-editor', __( 'Admin View Editor', 'alkamy-custom-types' ), Capabilities::EDIT, 'view_editor' ),
			array( 'alkamy-custom-types-options-page-editor', __( 'Options Page Editor', 'alkamy-custom-types' ), Capabilities::EDIT, 'options_page_editor' ),
			array( 'alkamy-custom-types-form-editor', __( 'Form Editor', 'alkamy-custom-types' ), Capabilities::EDIT, 'form_editor' ),
		);
		foreach ( $hidden_editors as $ed ) {
			$ed_hook = add_submenu_page(
				'',
				$ed[1],
				$ed[1],
				$ed[2],
				$ed[0],
				array( $this, 'render_root' )
			);
			if ( is_string( $ed_hook ) ) {
				$this->screen_hooks[ $ed_hook ] = array( 'screen' => $ed[3] );
			}
		}

		// Add an "Admin View" companion submenu under every Alkamy-managed CPT (hidden when replacing classic edit.php).
		foreach ( $this->repository->all( 'post_types', true ) as $cpt ) {
			$slug = sanitize_key( (string) ( $cpt['slug'] ?? '' ) );
			if ( '' === $slug || ! post_type_exists( $slug ) ) {
				continue;
			}
			$parent   = $this->is_classic_list_replaced( $slug ) ? '' : ( 'edit.php?post_type=' . $slug );
			$cpt_hook = add_submenu_page(
				$parent,
				sprintf(
					/* translators: %s: post type plural label */
					__( '%s Admin View', 'alkamy-custom-types' ),
					! empty( $cpt['plural_label'] ) ? (string) $cpt['plural_label'] : $slug
				),
				__( 'Admin View', 'alkamy-custom-types' ),
				Capabilities::READ,
				'alkamy-records-cpt-' . $slug,
				array( $this, 'render_root' )
			);
			if ( is_string( $cpt_hook ) ) {
				$this->screen_hooks[ $cpt_hook ] = array(
					'screen'     => 'records',
					'targetKind' => 'post_type',
					'targetSlug' => $slug,
				);
			}
		}

		// Register dynamic WPDS Options Pages directly in wp-admin.
		foreach ( $this->repository->all( 'options_pages', true ) as $opt ) {
			$slug        = sanitize_key( (string) ( $opt['slug'] ?? '' ) );
			$page_title  = ! empty( $opt['page_title'] ) ? (string) $opt['page_title'] : $slug;
			$menu_title  = ! empty( $opt['menu_title'] ) ? (string) $opt['menu_title'] : $page_title;
			$parent_slug = (string) ( $opt['parent_slug'] ?? '' );
			$cap         = sanitize_key( ! empty( $opt['capability'] ) ? (string) $opt['capability'] : 'manage_options' );
			if ( '' === $slug ) {
				continue;
			}
			if ( '' !== $parent_slug ) {
				$opt_hook = add_submenu_page(
					$parent_slug,
					$page_title,
					$menu_title,
					$cap,
					'alkamy-options-' . $slug,
					array( $this, 'render_root' )
				);
			} else {
				$opt_hook = add_menu_page(
					$page_title,
					$menu_title,
					$cap,
					'alkamy-options-' . $slug,
					array( $this, 'render_root' ),
					! empty( $opt['menu_icon'] ) ? (string) $opt['menu_icon'] : 'dashicons-admin-generic',
					max( 25, (int) ( $opt['menu_position'] ?? 80 ) )
				);
			}
			if ( is_string( $opt_hook ) ) {
				$this->screen_hooks[ $opt_hook ] = array(
					'screen'      => 'options_editor',
					'optionsSlug' => $slug,
				);
			}
		}
	}

	/**
	 * Append full-bleed scope class strictly on Alkamy Custom Types screens.
	 *
	 * @param string $classes Existing body classes.
	 * @return string
	 */
	public function filter_admin_body_class( string $classes ): string {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( $screen && isset( $this->screen_hooks[ $screen->id ] ) ) {
			return $classes . ' alkamy-custom-types-screen';
		}
		return $classes;
	}

	/**
	 * Render the React mount root.
	 *
	 * @return void
	 */
	public function render_root(): void {
		echo '<div id="alkamy-custom-types-root" class="alkamy-custom-types-root"></div>';
	}

	/**
	 * Enqueue WPDS admin assets strictly on matching $hook_suffix.
	 *
	 * @param string $hook_suffix Current admin screen hook suffix.
	 * @return void
	 */
	public function enqueue_admin_assets( string $hook_suffix ): void {
		if ( ! isset( $this->screen_hooks[ $hook_suffix ] ) ) {
			return;
		}

		$screen_cfg = $this->screen_hooks[ $hook_suffix ];
		if ( 'records' === $screen_cfg['screen'] && empty( $screen_cfg['targetSlug'] ) ) {
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$screen_cfg['targetKind'] = isset( $_GET['kind'] ) ? sanitize_key( wp_unslash( $_GET['kind'] ) ) : 'post_type';
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$screen_cfg['targetSlug'] = isset( $_GET['target'] ) ? sanitize_key( wp_unslash( $_GET['target'] ) ) : '';
		}

		$editor_screens = array(
			'post_type_editor',
			'taxonomy_editor',
			'field_group_editor',
			'table_editor',
			'view_editor',
			'options_page_editor',
			'form_editor',
		);
		if ( in_array( $screen_cfg['screen'], $editor_screens, true ) ) {
			// phpcs:ignore WordPress.Security.NonceVerification.Recommended
			$entity_id              = isset( $_GET['id'] ) ? absint( wp_unslash( $_GET['id'] ) ) : 0;
			$screen_cfg['entityId'] = $entity_id;
			$screen_cfg['formId']   = $entity_id;
			if ( 'view_editor' === $screen_cfg['screen'] ) {
				// phpcs:ignore WordPress.Security.NonceVerification.Recommended
				$screen_cfg['targetKind'] = isset( $_GET['target_kind'] ) ? sanitize_key( wp_unslash( $_GET['target_kind'] ) ) : '';
				// phpcs:ignore WordPress.Security.NonceVerification.Recommended
				$screen_cfg['targetSlug'] = isset( $_GET['target_slug'] ) ? sanitize_key( wp_unslash( $_GET['target_slug'] ) ) : '';
			}
		}

		$asset_file = ALKAMY_CUSTOM_TYPES_DIR . 'build/index.asset.php';
		$asset      = file_exists( $asset_file ) ? require $asset_file : array(
			'dependencies' => array( 'wp-element', 'wp-components', 'wp-api-fetch', 'wp-i18n' ),
			'version'      => ALKAMY_CUSTOM_TYPES_VERSION,
		);

		$deps = array_values( array_unique( array_merge( (array) ( $asset['dependencies'] ?? array() ), array( 'wp-components', 'wp-api-fetch', 'wp-element', 'wp-i18n' ) ) ) );

		wp_enqueue_style( 'wp-components' );
		$style_deps = array( 'wp-components' );
		if ( wp_style_is( 'wp-theme', 'registered' ) ) {
			wp_enqueue_style( 'wp-theme' );
			$style_deps[] = 'wp-theme';
		}

		if ( file_exists( ALKAMY_CUSTOM_TYPES_DIR . 'build/index.css' ) ) {
			wp_enqueue_style(
				'alkamy-custom-types-admin-components',
				ALKAMY_CUSTOM_TYPES_URL . 'build/index.css',
				$style_deps,
				(string) ( $asset['version'] ?? ALKAMY_CUSTOM_TYPES_VERSION )
			);
			$style_deps[] = 'alkamy-custom-types-admin-components';
		}
		if ( file_exists( ALKAMY_CUSTOM_TYPES_DIR . 'build/style-index.css' ) ) {
			wp_enqueue_style(
				'alkamy-custom-types-admin',
				ALKAMY_CUSTOM_TYPES_URL . 'build/style-index.css',
				$style_deps,
				(string) ( $asset['version'] ?? ALKAMY_CUSTOM_TYPES_VERSION )
			);
		}

		wp_enqueue_script(
			'alkamy-custom-types-admin',
			ALKAMY_CUSTOM_TYPES_URL . 'build/index.js',
			$deps,
			(string) ( $asset['version'] ?? ALKAMY_CUSTOM_TYPES_VERSION ),
			true
		);

		$boot = array_merge(
			$screen_cfg,
			array(
				'version'          => ALKAMY_CUSTOM_TYPES_VERSION,
				'restRoot'         => rest_url( 'alkamy-custom-types/v1' ),
				'nonce'            => wp_create_nonce( 'wp_rest' ),
				'ajaxUrl'          => admin_url( 'admin-ajax.php' ),
				'classicColsNonce' => wp_create_nonce( 'alkamy_ct_classic_cols' ),
				'adminUrl'         => admin_url( 'admin.php' ),
				'recordsUrl'       => admin_url( 'admin.php?page=alkamy-custom-types-records' ),
				'urls'             => array(
					'overview'          => admin_url( 'admin.php?page=' . self::TOP_SLUG ),
					'postTypes'         => admin_url( 'admin.php?page=alkamy-custom-types-post-types' ),
					'postTypeEditor'    => admin_url( 'admin.php?page=alkamy-custom-types-post-type-editor' ),
					'taxonomies'        => admin_url( 'admin.php?page=alkamy-custom-types-taxonomies' ),
					'taxonomyEditor'    => admin_url( 'admin.php?page=alkamy-custom-types-taxonomy-editor' ),
					'fieldGroups'       => admin_url( 'admin.php?page=alkamy-custom-types-field-groups' ),
					'fieldGroupEditor'  => admin_url( 'admin.php?page=alkamy-custom-types-field-group-editor' ),
					'tables'            => admin_url( 'admin.php?page=alkamy-custom-types-tables' ),
					'tableEditor'       => admin_url( 'admin.php?page=alkamy-custom-types-table-editor' ),
					'views'             => admin_url( 'admin.php?page=alkamy-custom-types-views' ),
					'viewEditor'        => admin_url( 'admin.php?page=alkamy-custom-types-view-editor' ),
					'optionsPages'      => admin_url( 'admin.php?page=alkamy-custom-types-options-pages' ),
					'optionsPageEditor' => admin_url( 'admin.php?page=alkamy-custom-types-options-page-editor' ),
					'forms'             => admin_url( 'admin.php?page=alkamy-custom-types-forms' ),
					'formEditor'        => admin_url( 'admin.php?page=alkamy-custom-types-form-editor' ),
					'settings'          => admin_url( 'admin.php?page=alkamy-custom-types-settings' ),
				),
				'canManage'        => current_user_can( Capabilities::MANAGE ) || current_user_can( 'manage_options' ),
				'canEdit'          => current_user_can( Capabilities::EDIT ) || current_user_can( 'manage_options' ),
				'canDelete'        => current_user_can( Capabilities::DELETE ) || current_user_can( 'manage_options' ),
			)
		);

		wp_add_inline_script(
			'alkamy-custom-types-admin',
			'window.alkamyCustomTypesBoot = ' . wp_json_encode( $boot ) . ';',
			'before'
		);
	}

	/**
	 * Enqueue Block Editor Custom Fields document sidebar when active post type has matching Field Groups.
	 *
	 * @return void
	 */
	public function enqueue_editor_assets(): void {
		$cfg = $this->settings->get();
		if ( empty( $cfg['enable_editor_sidebar'] ) ) {
			return;
		}
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || empty( $screen->post_type ) ) {
			return;
		}
		$groups = $this->registrar->get_field_groups_for_target( 'post_type', (string) $screen->post_type );
		if ( empty( $groups ) ) {
			return;
		}

		$asset_file = ALKAMY_CUSTOM_TYPES_DIR . 'build/editor.asset.php';
		if ( ! file_exists( ALKAMY_CUSTOM_TYPES_DIR . 'build/editor.js' ) ) {
			return;
		}
		$asset = file_exists( $asset_file ) ? require $asset_file : array(
			'dependencies' => array( 'wp-plugins', 'wp-editor', 'wp-components', 'wp-data', 'wp-element', 'wp-i18n' ),
			'version'      => ALKAMY_CUSTOM_TYPES_VERSION,
		);

		wp_enqueue_script(
			'alkamy-custom-types-editor',
			ALKAMY_CUSTOM_TYPES_URL . 'build/editor.js',
			(array) ( $asset['dependencies'] ?? array() ),
			(string) ( $asset['version'] ?? ALKAMY_CUSTOM_TYPES_VERSION ),
			true
		);

		wp_add_inline_script(
			'alkamy-custom-types-editor',
			'window.alkamyCustomTypesEditorBoot = ' . wp_json_encode(
				array(
					'postType' => (string) $screen->post_type,
					'groups'   => $groups,
					'version'  => ALKAMY_CUSTOM_TYPES_VERSION,
				)
			) . ';',
			'before'
		);
	}
}
