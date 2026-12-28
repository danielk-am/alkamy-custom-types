<?php
/**
 * Read legacy field values from trusted, server-side definitions.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

use Alkamy\CustomTypes\DataStore\SchemaRepository;

/**
 * Does not register field providers or modify source data.
 * Callers must authorise access to the object and select a trusted field.
 */
final class HistoricalFieldReader {
	/**
	 * Optional presentation callback. Raw reads must never execute embedded content.
	 *
	 * @param (\Closure(string):string)|null $rich_text Trusted renderer for front-end output.
	 * @param bool                           $raw_values Keep scalar editor values unformatted.
	 */
	public function __construct( private readonly ?\Closure $rich_text = null, private readonly bool $raw_values = false ) {}

	/**
	 * Read existing post metadata, including flattened repeater keys.
	 *
	 * @param int                 $post_id Source post.
	 * @param array<string,mixed> $field Field definition.
	 * @return mixed
	 */
	public function post( int $post_id, array $field ) {
		if ( $post_id <= 0 ) {
			return null;
		}
		$name    = (string) ( $field['name'] ?? '' );
		$storage = $this->storage_key( $post_id, $field );
		return $this->read(
			$field,
			static function ( string $key ) use ( $post_id, $name, $storage ) {
				if ( $name === $key && $storage !== $name && metadata_exists( 'post', $post_id, $storage ) ) {
					return get_post_meta( $post_id, $storage, true );
				}
				return metadata_exists( 'post', $post_id, $key ) ? get_post_meta( $post_id, $key, true ) : null;
			}
		);
	}

	/**
	 * Keep native edits separate from legacy counts, references and indexed children.
	 *
	 * @param int                 $post_id Target post.
	 * @param array<string,mixed> $field Trusted definition.
	 */
	public function storage_key( int $post_id, array $field ): string {
		$name = (string) ( $field['name'] ?? '' );
		if ( ! in_array( $field['type'] ?? '', array( 'group', 'repeater' ), true ) ) {
			return $name;
		}
		$key = '_alkamy_types_nested_' . $name;
		if ( metadata_exists( 'post', $post_id, $key ) ) {
			return $key;
		}
		$raw = get_post_meta( $post_id, $name, true );
		if ( is_array( $raw ) ) {
			return $name;
		}
		if ( metadata_exists( 'post', $post_id, $name ) || metadata_exists( 'post', $post_id, '_' . $name ) ) {
			return $key;
		}
		foreach ( (array) ( $field['sub_fields'] ?? array() ) as $child ) {
			if ( isset( $child['name'] ) && metadata_exists( 'post', $post_id, $name . '_' . $child['name'] ) ) {
				return $key;
			}
		}
		return $name;
	}

	/**
	 * Read a known settings storage prefix. Never pass request data as a prefix or definition.
	 *
	 * @param string              $prefix Storage namespace without trailing underscore.
	 * @param array<string,mixed> $field Field definition.
	 * @return mixed
	 */
	public function option( string $prefix, array $field ) {
		if ( '' === $prefix || sanitize_key( $prefix ) !== $prefix ) {
			return null;
		}
		$name   = (string) ( $field['name'] ?? '' );
		$routes = apply_filters( 'alkamy_types_legacy_settings_routes', array() );
		foreach ( $routes as $slug => $route ) {
			if ( $prefix !== $route['prefix'] || ! in_array( $name, $route['fields'], true ) ) {
				continue;
			}
			$page = ( new SchemaRepository() )->find_by_slug( 'options_pages', $slug );
			if ( 'active' === ( $page['status'] ?? '' ) && array_key_exists( $name, $page['values'] ?? array() ) ) {
				return $this->read( $field, static fn( string $key ) => $name === $key ? $page['values'][ $name ] : null );
			}
		}
		return $this->read( $field, static fn( string $key ) => get_option( $prefix . '_' . $key, null ) );
	}

	/**
	 * Reassemble flattened records using field names, never field labels.
	 *
	 * @param array<string,mixed>    $field Original export or imported definition.
	 * @param callable(string):mixed $fetch Authorised raw value reader.
	 * @param string                 $path Parent storage path.
	 * @throws \LengthException When the stored row count exceeds the migration limit.
	 * @return mixed
	 */
	public function read( array $field, callable $fetch, string $path = '' ) {
		$name = (string) ( $field['name'] ?? '' );
		$type = (string) ( $field['type'] ?? '' );
		if ( ! preg_match( '/^[a-zA-Z0-9_-]+$/D', $name ) || in_array( $type, array( 'tab', 'message', 'password' ), true ) ) {
			return null;
		}
		$key = $path . $name;
		$raw = $fetch( $key );
		if ( 'group' === $type || 'repeater' === $type ) {
			if ( is_array( $raw ) ) {
				if ( 'repeater' === $type && ( ! array_is_list( $raw ) || count( $raw ) > 10000 ) ) {
					return false;
				}
				$items  = 'group' === $type ? array( $raw ) : $raw;
				$result = array();
				foreach ( $items as $item ) {
					if ( ! is_array( $item ) ) {
						return false;
					}
					$row = array();
					foreach ( (array) ( $field['sub_fields'] ?? array() ) as $child ) {
						if ( is_array( $child ) && ! empty( $child['name'] ) && ! in_array( $child['type'] ?? '', array( 'tab', 'message', 'password' ), true ) ) {
							$row[ $child['name'] ] = $this->read( $child, static fn( string $key ) => $item[ $key ] ?? null );
						}
					}
					$result[] = $row;
				}
				return 'group' === $type ? $result[0] : ( $result ? $result : false );
			}
			if ( 'repeater' === $type && ( ! is_numeric( $raw ) || (int) $raw < 1 ) ) {
				return false;
			}
			$count = 'group' === $type ? 1 : (int) $raw;
			if ( $count > 10000 ) {
				throw new \LengthException( esc_html__( 'Review the stored repeater row count before migration.', 'alkamy-custom-types' ) );
			}
			$rows = array();
			for ( $i = 0; $i < $count; ++$i ) {
				$prefix = $key . '_' . ( 'group' === $type ? '' : $i . '_' );
				$row    = array();
				foreach ( (array) ( $field['sub_fields'] ?? array() ) as $child ) {
					if ( ! is_array( $child ) || empty( $child['name'] ) || in_array( $child['type'] ?? '', array( 'tab', 'message', 'password' ), true ) ) {
						continue;
					}
					$row[ $child['name'] ] = $this->read( $child, $fetch, $prefix );
				}
				$rows[] = $row;
			}
			return 'group' === $type ? $rows[0] : $rows;
		}
		if ( $this->raw_values ) {
			return $raw;
		}
		$format = (string) ( $field['return_format'] ?? '' );
		if ( in_array( $type, array( 'true_false', 'toggle' ), true ) ) {
			return (bool) $raw;
		}
		if ( null === $raw && in_array( $type, array( 'select', 'multi_select' ), true ) ) {
			return false;
		}
		if ( 'wysiwyg' === $type && null !== $this->rich_text && is_string( $raw ) && '' !== $raw ) {
			return ( $this->rich_text )( $raw );
		}
		if ( null === $raw || '' === $raw || false === $raw ) {
			return $raw;
		}
		if ( in_array( $type, array( 'date_picker', 'date', 'date_time_picker', 'datetime' ), true ) && '' !== $format ) {
			$pattern = in_array( $type, array( 'date_picker', 'date' ), true ) ? 'Ymd' : 'Y-m-d H:i:s';
			$date    = \DateTimeImmutable::createFromFormat( '!' . $pattern, (string) $raw );
			return $date && $date->format( $pattern ) === (string) $raw ? $date->format( $format ) : $raw;
		}
		if ( in_array( $type, array( 'select', 'multi_select', 'radio', 'checkbox' ), true ) && in_array( $format, array( 'label', 'array' ), true ) ) {
			$resolve = static function ( $value ) use ( $field, $format ) {
				$label = $field['choices'][ $value ] ?? $value;
				return 'label' === $format ? $label : array(
					'value' => $value,
					'label' => $label,
				);
			};
			return is_array( $raw ) ? array_map( $resolve, $raw ) : $resolve( $raw );
		}
		if ( in_array( $type, array( 'taxonomy', 'taxonomy_term', 'post_object', 'relationship', 'image', 'gallery', 'file' ), true ) ) {
			$resolve = static function ( $value ) use ( $type, $format ) {
				$id = (int) $value;
				if ( $id <= 0 ) {
					return false;
				}
				if ( 'object' === $format ) {
					return in_array( $type, array( 'taxonomy', 'taxonomy_term' ), true ) ? get_term( $id ) : get_post( $id );
				}
				if ( 'url' === $format ) {
					return wp_get_attachment_url( $id );
				}
				if ( 'array' === $format ) {
					$media = wp_prepare_attachment_for_js( $id );
					return $media ? array( 'ID' => $id ) + $media : false;
				}
				return $id;
			};
			return is_array( $raw ) ? array_map( $resolve, $raw ) : $resolve( $raw );
		}
		return $raw;
	}
}
