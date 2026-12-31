<?php
/**
 * Dynamic runtime registration for CPTs, Taxonomies, Post Meta, Block Bindings, and Classic Meta Boxes.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Integration;

use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Service\FieldSanitizer;
use Alkamy\CustomTypes\Service\HistoricalFieldReader;
use Alkamy\CustomTypes\Service\RelationService;
use Alkamy\CustomTypes\Service\SettingsService;

/**
 * Registers active post types, taxonomies, meta keys, and Block Bindings at runtime.
 */
final class TypeRegistrar {
	/** Field ownership applies only to the classic post editor. */
	public const CLASSIC_FIELD_FILTER = 'alkamy_custom_types_classic_field_enabled';

	/**
	 * Option flag triggering a one-time rewrite flush on next init.
	 */
	public const FLUSH_REWRITE_OPTION = 'alkamy_custom_types_flush_rewrite';

	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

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
	 * Settings service.
	 *
	 * @var SettingsService
	 */
	private SettingsService $settings;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository $repository Schema repository.
	 * @param FieldSanitizer   $sanitizer  Field sanitizer.
	 * @param RelationService  $relations  Relation service.
	 * @param SettingsService  $settings   Settings service.
	 */
	public function __construct(
		SchemaRepository $repository,
		FieldSanitizer $sanitizer,
		RelationService $relations,
		SettingsService $settings
	) {
		$this->repository = $repository;
		$this->sanitizer  = $sanitizer;
		$this->relations  = $relations;
		$this->settings   = $settings;
	}

	/**
	 * Hook into WordPress lifecycle.
	 *
	 * @return void
	 */
	public function register_hooks(): void {
		add_action( 'init', array( $this, 'register_all' ), 5 );
		add_action( 'init', array( $this, 'maybe_flush_rewrites' ), 99 );
		add_action( 'add_meta_boxes', array( $this, 'register_classic_meta_boxes' ), 10, 2 );
		add_action( 'save_post', array( $this, 'save_classic_meta_box' ), 10, 2 );
		add_filter( 'woocommerce_product_data_tabs', array( $this, 'register_product_data_tabs' ), 20 );
		add_action( 'woocommerce_product_data_panels', array( $this, 'render_product_data_panels' ) );
	}

	/**
	 * Flag rewrite rules to flush on the next init pass.
	 *
	 * @return void
	 */
	public static function schedule_rewrite_flush(): void {
		update_option( self::FLUSH_REWRITE_OPTION, 1, false );
	}

	/**
	 * Register active post types, taxonomies, meta keys, and Block Bindings source.
	 *
	 * @return void
	 */
	public function register_all(): void {
		$this->register_post_types();
		$this->register_taxonomies();
		$this->register_field_meta();
		$this->register_block_bindings();
	}

	/**
	 * Flush rewrite rules once when scheduled.
	 *
	 * @return void
	 */
	public function maybe_flush_rewrites(): void {
		if ( ! get_option( self::FLUSH_REWRITE_OPTION ) ) {
			return;
		}
		delete_option( self::FLUSH_REWRITE_OPTION );
		if ( function_exists( 'flush_rewrite_rules' ) ) {
			flush_rewrite_rules( false );
		}
	}

	/**
	 * Return all active Field Groups whose location rules match a given target.
	 *
	 * @param string $kind Target kind: post_type | taxonomy | options_page | custom_table | user.
	 * @param string $slug Target slug (e.g. 'portfolio', 'site-settings').
	 * @return array<int, array<string, mixed>>
	 */
	public function get_field_groups_for_target( string $kind, string $slug ): array {
		$groups  = $this->repository->all( 'field_groups', true );
		$matched = array();

		foreach ( $groups as $group ) {
			$rules = is_array( $group['location_rules'] ?? null ) ? $group['location_rules'] : array();
			if ( $this->matches_location( $rules, $kind, $slug ) ) {
				$matched[] = $group;
			}
		}

		return $matched;
	}

	/**
	 * Return flat list of allowlisted field definitions for a target.
	 *
	 * @param string $kind Target kind.
	 * @param string $slug Target slug.
	 * @return array<int, array<string, mixed>>
	 */
	public function get_fields_for_target( string $kind, string $slug ): array {
		$groups = $this->get_field_groups_for_target( $kind, $slug );
		$fields = array();
		$seen   = array();

		foreach ( $groups as $group ) {
			$list = is_array( $group['fields'] ?? null ) ? $group['fields'] : array();
			foreach ( $list as $field ) {
				if ( ! is_array( $field ) || ! FieldSanitizer::is_exposable( $field ) ) {
					continue;
				}
				$name = (string) ( $field['name'] ?? '' );
				if ( '' === $name || isset( $seen[ $name ] ) ) {
					continue;
				}
				$seen[ $name ] = true;
				$fields[]      = $field;
			}
		}

		return $fields;
	}

	/**
	 * Evaluate location rules against a target kind and slug.
	 *
	 * @param array<int, mixed> $rules Location rule rows ({param, operator, value}).
	 * @param string            $kind  Target kind.
	 * @param string            $slug  Target slug.
	 * @return bool
	 */
	public function matches_location( array $rules, string $kind, string $slug ): bool {
		if ( empty( $rules ) ) {
			return false;
		}
		foreach ( $rules as $rule ) {
			if ( ! is_array( $rule ) ) {
				continue;
			}
			$param    = sanitize_key( (string) ( $rule['param'] ?? '' ) );
			$operator = (string) ( $rule['operator'] ?? '==' );
			$value    = sanitize_key( (string) ( $rule['value'] ?? '' ) );
			if ( 'post_category' === $param && 'post_type' === $kind && 'post' === $slug && function_exists( 'has_category' ) ) {
				$post_id = get_the_ID();
				$term    = preg_replace( '/^category:/', '', (string) ( $rule['value'] ?? '' ) );
				if ( $post_id && $term && has_category( $term, $post_id ) === ( '!=' !== $operator ) ) {
					return true;
				}
				continue;
			}
			if ( $param !== $kind ) {
				continue;
			}
			$equals = ( 'all' === $value || sanitize_key( $slug ) === $value );
			if ( '!=' === $operator ) {
				if ( ! $equals ) {
					return true;
				}
			} elseif ( $equals ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Register active Custom Post Types via register_post_type().
	 *
	 * @return void
	 */
	private function register_post_types(): void {
		if ( ! function_exists( 'register_post_type' ) ) {
			return;
		}

		foreach ( $this->repository->all( 'post_types', true ) as $cpt ) {
			$slug = sanitize_key( (string) ( $cpt['slug'] ?? '' ) );
			if ( '' === $slug || strlen( $slug ) > 20 || post_type_exists( $slug ) ) {
				continue;
			}

			$singular = ! empty( $cpt['singular_label'] ) ? (string) $cpt['singular_label'] : ucfirst( $slug );
			$plural   = ! empty( $cpt['plural_label'] ) ? (string) $cpt['plural_label'] : $singular . 's';
			$supports = is_array( $cpt['supports'] ?? null ) && ! empty( $cpt['supports'] )
				? array_values( array_map( 'sanitize_key', $cpt['supports'] ) )
				: array( 'title', 'editor', 'thumbnail', 'custom-fields' );

			if ( ! in_array( 'custom-fields', $supports, true ) ) {
				$supports[] = 'custom-fields';
			}

			$rewrite_cfg   = is_array( $cpt['rewrite'] ?? null ) ? $cpt['rewrite'] : array();
			$rewrite_slug  = ! empty( $rewrite_cfg['slug'] ) ? sanitize_title( (string) $rewrite_cfg['slug'] ) : $slug;
			$custom_labels = is_array( $cpt['labels'] ?? null ) ? $cpt['labels'] : array();
			$extra_args    = is_array( $cpt['args'] ?? null ) ? $cpt['args'] : array();

			$default_labels = array(
				'name'          => $plural,
				'singular_name' => $singular,
				'menu_name'     => $plural,
				'add_new_item'  => sprintf(
					/* translators: %s: singular post type label */
					__( 'Add New %s', 'alkamy-custom-types' ),
					$singular
				),
				'edit_item'     => sprintf(
					/* translators: %s: singular post type label */
					__( 'Edit %s', 'alkamy-custom-types' ),
					$singular
				),
				'new_item'      => sprintf(
					/* translators: %s: singular post type label */
					__( 'New %s', 'alkamy-custom-types' ),
					$singular
				),
				'view_item'     => sprintf(
					/* translators: %s: singular post type label */
					__( 'View %s', 'alkamy-custom-types' ),
					$singular
				),
				'search_items'  => sprintf(
					/* translators: %s: plural post type label */
					__( 'Search %s', 'alkamy-custom-types' ),
					$plural
				),
				'all_items'     => sprintf(
					/* translators: %s: plural post type label */
					__( 'All %s', 'alkamy-custom-types' ),
					$plural
				),
			);

			foreach ( $custom_labels as $lk => $lv ) {
				$clean_val = sanitize_text_field( (string) $lv );
				if ( '' !== $clean_val ) {
					$default_labels[ sanitize_key( (string) $lk ) ] = $clean_val;
				}
			}

			$has_archive = ! empty( $cpt['has_archive'] );
			if ( $has_archive && ! empty( $extra_args['archive_slug'] ) ) {
				$has_archive = sanitize_title( (string) $extra_args['archive_slug'] );
			}

			$args = array(
				'label'               => $plural,
				'labels'              => $default_labels,
				'description'         => (string) ( $cpt['description'] ?? '' ),
				'public'              => ! empty( $cpt['is_public'] ),
				'exclude_from_search' => ! empty( $extra_args['exclude_from_search'] ),
				'show_ui'             => array_key_exists( 'show_ui', $extra_args ) ? (bool) $extra_args['show_ui'] : true,
				'show_in_menu'        => array_key_exists( 'show_in_menu', $extra_args ) ? (bool) $extra_args['show_in_menu'] : true,
				'show_in_rest'        => ! empty( $cpt['show_in_rest'] ),
				'has_archive'         => $has_archive,
				'hierarchical'        => ! empty( $cpt['hierarchical'] ),
				'menu_icon'           => ! empty( $cpt['menu_icon'] ) ? (string) $cpt['menu_icon'] : 'dashicons-admin-post',
				'menu_position'       => max( 5, (int) ( $cpt['menu_position'] ?? 25 ) ),
				'supports'            => $supports,
				'taxonomies'          => is_array( $cpt['taxonomies'] ?? null ) ? array_values( array_map( 'sanitize_key', $cpt['taxonomies'] ) ) : array(),
				'capability_type'     => ! empty( $extra_args['capability_type'] ) ? sanitize_key( (string) $extra_args['capability_type'] ) : 'post',
				'map_meta_cap'        => array_key_exists( 'map_meta_cap', $extra_args ) ? (bool) $extra_args['map_meta_cap'] : true,
				'can_export'          => array_key_exists( 'can_export', $extra_args ) ? (bool) $extra_args['can_export'] : true,
				'delete_with_user'    => ! empty( $extra_args['delete_with_user'] ),
				'query_var'           => array_key_exists( 'query_var', $extra_args ) ? (bool) $extra_args['query_var'] : true,
				'rewrite'             => array(
					'slug'       => $rewrite_slug,
					'with_front' => array_key_exists( 'with_front', $rewrite_cfg ) ? (bool) $rewrite_cfg['with_front'] : true,
				),
			);

			if ( ! empty( $extra_args['rest_base'] ) ) {
				$args['rest_base'] = sanitize_title( (string) $extra_args['rest_base'] );
			}
			if ( ! empty( $extra_args['rest_namespace'] ) ) {
				$args['rest_namespace'] = sanitize_text_field( (string) $extra_args['rest_namespace'] );
			}

			register_post_type( $slug, $args );
		}
	}

	/**
	 * Register active Custom Taxonomies via register_taxonomy().
	 *
	 * @return void
	 */
	private function register_taxonomies(): void {
		if ( ! function_exists( 'register_taxonomy' ) ) {
			return;
		}

		foreach ( $this->repository->all( 'taxonomies', true ) as $tax ) {
			$slug = sanitize_key( (string) ( $tax['slug'] ?? '' ) );
			if ( '' === $slug || strlen( $slug ) > 32 || taxonomy_exists( $slug ) ) {
				continue;
			}

			$singular      = ! empty( $tax['singular_label'] ) ? (string) $tax['singular_label'] : ucfirst( $slug );
			$plural        = ! empty( $tax['plural_label'] ) ? (string) $tax['plural_label'] : $singular . 's';
			$object_types  = is_array( $tax['object_types'] ?? null ) && ! empty( $tax['object_types'] )
				? array_values( array_map( 'sanitize_key', $tax['object_types'] ) )
				: array( 'post' );
			$rewrite_cfg   = is_array( $tax['rewrite'] ?? null ) ? $tax['rewrite'] : array();
			$rewrite_slug  = ! empty( $rewrite_cfg['slug'] ) ? sanitize_title( (string) $rewrite_cfg['slug'] ) : $slug;
			$custom_labels = is_array( $tax['labels'] ?? null ) ? $tax['labels'] : array();
			$extra_args    = is_array( $tax['args'] ?? null ) ? $tax['args'] : array();

			$tax_labels = array(
				'name'          => $plural,
				'singular_name' => $singular,
				'menu_name'     => $plural,
			);
			foreach ( $custom_labels as $lk => $lv ) {
				$clean_val = sanitize_text_field( (string) $lv );
				if ( '' !== $clean_val ) {
					$tax_labels[ sanitize_key( (string) $lk ) ] = $clean_val;
				}
			}

			$tax_args = array(
				'label'              => $plural,
				'labels'             => $tax_labels,
				'description'        => (string) ( $tax['description'] ?? '' ),
				'public'             => ! empty( $tax['is_public'] ),
				'show_ui'            => array_key_exists( 'show_ui', $extra_args ) ? (bool) $extra_args['show_ui'] : true,
				'show_in_menu'       => array_key_exists( 'show_in_menu', $extra_args ) ? (bool) $extra_args['show_in_menu'] : true,
				'show_in_rest'       => ! empty( $tax['show_in_rest'] ),
				'hierarchical'       => ! empty( $tax['hierarchical'] ),
				'show_admin_column'  => ! empty( $tax['show_admin_column'] ),
				'show_in_quick_edit' => array_key_exists( 'show_in_quick_edit', $extra_args ) ? (bool) $extra_args['show_in_quick_edit'] : true,
				'show_tagcloud'      => array_key_exists( 'show_tagcloud', $extra_args ) ? (bool) $extra_args['show_tagcloud'] : true,
				'sort'               => ! empty( $extra_args['sort'] ),
				'query_var'          => array_key_exists( 'query_var', $extra_args ) ? (bool) $extra_args['query_var'] : true,
				'rewrite'            => array(
					'slug'         => $rewrite_slug,
					'with_front'   => array_key_exists( 'with_front', $rewrite_cfg ) ? (bool) $rewrite_cfg['with_front'] : true,
					'hierarchical' => ! empty( $rewrite_cfg['hierarchical'] ),
				),
			);

			if ( ! empty( $extra_args['rest_base'] ) ) {
				$tax_args['rest_base'] = sanitize_title( (string) $extra_args['rest_base'] );
			}
			if ( ! empty( $extra_args['default_term_name'] ) ) {
				$tax_args['default_term'] = array(
					'name' => sanitize_text_field( (string) $extra_args['default_term_name'] ),
					'slug' => ! empty( $extra_args['default_term_slug'] ) ? sanitize_title( (string) $extra_args['default_term_slug'] ) : sanitize_title( (string) $extra_args['default_term_name'] ),
				);
			}

			register_taxonomy( $slug, $object_types, $tax_args );
		}
	}

	/**
	 * Register post meta keys for active post_type field groups so REST & Block Editor stay in sync.
	 *
	 * @return void
	 */
	private function register_field_meta(): void {
		if ( ! function_exists( 'register_post_meta' ) ) {
			return;
		}

		foreach ( $this->repository->all( 'field_groups', true ) as $group ) {
			$rules  = is_array( $group['location_rules'] ?? null ) ? $group['location_rules'] : array();
			$fields = is_array( $group['fields'] ?? null ) ? $group['fields'] : array();

			$post_types = array();
			foreach ( $rules as $rule ) {
				if ( is_array( $rule ) && 'post_type' === ( $rule['param'] ?? '' ) && '!=' !== ( $rule['operator'] ?? '==' ) ) {
					$pt = sanitize_key( (string) ( $rule['value'] ?? '' ) );
					if ( '' !== $pt ) {
						$post_types[] = ( 'all' === $pt ) ? '' : $pt;
					}
				}
			}
			if ( empty( $post_types ) ) {
				continue;
			}

			foreach ( array_unique( $post_types ) as $post_type ) {
				foreach ( $fields as $field ) {
					if ( ! is_array( $field ) || ! FieldSanitizer::is_exposable( $field ) || empty( $field['show_in_rest'] ) ) {
						continue;
					}
					$name = (string) ( $field['name'] ?? '' );
					if ( '' === $name ) {
						continue;
					}
					$meta_type = $this->meta_schema_type( (string) ( $field['type'] ?? 'text' ) );
					$args      = array(
						'single'        => true,
						'type'          => $meta_type,
						'show_in_rest'  => 'array' === $meta_type ? array(
							'schema' => array(
								'type'  => 'array',
								'items' => array( 'type' => array( 'string', 'number', 'integer', 'boolean', 'object' ) ),
							),
						) : true,
						'auth_callback' => static fn(): bool => current_user_can( 'edit_posts' ),
					);
					register_post_meta( $post_type, $name, $args );
				}
			}
		}
	}

	/**
	 * Register native WordPress 6.9+ Block Bindings source `alkamy/field`.
	 *
	 * @return void
	 */
	private function register_block_bindings(): void {
		$cfg = $this->settings->get();
		if ( empty( $cfg['enable_block_bindings'] ) || ! function_exists( 'register_block_bindings_source' ) ) {
			return;
		}

		register_block_bindings_source(
			'alkamy/field',
			array(
				'label'              => __( 'Alkamy Custom Field', 'alkamy-custom-types' ),
				'uses_context'       => array( 'postId', 'postType' ),
				'get_value_callback' => array( $this, 'resolve_block_binding_value' ),
			)
		);
	}

	/**
	 * Resolve a bound custom field value safely for WordPress Block Bindings.
	 *
	 * Only returns values for fields explicitly marked `allow_in_bindings => true` and never password fields.
	 *
	 * @param array<string, mixed> $source_args    Binding args (`key`, optional `options_page`).
	 * @param mixed                $block_instance WP_Block instance.
	 * @param string               $attribute_name Target block attribute name.
	 * @return mixed
	 */
	public function resolve_block_binding_value( array $source_args, $block_instance, string $attribute_name ) {
		$field_name = sanitize_key( (string) ( $source_args['key'] ?? '' ) );
		if ( '' === $field_name ) {
			return null;
		}

		// Options Page binding mode.
		if ( ! empty( $source_args['options_page'] ) ) {
			$page_slug = sanitize_key( (string) $source_args['options_page'] );
			$fields    = $this->get_fields_for_target( 'options_page', $page_slug );
			$matched   = $this->find_bindable_field( $fields, $field_name );
			if ( null === $matched ) {
				return null;
			}
			$page = $this->repository->find_by_slug( 'options_pages', $page_slug );
			$vals = is_array( $page['values'] ?? null ) ? $page['values'] : array();
			return $this->format_bound_value( $matched, $vals[ $field_name ] ?? null, $attribute_name );
		}

		$context   = ( is_object( $block_instance ) && isset( $block_instance->context ) && is_array( $block_instance->context ) ) ? $block_instance->context : array();
		$post_id   = (int) ( $context['postId'] ?? get_the_ID() );
		$post_type = (string) ( $context['postType'] ?? ( $post_id > 0 ? get_post_type( $post_id ) : '' ) );
		if ( $post_id <= 0 || '' === $post_type ) {
			return null;
		}

		$fields  = $this->get_fields_for_target( 'post_type', $post_type );
		$matched = $this->find_bindable_field( $fields, $field_name );
		if ( null === $matched ) {
			return null;
		}

		$raw = get_post_meta( $post_id, $field_name, true );
		return $this->format_bound_value( $matched, $raw, $attribute_name );
	}

	/**
	 * Leave externally managed fields registered for reads, but skip their form and writes.
	 *
	 * @param array<int, mixed> $fields Field definitions.
	 * @param \WP_Post          $post   Current post.
	 * @return array<int, mixed>
	 */
	private function classic_fields( array $fields, \WP_Post $post ): array {
		return array_filter(
			$fields,
			static fn( $field ): bool => is_array( $field ) && (bool) apply_filters( self::CLASSIC_FIELD_FILTER, true, $field, $post )
		);
	}

	/**
	 * Whether WooCommerce product field groups render inside Product data -> tabs
	 * instead of as standalone classic meta boxes.
	 *
	 * @return bool
	 */
	public static function uses_woocommerce_product_tabs(): bool {
		return (bool) apply_filters( 'alkamy_custom_types_use_product_data_tabs', class_exists( 'WooCommerce' ) );
	}

	/**
	 * Register classic meta boxes for non-Block Editor post editing fallback.
	 *
	 * @param string $post_type Current screen post type.
	 * @param mixed  $post Object passed by the meta box hook.
	 * @return void
	 */
	public function register_classic_meta_boxes( string $post_type, mixed $post = null ): void {
		if ( 'product' === $post_type && self::uses_woocommerce_product_tabs() ) {
			return;
		}

		$groups = $this->get_field_groups_for_target( 'post_type', $post_type );
		foreach ( $groups as $group ) {
			if ( $post instanceof \WP_Post && empty( $this->classic_fields( (array) ( $group['fields'] ?? array() ), $post ) ) ) {
				continue;
			}
			add_meta_box(
				'alkamy_types_group_' . (int) $group['id'],
				(string) $group['title'],
				array( $this, 'render_classic_meta_box' ),
				$post_type,
				in_array( $group['position'], array( 'normal', 'side', 'advanced' ), true ) ? (string) $group['position'] : 'normal',
				in_array( $group['priority'], array( 'high', 'core', 'default', 'low' ), true ) ? (string) $group['priority'] : 'high',
				array( 'group' => $group )
			);
		}
	}

	/**
	 * Register WooCommerce Product data tabs for active product field groups.
	 *
	 * @param array<string, mixed> $tabs Existing WooCommerce Product data tabs.
	 * @return array<string, mixed>
	 */
	public function register_product_data_tabs( array $tabs ): array {
		if ( ! self::uses_woocommerce_product_tabs() ) {
			return $tabs;
		}

		global $post;
		$current_post = $post instanceof \WP_Post ? $post : null;
		$groups       = $this->get_product_data_groups( $current_post );
		$priority     = 68;

		foreach ( $groups as $group ) {
			$group_id = (int) ( $group['id'] ?? 0 );
			if ( $group_id <= 0 ) {
				continue;
			}

			$title = trim( (string) ( $group['title'] ?? '' ) );
			$label = $this->format_product_tab_label( $title );

			$tabs[ 'alkamy_types_group_' . $group_id ] = array(
				'label'    => '' !== $label ? $label : __( 'Custom Fields', 'alkamy-custom-types' ),
				'target'   => 'alkamy_types_product_group_' . $group_id,
				'class'    => array(),
				'priority' => $priority,
			);
			++$priority;
		}

		return $tabs;
	}

	/**
	 * Render WooCommerce Product data panels for active product field groups.
	 *
	 * @return void
	 */
	public function render_product_data_panels(): void {
		if ( ! self::uses_woocommerce_product_tabs() ) {
			return;
		}

		global $post;
		if ( ! ( $post instanceof \WP_Post ) ) {
			return;
		}

		$groups        = $this->get_product_data_groups( $post );
		$nonce_emitted = false;

		foreach ( $groups as $group ) {
			$group_id = (int) ( $group['id'] ?? 0 );
			if ( $group_id <= 0 ) {
				continue;
			}

			$fields = $this->classic_fields( (array) ( $group['fields'] ?? array() ), $post );
			$fields = array_values(
				array_filter(
					$fields,
					static fn( $field ): bool => is_array( $field ) && FieldSanitizer::is_exposable( $field )
				)
			);
			if ( empty( $fields ) ) {
				continue;
			}

			echo '<div id="alkamy_types_product_group_' . esc_attr( (string) $group_id ) . '" class="panel woocommerce_options_panel hidden" style="padding-bottom:0;">';
			if ( ! $nonce_emitted ) {
				wp_nonce_field( 'alkamy_types_meta_save_' . $post->ID, 'alkamy_types_meta_nonce' );
				$nonce_emitted = true;
			}

			echo '<div class="options_group alkamy-types-product-fields">';
			foreach ( $fields as $field ) {
				$this->render_product_tab_field( $post, $field );
			}
			echo '</div>';

			$this->render_classic_footer( true );
			echo '</div>';
		}
	}

	/**
	 * Return active product field groups that expose at least one classic field.
	 *
	 * @param \WP_Post|null $post Optional current product post.
	 * @return array<int, array<string, mixed>>
	 */
	private function get_product_data_groups( ?\WP_Post $post = null ): array {
		$groups   = $this->get_field_groups_for_target( 'post_type', 'product' );
		$filtered = array();

		foreach ( $groups as $group ) {
			$fields = (array) ( $group['fields'] ?? array() );
			if ( $post instanceof \WP_Post ) {
				$fields = $this->classic_fields( $fields, $post );
			}

			$has_exposable = false;
			foreach ( $fields as $field ) {
				if ( is_array( $field ) && FieldSanitizer::is_exposable( $field ) ) {
					$has_exposable = true;
					break;
				}
			}

			if ( $has_exposable ) {
				$filtered[] = $group;
			}
		}

		return $filtered;
	}

	/**
	 * Trim redundant leading "Products — " / "Product - " prefixes for compact Product data tab labels.
	 *
	 * @param string $title Field group title.
	 * @return string
	 */
	public function format_product_tab_label( string $title ): string {
		$trimmed = trim( $title );
		if ( '' === $trimmed ) {
			return '';
		}

		$stripped = (string) preg_replace( '/^products?\s*(?:—|–|-|:)\s*/iu', '', $trimmed );
		$stripped = trim( $stripped );

		return '' !== $stripped ? $stripped : $trimmed;
	}

	/**
	 * Render a single field using native WooCommerce Product data `.form-field` markup.
	 *
	 * @param \WP_Post             $post  Current product post.
	 * @param array<string, mixed> $field Field definition.
	 * @return void
	 */
	private function render_product_tab_field( \WP_Post $post, array $field ): void {
		$name  = (string) ( $field['name'] ?? '' );
		$label = (string) ( $field['label'] ?? $name );
		$type  = (string) ( $field['type'] ?? 'text' );

		if ( 'tab' === $type || 'message' === $type ) {
			echo '<p class="form-field alkamy-types-message-field"><label>' . esc_html( $label ) . '</label>';
			if ( ! empty( $field['message'] ) ) {
				echo '<span class="description">' . esc_html( (string) $field['message'] ) . '</span>';
			}
			echo '</p>';
			return;
		}

		$val = get_post_meta( $post->ID, $name, true );
		if ( in_array( $type, array( 'group', 'repeater' ), true ) ) {
			$reader = new HistoricalFieldReader( null, true );
			if ( $name !== $reader->storage_key( $post->ID, $field ) ) {
				$val = $reader->post( $post->ID, $field );
			}
		}
		if ( 'date' === $type && ! empty( $field['compact_date'] ) && is_string( $val ) ) {
			$val = preg_replace( '/^([0-9]{4})([0-9]{2})([0-9]{2})$/D', '$1-$2-$3', $val );
		}
		if ( 'google_map' === $type ) {
			foreach ( array(
				'address' => __( 'Address', 'alkamy-custom-types' ),
				'lat'     => __( 'Latitude', 'alkamy-custom-types' ),
				'lng'     => __( 'Longitude', 'alkamy-custom-types' ),
			) as $part => $caption ) {
				$part_id = 'alkamy_field_' . sanitize_html_class( $name . '_' . $part );
				echo '<p class="form-field">';
				echo '<label for="' . esc_attr( $part_id ) . '">' . esc_html( $label . ' — ' . $caption ) . '</label>';
				echo '<input type="text" class="short" id="' . esc_attr( $part_id ) . '" name="alkamy_fields[' . esc_attr( $name ) . '][' . esc_attr( $part ) . ']" value="' . esc_attr( is_array( $val ) ? (string) ( $val[ $part ] ?? '' ) : '' ) . '" />';
				echo '</p>';
			}
			return;
		}

		$id = 'alkamy_field_' . sanitize_html_class( $name );
		echo '<p class="form-field ' . esc_attr( $id ) . '_field">';
		echo '<label for="' . esc_attr( $id ) . '">' . esc_html( $label ) . '</label>';

		if ( in_array( $type, array( 'textarea', 'wysiwyg', 'code' ), true ) ) {
			echo '<textarea id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" rows="3" class="short" style="width:100%;max-width:460px;">' . esc_textarea( is_scalar( $val ) ? (string) $val : '' ) . '</textarea>';
		} elseif ( 'toggle' === $type ) {
			echo '<input type="hidden" name="alkamy_fields[' . esc_attr( $name ) . ']" value="0" />';
			echo '<input type="checkbox" class="checkbox" id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" value="1" ' . checked( ! empty( $val ), true, false ) . ' style="margin-right:8px;" />';
			$toggle_desc = ! empty( $field['instructions'] ) ? (string) $field['instructions'] : __( 'Enabled', 'alkamy-custom-types' );
			echo '<span class="description">' . esc_html( $toggle_desc ) . '</span>';
			echo '</p>';
			return;
		} elseif ( in_array( $type, array( 'select', 'radio' ), true ) && ! empty( $field['choices'] ) && is_array( $field['choices'] ) ) {
			echo '<select id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" class="select short">';
			echo '<option value="">' . esc_html__( '— Select —', 'alkamy-custom-types' ) . '</option>';
			foreach ( $field['choices'] as $ck => $cv ) {
				echo '<option value="' . esc_attr( (string) $ck ) . '" ' . selected( (string) $val, (string) $ck, false ) . '>' . esc_html( (string) $cv ) . '</option>';
			}
			echo '</select>';
		} elseif ( 'post_object' === $type && ! empty( $field['multiple'] ) ) {
			$ids = is_array( $val ) ? $val : array();
			echo '<input type="text" id="' . esc_attr( $id ) . '" name="alkamy_post_ids[' . esc_attr( $name ) . ']" value="' . esc_attr( implode( ', ', array_map( 'absint', $ids ) ) ) . '" class="short" style="width:100%;max-width:460px;" />';
			echo '<span class="description">' . esc_html__( 'Post IDs, separated by commas.', 'alkamy-custom-types' ) . '</span>';
		} elseif ( in_array( $type, array( 'group', 'repeater', 'flexible_content', 'link', 'gallery', 'relationship', 'multi_select', 'checkbox' ), true ) ) {
			$json_val = is_string( $val ) ? $val : (string) wp_json_encode( ! empty( $val ) ? $val : array() );
			echo '<textarea id="' . esc_attr( $id ) . '" name="alkamy_fields_json[' . esc_attr( $name ) . ']" rows="3" class="short code" style="width:100%;max-width:460px;">' . esc_textarea( $json_val ) . '</textarea>';
		} else {
			$input_type = match ( $type ) {
				'email'           => 'email',
				'url'             => 'url',
				'number', 'range' => 'number',
				'date'            => 'date',
				'time'            => 'time',
				'color'           => 'color',
				default           => 'text',
			};
			if ( in_array( $input_type, array( 'text', 'email', 'url' ), true ) ) {
				echo '<input type="' . esc_attr( $input_type ) . '" id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" value="' . esc_attr( is_scalar( $val ) ? (string) $val : '' ) . '" class="short" style="width:100%;max-width:460px;" />';
			} else {
				echo '<input type="' . esc_attr( $input_type ) . '" id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" value="' . esc_attr( is_scalar( $val ) ? (string) $val : '' ) . '" class="short" />';
			}
		}

		if ( ! empty( $field['instructions'] ) ) {
			echo '<span class="description">' . esc_html( (string) $field['instructions'] ) . '</span>';
		}
		echo '</p>';
	}

	/**
	 * Render clean classic meta box fields with nonce protection.
	 *
	 * @param \WP_Post             $post Current post.
	 * @param array<string, mixed> $box  Meta box args.
	 * @return void
	 */
	public function render_classic_meta_box( \WP_Post $post, array $box ): void {
		$group = is_array( $box['args']['group'] ?? null ) ? $box['args']['group'] : array();
		if ( empty( $group ) ) {
			return;
		}

		$fields = $this->classic_fields( (array) ( $group['fields'] ?? array() ), $post );
		if ( ! $fields ) {
			return;
		}
		wp_nonce_field( 'alkamy_types_meta_save_' . $post->ID, 'alkamy_types_meta_nonce' );

		echo '<div class="alkamy-classic-metabox" style="display:grid;gap:12px;">';
		foreach ( $fields as $field ) {
			if ( ! is_array( $field ) || ! FieldSanitizer::is_exposable( $field ) ) {
				continue;
			}
			$name  = (string) ( $field['name'] ?? '' );
			$label = (string) ( $field['label'] ?? $name );
			$type  = (string) ( $field['type'] ?? 'text' );
			if ( 'tab' === $type || 'message' === $type ) {
				echo '<h3>' . esc_html( $label ) . '</h3><p>' . esc_html( (string) ( $field['message'] ?? '' ) ) . '</p>';
				continue;
			}
			$val = get_post_meta( $post->ID, $name, true );
			if ( in_array( $type, array( 'group', 'repeater' ), true ) ) {
				$reader = new HistoricalFieldReader( null, true );
				if ( $name !== $reader->storage_key( $post->ID, $field ) ) {
					$val = $reader->post( $post->ID, $field );
				}
			}
			if ( 'date' === $type && ! empty( $field['compact_date'] ) && is_string( $val ) ) {
				$val = preg_replace( '/^([0-9]{4})([0-9]{2})([0-9]{2})$/D', '$1-$2-$3', $val );
			}
			if ( 'google_map' === $type ) {
				foreach ( array(
					'address' => __( 'Address', 'alkamy-custom-types' ),
					'lat'     => __( 'Latitude', 'alkamy-custom-types' ),
					'lng'     => __( 'Longitude', 'alkamy-custom-types' ),
				) as $part => $caption ) {
					echo '<label>' . esc_html( $label . ' — ' . $caption ) . '<input class="widefat" name="alkamy_fields[' . esc_attr( $name ) . '][' . esc_attr( $part ) . ']" value="' . esc_attr( is_array( $val ) ? (string) ( $val[ $part ] ?? '' ) : '' ) . '"></label>';
				}
				continue;
			}
			$id = 'alkamy_field_' . sanitize_html_class( $name );

			echo '<div>';
			echo '<label for="' . esc_attr( $id ) . '" style="display:block;font-weight:600;margin-bottom:4px;">' . esc_html( $label ) . '</label>';

			if ( in_array( $type, array( 'textarea', 'wysiwyg', 'code' ), true ) ) {
				echo '<textarea id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" rows="3" class="widefat">' . esc_textarea( is_scalar( $val ) ? (string) $val : '' ) . '</textarea>';
			} elseif ( 'toggle' === $type ) {
				echo '<input type="hidden" name="alkamy_fields[' . esc_attr( $name ) . ']" value="0" />';
				echo '<label><input type="checkbox" id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" value="1" ' . checked( ! empty( $val ), true, false ) . ' /> ' . esc_html__( 'Enabled', 'alkamy-custom-types' ) . '</label>';
			} elseif ( in_array( $type, array( 'select', 'radio' ), true ) && ! empty( $field['choices'] ) && is_array( $field['choices'] ) ) {
				echo '<select id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" class="widefat">';
				echo '<option value="">' . esc_html__( '— Select —', 'alkamy-custom-types' ) . '</option>';
				foreach ( $field['choices'] as $ck => $cv ) {
					echo '<option value="' . esc_attr( (string) $ck ) . '" ' . selected( (string) $val, (string) $ck, false ) . '>' . esc_html( (string) $cv ) . '</option>';
				}
				echo '</select>';
			} elseif ( 'post_object' === $type && ! empty( $field['multiple'] ) ) {
				$ids = is_array( $val ) ? $val : array();
				echo '<input type="text" id="' . esc_attr( $id ) . '" name="alkamy_post_ids[' . esc_attr( $name ) . ']" value="' . esc_attr( implode( ', ', array_map( 'absint', $ids ) ) ) . '" class="widefat" />';
				echo '<small>' . esc_html__( 'Post IDs, separated by commas.', 'alkamy-custom-types' ) . '</small>';
			} elseif ( in_array( $type, array( 'group', 'repeater', 'flexible_content', 'link', 'gallery', 'relationship', 'multi_select', 'checkbox' ), true ) ) {
				$json_val = is_string( $val ) ? $val : (string) wp_json_encode( ! empty( $val ) ? $val : array() );
				echo '<textarea id="' . esc_attr( $id ) . '" name="alkamy_fields_json[' . esc_attr( $name ) . ']" rows="3" class="widefat code">' . esc_textarea( $json_val ) . '</textarea>';
			} else {
				$input_type = match ( $type ) {
					'email'    => 'email',
					'url'      => 'url',
					'number', 'range' => 'number',
					'date'     => 'date',
					'time'     => 'time',
					'color'    => 'color',
					default    => 'text',
				};
				echo '<input type="' . esc_attr( $input_type ) . '" id="' . esc_attr( $id ) . '" name="alkamy_fields[' . esc_attr( $name ) . ']" value="' . esc_attr( is_scalar( $val ) ? (string) $val : '' ) . '" class="widefat" />';
			}

			if ( ! empty( $field['instructions'] ) ) {
				echo '<p class="description">' . esc_html( (string) $field['instructions'] ) . '</p>';
			}
			echo '</div>';
		}
		$this->render_classic_footer( false );
		echo '</div>';
	}

	/**
	 * Render the standardized quiet two-column Alkamy footer for classic metaboxes and Product data panels.
	 *
	 * @param bool $is_product_panel Whether rendering flush inside a WooCommerce Product data panel.
	 * @return void
	 */
	private function render_classic_footer( bool $is_product_panel = false ): void {
		$style = $is_product_panel
			? 'margin:12px 0 0;padding:10px 16px;border-top:1px solid #e0e0e0;background:#fcfcfc;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px;line-height:16px;color:#6e6e6e;'
			: 'margin-top:4px;padding-top:10px;border-top:1px solid #dbdbdb;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;font-size:12px;line-height:16px;color:#6e6e6e;';

		echo '<footer style="' . esc_attr( $style ) . '">';
		echo '<div style="display:flex;align-items:center;gap:8px;min-width:0;">';
		echo '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -820 6990 945" height="12" width="89" style="display:block;flex-shrink:0;opacity:0.78;" role="img" aria-label="Alkamy"><g transform="translate(-52.275 -871.25) scale(10.455)"><circle cx="14" cy="14" r="9" fill="#16161A"/><circle cx="50" cy="14" r="9" fill="#16161A"/><circle cx="86" cy="14" r="9" fill="#16161A"/><circle cx="14" cy="50" r="9" fill="#16161A"/><circle cx="50" cy="50" r="12.5" fill="#9A6F1E"/><circle cx="86" cy="50" r="9" fill="#16161A"/><circle cx="14" cy="86" r="9" fill="#16161A"/><circle cx="50" cy="86" r="9" fill="#16161A"/><circle cx="86" cy="86" r="9" fill="#16161A"/></g><g transform="translate(1603.1 0)"><path transform="scale(1 -1)" d="M13.9998 0 284.8001 697H363.8007L634.4009 0H523.4L325.2004 549.3987L125.8007 0ZM174.0005 154.7994 205.4008 246.0002H443.2L476.6002 154.7994Z" fill="#16161A"/><path transform="translate(949 0) scale(1 -1)" d="M74.9998 0V697H176.8006V91.2007H483.6003V0Z" fill="#16161A"/><path transform="translate(1747 0) scale(1 -1)" d="M155.4005 217.9998V347.2008L488.7996 697H625.4008ZM74.9998 0V697H176.8006V0ZM507.7997 0 276.2001 366.9995 352.4007 437.6001 627.4008 0Z" fill="#16161A"/><path transform="translate(2691 0) scale(1 -1)" d="M13.9998 0 284.8001 697H363.8007L634.4009 0H523.4L325.2004 549.3987L125.8007 0ZM174.0005 154.7994 205.4008 246.0002H443.2L476.6002 154.7994Z" fill="#16161A"/><path transform="translate(3640 0) scale(1 -1)" d="M74.9998 0V697H224.801L432.0002 161.0009H413.6001L620.7994 697H769.8006V0H667.9998V578.599L676.5999 577.199L472.4006 59.8H373.1998L168.2005 577.199L176.8006 578.599V0Z" fill="#16161A"/><path transform="translate(4785 0) scale(1 -1)" d="M254.9998 0V270.2001L9.1998 697H125.2008L302.8002 371.8009L484.5997 697H600.2006L356.8007 270.2001V0Z" fill="#16161A"/></g></svg>';
		echo '<span aria-hidden="true" style="width:1px;height:11px;background:#dbdbdb;flex-shrink:0;"></span>';
		echo '<span style="color:#6e6e6e;">' . esc_html__( 'Custom Types', 'alkamy-custom-types' ) . '</span>';
		echo '</div>';
		echo '<div style="display:inline-flex;align-items:center;justify-content:flex-end;gap:6px;margin-left:auto;white-space:nowrap;">';
		echo '<a href="' . esc_url( 'https://github.com/danielk-am/alkamy-custom-types#readme' ) . '" target="_blank" rel="noopener noreferrer" style="color:#6e6e6e;text-decoration:none;">' . esc_html__( 'Help', 'alkamy-custom-types' ) . '</a>';
		echo '<span aria-hidden="true" style="color:#a1a1aa;">&middot;</span>';
		echo '<a href="' . esc_url( 'https://github.com/danielk-am/alkamy-custom-types/releases' ) . '" target="_blank" rel="noopener noreferrer" style="color:#6e6e6e;text-decoration:none;">' . esc_html__( 'Changelog', 'alkamy-custom-types' ) . '</a>';
		echo '<span aria-hidden="true" style="color:#a1a1aa;">&middot;</span>';
		echo '<span style="font-variant-numeric:tabular-nums;">v' . esc_html( ALKAMY_CUSTOM_TYPES_VERSION ) . '</span>';
		echo '</div>';
		echo '</footer>';
	}

	/**
	 * Persist classic meta box fields securely on save_post.
	 *
	 * @param int      $post_id Post ID.
	 * @param \WP_Post $post    Post object.
	 * @return void
	 */
	public function save_classic_meta_box( int $post_id, \WP_Post $post ): void {
		if ( defined( 'DOING_AUTOSAVE' ) && DOING_AUTOSAVE ) {
			return;
		}
		if ( ! isset( $_POST['alkamy_types_meta_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['alkamy_types_meta_nonce'] ) ), 'alkamy_types_meta_save_' . $post_id ) ) {
			return;
		}
		if ( ! current_user_can( 'edit_post', $post_id ) ) {
			return;
		}

		$fields = $this->classic_fields( $this->get_fields_for_target( 'post_type', $post->post_type ), $post );
		if ( empty( $fields ) ) {
			return;
		}

		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
		$raw_scalar = isset( $_POST['alkamy_fields'] ) && is_array( $_POST['alkamy_fields'] ) ? wp_unslash( $_POST['alkamy_fields'] ) : array();
		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized
		$raw_json = isset( $_POST['alkamy_fields_json'] ) && is_array( $_POST['alkamy_fields_json'] ) ? wp_unslash( $_POST['alkamy_fields_json'] ) : array();

		foreach ( $fields as $field ) {
			$name = (string) $field['name'];
			if ( in_array( $field['type'], array( 'message', 'tab' ), true ) || ! $this->sanitizer->evaluate_conditional_logic( $field, $raw_scalar ) ) {
				continue;
			}
			$nested = in_array( $field['type'], array( 'group', 'repeater' ), true );
			if ( $nested && ! is_string( $raw_json[ $name ] ?? null ) ) {
				continue;
			}
			if ( 'post_object' === $field['type'] && ! empty( $field['multiple'] ) && isset( $_POST['alkamy_post_ids'][ $name ] ) && is_string( $_POST['alkamy_post_ids'][ $name ] ) ) {
				$csv = sanitize_text_field( wp_unslash( $_POST['alkamy_post_ids'][ $name ] ) );
				$val = '' === $csv ? array() : array_map( 'trim', explode( ',', $csv ) );
			} elseif ( array_key_exists( $name, $raw_json ) ) {
				$decoded = json_decode( (string) $raw_json[ $name ], true );
				if ( ! is_array( $decoded ) ) {
					continue;
				}
				if ( 'repeater' === $field['type'] && ( ! array_is_list( $decoded ) || count( $decoded ) > 10000 || count( array_filter( $decoded, 'is_array' ) ) !== count( $decoded ) || ! str_starts_with( ltrim( $raw_json[ $name ] ), '[' ) ) ) {
					continue;
				}
				if ( 'group' === $field['type'] && ! empty( $decoded ) && array_is_list( $decoded ) ) {
					continue;
				}
				$val = $decoded;
			} elseif ( array_key_exists( $name, $raw_scalar ) ) {
				$val = $raw_scalar[ $name ];
			} else {
				continue;
			}

			$clean = $this->sanitizer->sanitize_value( $field, $val );
			if ( is_wp_error( $clean ) ) {
				continue;
			}

			if ( 'google_map' === $field['type'] && is_array( $clean ) ) {
				$existing = get_post_meta( $post_id, $name, true );
				if ( is_array( $existing ) ) {
					$clean += $existing;
				}
			}
			if ( $nested ) {
				$reader  = new HistoricalFieldReader( null, true );
				$storage = $reader->storage_key( $post_id, $field );
				if ( $name !== $storage ) {
					$current = $reader->post( $post_id, $field );
					if ( $val === $current || ( false === $current && array() === $val ) ) {
						continue;
					}
				}
				update_post_meta( $post_id, $storage, wp_slash( $clean ) );
			} else {
				update_post_meta( $post_id, $name, $clean );
			}

			if ( 'relationship' === $field['type'] && is_array( $clean ) ) {
				$this->relations->sync(
					(string) $field['key'],
					'post',
					$post_id,
					'post',
					array_map( 'intval', $clean ),
					! empty( $field['bidirectional'] )
				);
			}
		}
	}

	/**
	 * Locate a bindable field definition by name.
	 *
	 * @param array<int, array<string, mixed>> $fields     Allowed fields.
	 * @param string                           $field_name Field name.
	 * @return array<string, mixed>|null
	 */
	private function find_bindable_field( array $fields, string $field_name ): ?array {
		foreach ( $fields as $field ) {
			if ( ( $field['name'] ?? '' ) === $field_name && ! empty( $field['allow_in_bindings'] ) && FieldSanitizer::is_exposable( $field ) ) {
				return $field;
			}
		}
		return null;
	}

	/**
	 * Format a field value for the requested Block Binding attribute.
	 *
	 * @param array<string, mixed> $field          Field schema.
	 * @param mixed                $raw            Stored value.
	 * @param string               $attribute_name Block attribute name (url, alt, content, text).
	 * @return mixed
	 */
	private function format_bound_value( array $field, $raw, string $attribute_name ) {
		if ( null === $raw || '' === $raw ) {
			return null;
		}
		if ( 'image' === $field['type'] ) {
			$attachment_id = absint( $raw );
			if ( $attachment_id <= 0 ) {
				return null;
			}
			if ( 'alt' === $attribute_name ) {
				return (string) get_post_meta( $attachment_id, '_wp_attachment_image_alt', true );
			}
			$img_url = wp_get_attachment_image_url( $attachment_id, 'full' );
			return is_string( $img_url ) && '' !== $img_url ? $img_url : null;
		}
		if ( 'link' === $field['type'] && is_array( $raw ) ) {
			if ( 'url' === $attribute_name ) {
				return (string) ( $raw['url'] ?? '' );
			}
			return (string) ( $raw['title'] ?? $raw['url'] ?? '' );
		}
		if ( 'toggle' === $field['type'] ) {
			return ! empty( $raw ) ? __( 'Yes', 'alkamy-custom-types' ) : __( 'No', 'alkamy-custom-types' );
		}
		return is_scalar( $raw ) ? (string) $raw : null;
	}

	/**
	 * Map Alkamy field type to WordPress register_post_meta schema type.
	 *
	 * @param string $type Field type.
	 * @return string
	 */
	private function meta_schema_type( string $type ): string {
		return match ( $type ) {
			'number', 'range' => 'number',
			'toggle'          => 'boolean',
			'image', 'file', 'post_object', 'taxonomy_term', 'user' => 'integer',
			'multi_select', 'checkbox', 'gallery', 'relationship', 'repeater', 'flexible_content' => 'array',
			'link', 'group'   => 'object',
			default           => 'string',
		};
	}
}
