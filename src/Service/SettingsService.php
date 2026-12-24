<?php
/**
 * Plugin settings repository (autoload = false) with safe-by-default MCP opt-in.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

/**
 * Manages global Alkamy Custom Types settings.
 */
final class SettingsService {
	/**
	 * Option name.
	 */
	public const OPTION_NAME = 'alkamy_custom_types_settings';

	/**
	 * Return default plugin settings.
	 *
	 * @return array<string, mixed>
	 */
	public static function defaults(): array {
		return array(
			'enable_block_bindings'        => true,
			'enable_editor_sidebar'        => true,
			'enable_local_json_sync'       => false,
			'local_json_path'              => 'alkamy-types-json',
			'default_per_page'             => 20,
			'replace_classic_lists'        => array(),
			'enable_classic_column_bridge' => true,
			'mcp_public_schema'            => false,
			'mcp_public_post_types'        => array(),
			'mcp_public_tables'            => array(),
			'mcp_public_forms'             => array(),
			'delete_data_on_uninstall'     => false,
		);
	}

	/**
	 * Read merged settings.
	 *
	 * @return array<string, mixed>
	 */
	public function get(): array {
		$stored = get_option( self::OPTION_NAME, array() );
		if ( ! is_array( $stored ) ) {
			$stored = array();
		}
		return array_merge( self::defaults(), $stored );
	}

	/**
	 * Validate and persist settings update.
	 *
	 * @param array<string, mixed> $input Raw settings input.
	 * @return array<string, mixed>
	 */
	public function update( array $input ): array {
		$current = $this->get();
		$next    = array(
			'enable_block_bindings'        => array_key_exists( 'enable_block_bindings', $input ) ? (bool) $input['enable_block_bindings'] : (bool) $current['enable_block_bindings'],
			'enable_editor_sidebar'        => array_key_exists( 'enable_editor_sidebar', $input ) ? (bool) $input['enable_editor_sidebar'] : (bool) $current['enable_editor_sidebar'],
			'enable_local_json_sync'       => array_key_exists( 'enable_local_json_sync', $input ) ? (bool) $input['enable_local_json_sync'] : (bool) $current['enable_local_json_sync'],
			'local_json_path'              => array_key_exists( 'local_json_path', $input ) ? trim( sanitize_text_field( (string) $input['local_json_path'] ), '/\\' ) : (string) $current['local_json_path'],
			'default_per_page'             => array_key_exists( 'default_per_page', $input ) ? min( 100, max( 5, (int) $input['default_per_page'] ) ) : (int) $current['default_per_page'],
			'replace_classic_lists'        => array_key_exists( 'replace_classic_lists', $input ) ? $this->sanitize_slug_list( $input['replace_classic_lists'] ) : (array) $current['replace_classic_lists'],
			'enable_classic_column_bridge' => array_key_exists( 'enable_classic_column_bridge', $input ) ? (bool) $input['enable_classic_column_bridge'] : (bool) $current['enable_classic_column_bridge'],
			'mcp_public_schema'            => array_key_exists( 'mcp_public_schema', $input ) ? (bool) $input['mcp_public_schema'] : (bool) $current['mcp_public_schema'],
			'mcp_public_post_types'        => array_key_exists( 'mcp_public_post_types', $input ) ? $this->sanitize_slug_list( $input['mcp_public_post_types'] ) : (array) $current['mcp_public_post_types'],
			'mcp_public_tables'            => array_key_exists( 'mcp_public_tables', $input ) ? $this->sanitize_slug_list( $input['mcp_public_tables'] ) : (array) $current['mcp_public_tables'],
			'mcp_public_forms'             => array_key_exists( 'mcp_public_forms', $input ) ? $this->sanitize_slug_list( $input['mcp_public_forms'] ) : (array) $current['mcp_public_forms'],
			'delete_data_on_uninstall'     => array_key_exists( 'delete_data_on_uninstall', $input ) ? (bool) $input['delete_data_on_uninstall'] : (bool) $current['delete_data_on_uninstall'],
		);

		update_option( self::OPTION_NAME, $next, false );
		return $next;
	}

	/**
	 * Check whether a target is explicitly opted in for public MCP tool exposure.
	 *
	 * @param string $kind Target kind: schema | post_type | table | form.
	 * @param string $slug Target slug (empty for schema).
	 * @return bool
	 */
	public function is_mcp_public( string $kind, string $slug = '' ): bool {
		$settings = $this->get();
		if ( 'schema' === $kind ) {
			return (bool) apply_filters( 'alkamy_custom_types_mcp_public_schema', ! empty( $settings['mcp_public_schema'] ) );
		}

		$key = match ( $kind ) {
			'post_type' => 'mcp_public_post_types',
			'table'     => 'mcp_public_tables',
			'form'      => 'mcp_public_forms',
			default     => '',
		};
		if ( '' === $key ) {
			return false;
		}

		$allowed = (array) apply_filters( 'alkamy_custom_types_mcp_public_targets', (array) $settings[ $key ], $kind );
		return in_array( sanitize_key( $slug ), $allowed, true );
	}

	/**
	 * Sanitize an array of slugs.
	 *
	 * @param mixed $items Raw input.
	 * @return array<int, string>
	 */
	private function sanitize_slug_list( $items ): array {
		if ( ! is_array( $items ) ) {
			return array();
		}
		return array_values( array_unique( array_filter( array_map( static fn( $v ): string => sanitize_key( (string) $v ), $items ) ) ) );
	}
}
