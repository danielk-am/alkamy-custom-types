<?php
/**
 * Read-only Classic Column Bridge: discovers and safely captures third-party WP_List_Table
 * custom columns (e.g. SEO scores, badges) so they carry over into WPDS Admin Views.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Integration;

use Alkamy\CustomTypes\Security\Capabilities;

/**
 * Bridges third-party manage_{post_type}_posts_columns into WPDS Admin Views.
 */
final class ClassicColumnsBridge {
	/**
	 * Core WordPress columns handled natively by WPDS Admin Views.
	 *
	 * @var array<int, string>
	 */
	private const CORE_EXCLUDED = array(
		'cb',
		'title',
		'author',
		'date',
		'comments',
		'categories',
		'tags',
	);

	/**
	 * Register admin-ajax endpoint running inside real wp-admin (`is_admin() === true`)
	 * so plugins that only hook columns inside `is_admin()` (e.g. SEO/Woo plugins) are bridged cleanly.
	 *
	 * @return void
	 */
	public function register_hooks(): void {
		add_action( 'wp_ajax_alkamy_ct_classic_columns', array( $this, 'handle_ajax' ) );
	}

	/**
	 * Discover non-core, non-taxonomy columns registered by other plugins for a post type.
	 * Caches results in a short transient when called from `is_admin()` so REST requests see them too.
	 *
	 * @param string $post_type Post type slug.
	 * @return array<int, array{key: string, label: string}>
	 */
	public function discover_columns( string $post_type ): array {
		$post_type = sanitize_key( $post_type );
		if ( '' === $post_type || ! function_exists( 'apply_filters' ) ) {
			return array();
		}

		$base = array(
			'cb'    => '',
			'title' => 'Title',
			'date'  => 'Date',
		);

		$columns = $base;
		if ( 'page' === $post_type ) {
			// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoking core list-table column filter.
			$columns = apply_filters( 'manage_pages_columns', $columns );
		} else {
			// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoking core list-table column filter.
			$columns = apply_filters( 'manage_posts_columns', $columns, $post_type );
		}

		// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoking core list-table column filter.
		$columns = apply_filters( "manage_{$post_type}_posts_columns", is_array( $columns ) ? $columns : $base );

		// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound, WordPress.NamingConventions.ValidHookName.UseUnderscores -- Invoking core screen column filter.
		$columns = apply_filters( "manage_edit-{$post_type}_columns", is_array( $columns ) ? $columns : $base );

		$discovered = array();
		if ( is_array( $columns ) ) {
			foreach ( $columns as $key => $raw_label ) {
				$col_key = sanitize_key( (string) $key );
				if ( '' === $col_key || in_array( $col_key, self::CORE_EXCLUDED, true ) ) {
					continue;
				}
				if ( 0 === strpos( $col_key, 'taxonomy-' ) ) {
					continue;
				}
				$label        = trim( wp_strip_all_tags( (string) $raw_label ) );
				$discovered[] = array(
					'key'   => $col_key,
					'label' => '' !== $label ? $label : ucwords( str_replace( array( '_', '-' ), ' ', $col_key ) ),
				);
			}
		}

		$cache_key = 'alkamy_ct_classic_cols_' . $post_type;
		if ( function_exists( 'is_admin' ) && is_admin() ) {
			if ( function_exists( 'set_transient' ) ) {
				set_transient( $cache_key, $discovered, 600 );
			}
			return $discovered;
		}

		if ( empty( $discovered ) && function_exists( 'get_transient' ) ) {
			$cached = get_transient( $cache_key );
			if ( is_array( $cached ) ) {
				return $cached;
			}
		}

		return $discovered;
	}

	/**
	 * Safely capture third-party custom column output for one post.
	 *
	 * @param string             $post_type   Post type slug.
	 * @param int                $post_id     Post ID.
	 * @param array<int, string> $column_keys Discovered column keys to capture.
	 * @return array<string, array{text: string, html: string}>
	 */
	public function render_columns_for_post( string $post_type, int $post_id, array $column_keys ): array {
		$post_type = sanitize_key( $post_type );
		if ( '' === $post_type || $post_id <= 0 || empty( $column_keys ) || ! function_exists( 'do_action' ) ) {
			return array();
		}

		$allowed_html = array(
			'span'   => array( 'class' => true ),
			'strong' => array(),
			'em'     => array(),
			'small'  => array(),
			'code'   => array(),
			'br'     => array(),
			'a'      => array(
				'href'   => true,
				'target' => true,
				'rel'    => true,
			),
		);

		$rendered = array();
		foreach ( $column_keys as $raw_key ) {
			$col_key = sanitize_key( (string) $raw_key );
			if ( '' === $col_key ) {
				continue;
			}
			$raw = '';
			ob_start();
			try {
				if ( 'page' === $post_type ) {
					// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoking core list-table custom column action.
					do_action( 'manage_pages_custom_column', $col_key, $post_id );
				} else {
					// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoking core list-table custom column action.
					do_action( 'manage_posts_custom_column', $col_key, $post_id );
				}
				// phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedHooknameFound -- Invoking core list-table custom column action.
				do_action( "manage_{$post_type}_posts_custom_column", $col_key, $post_id );
				$raw = (string) ob_get_clean();
			} catch ( \Throwable $e ) {
				if ( ob_get_level() > 0 ) {
					ob_end_clean();
				}
				$raw = '';
			}

			$clean_html = trim( wp_kses( $raw, $allowed_html ) );
			$clean_text = trim( (string) preg_replace( '/\s+/', ' ', wp_strip_all_tags( $clean_html ) ) );

			$rendered[ $col_key ] = array(
				'text' => $clean_text,
				'html' => $clean_html,
			);
		}

		return $rendered;
	}

	/**
	 * Handle nonce-protected wp-admin AJAX requests for discovering or batch-rendering
	 * third-party plugin columns under a genuine `is_admin()` WordPress request.
	 *
	 * @return void
	 */
	public function handle_ajax(): void {
		check_ajax_referer( 'alkamy_ct_classic_cols', 'nonce' );

		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified via check_ajax_referer above.
		$post_type = isset( $_POST['post_type'] ) ? sanitize_key( wp_unslash( $_POST['post_type'] ) ) : '';
		if ( '' === $post_type || ! post_type_exists( $post_type ) ) {
			wp_send_json_error( array( 'message' => __( 'Post type not found.', 'alkamy-custom-types' ) ), 404 );
		}

		$pt_obj = get_post_type_object( $post_type );
		$cap    = ( $pt_obj && isset( $pt_obj->cap->edit_posts ) ) ? (string) $pt_obj->cap->edit_posts : Capabilities::READ;
		if ( ! current_user_can( $cap ) && ! current_user_can( Capabilities::READ ) ) {
			wp_send_json_error( array( 'message' => __( 'Permission denied.', 'alkamy-custom-types' ) ), 403 );
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified above.
		$mode = isset( $_POST['mode'] ) ? sanitize_key( wp_unslash( $_POST['mode'] ) ) : 'discover';
		$cfg  = ( new \Alkamy\CustomTypes\Service\SettingsService() )->get();
		if ( empty( $cfg['enable_classic_column_bridge'] ) ) {
			wp_send_json_success(
				array(
					'columns' => array(),
					'rows'    => array(),
				)
			);
		}
		$discovered = $this->discover_columns( $post_type );

		if ( 'render' !== $mode ) {
			wp_send_json_success( array( 'columns' => $discovered ) );
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified above.
		$raw_ids  = isset( $_POST['post_ids'] ) ? sanitize_text_field( wp_unslash( $_POST['post_ids'] ) ) : '';
		$post_ids = array_slice(
			array_values( array_unique( array_filter( array_map( 'absint', explode( ',', $raw_ids ) ) ) ) ),
			0,
			100
		);

		$allowed_keys = array_map( static fn( array $c ): string => (string) $c['key'], $discovered );
		// phpcs:ignore WordPress.Security.NonceVerification.Missing -- Verified above.
		$raw_cols = isset( $_POST['columns'] ) ? sanitize_text_field( wp_unslash( $_POST['columns'] ) ) : '';
		$req_keys = '' !== $raw_cols
			? array_values( array_intersect( array_map( 'sanitize_key', explode( ',', $raw_cols ) ), $allowed_keys ) )
			: $allowed_keys;

		$rows = array();
		foreach ( $post_ids as $pid ) {
			$post = get_post( $pid );
			if ( ! $post instanceof \WP_Post || $post->post_type !== $post_type ) {
				continue;
			}
			$rows[ (string) $pid ] = $this->render_columns_for_post( $post_type, $pid, $req_keys );
		}

		wp_send_json_success(
			array(
				'columns' => $discovered,
				'rows'    => $rows,
			)
		);
	}
}
