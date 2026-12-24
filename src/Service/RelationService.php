<?php
/**
 * Indexed bidirectional relationship manager backed by alkamy_types_relations.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

use Alkamy\CustomTypes\Cache\CacheManager;
use Alkamy\CustomTypes\Database\SchemaManager;

/**
 * Syncs and queries indexed relationships without slow serialized meta LIKE queries.
 */
final class RelationService {
	/**
	 * Replace all outgoing relations for a source object and optionally sync inverse edges.
	 *
	 * @param string          $field_key     Immutable field key.
	 * @param string          $source_type   Source type (post, term, user, entity:<slug>).
	 * @param int             $source_id     Source object ID.
	 * @param string          $target_type   Target type.
	 * @param array<int, int> $target_ids    Ordered target object IDs.
	 * @param bool            $bidirectional Whether to maintain symmetric inverse rows.
	 * @return void
	 */
	public function sync(
		string $field_key,
		string $source_type,
		int $source_id,
		string $target_type,
		array $target_ids,
		bool $bidirectional = false
	): void {
		global $wpdb;
		$table       = SchemaManager::table_name( 'relations' );
		$clean_ids   = array_values( array_unique( array_filter( array_map( 'absint', $target_ids ) ) ) );
		$field_key   = sanitize_key( $field_key );
		$source_type = sanitize_key( $source_type );
		$target_type = sanitize_key( $target_type );

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$wpdb->delete(
			$table,
			array(
				'field_key'   => $field_key,
				'source_type' => $source_type,
				'source_id'   => $source_id,
			),
			array( '%s', '%s', '%d' )
		);

		$now = gmdate( 'Y-m-d H:i:s' );
		foreach ( $clean_ids as $order => $target_id ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
			$wpdb->insert(
				$table,
				array(
					'field_key'   => $field_key,
					'source_type' => $source_type,
					'source_id'   => $source_id,
					'target_type' => $target_type,
					'target_id'   => $target_id,
					'sort_order'  => $order,
					'created_gmt' => $now,
				),
				array( '%s', '%s', '%d', '%s', '%d', '%d', '%s' )
			);

			if ( $bidirectional && $target_id !== $source_id ) {
				// Ensure inverse edge exists without duplicating.
				// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
				$exists = (int) $wpdb->get_var(
					$wpdb->prepare(
						// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
						"SELECT COUNT(*) FROM {$table} WHERE field_key = %s AND source_type = %s AND source_id = %d AND target_type = %s AND target_id = %d",
						$field_key,
						$target_type,
						$target_id,
						$source_type,
						$source_id
					)
				);
				if ( 0 === $exists ) {
					// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery
					$wpdb->insert(
						$table,
						array(
							'field_key'   => $field_key,
							'source_type' => $target_type,
							'source_id'   => $target_id,
							'target_type' => $source_type,
							'target_id'   => $source_id,
							'sort_order'  => 0,
							'created_gmt' => $now,
						),
						array( '%s', '%s', '%d', '%s', '%d', '%d', '%s' )
					);
				}
			}
		}

		CacheManager::invalidate( 'relations' );
	}

	/**
	 * Fetch ordered related target IDs for a source object.
	 *
	 * @param string $field_key   Field key.
	 * @param string $source_type Source type.
	 * @param int    $source_id   Source object ID.
	 * @return array<int, int>
	 */
	public function get_related_ids( string $field_key, string $source_type, int $source_id ): array {
		$cache_key = "{$field_key}:{$source_type}:{$source_id}";
		$cached    = CacheManager::get( $cache_key, 'relations' );
		if ( is_array( $cached ) ) {
			return $cached;
		}

		global $wpdb;
		$table = SchemaManager::table_name( 'relations' );
		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
				"SELECT target_id FROM {$table} WHERE field_key = %s AND source_type = %s AND source_id = %d ORDER BY sort_order ASC, id ASC",
				sanitize_key( $field_key ),
				sanitize_key( $source_type ),
				$source_id
			)
		);

		$result = array_map( 'intval', is_array( $ids ) ? $ids : array() );
		CacheManager::set( $cache_key, $result, 'relations' );
		return $result;
	}
}
