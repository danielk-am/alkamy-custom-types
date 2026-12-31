<?php
/**
 * Field type catalog, validator, sanitizer, and conditional logic evaluator.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

/**
 * Validates and sanitizes values for all 24+ Alkamy Custom Types field types.
 */
final class FieldSanitizer {
	/**
	 * Field types that are permanently blocked from REST, Block Bindings, and MCP exposure.
	 *
	 * @var array<int, string>
	 */
	public const BLOCKED_TYPES = array( 'password' );

	/**
	 * Scalar field types eligible for native WordPress Block Bindings.
	 *
	 * @var array<int, string>
	 */
	public const BINDABLE_TYPES = array(
		'text',
		'textarea',
		'email',
		'url',
		'number',
		'range',
		'color',
		'date',
		'datetime',
		'time',
		'toggle',
		'select',
		'radio',
		'image',
		'link',
	);

	/**
	 * Full supported field type catalog grouped by category.
	 *
	 * @return array<int, array{type: string, label: string, category: string, bindable: bool}>
	 */
	public static function field_types(): array {
		return array(
			array(
				'type'     => 'text',
				'label'    => 'Text',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'textarea',
				'label'    => 'Textarea',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'email',
				'label'    => 'Email',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'url',
				'label'    => 'URL',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'number',
				'label'    => 'Number',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'range',
				'label'    => 'Range',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'color',
				'label'    => 'Color Picker',
				'category' => 'Basic',
				'bindable' => true,
			),
			array(
				'type'     => 'code',
				'label'    => 'Code / JSON',
				'category' => 'Basic',
				'bindable' => false,
			),
			array(
				'type'     => 'toggle',
				'label'    => 'Toggle (True/False)',
				'category' => 'Choice',
				'bindable' => true,
			),
			array(
				'type'     => 'select',
				'label'    => 'Select',
				'category' => 'Choice',
				'bindable' => true,
			),
			array(
				'type'     => 'multi_select',
				'label'    => 'Multi-Select',
				'category' => 'Choice',
				'bindable' => false,
			),
			array(
				'type'     => 'radio',
				'label'    => 'Radio',
				'category' => 'Choice',
				'bindable' => true,
			),
			array(
				'type'     => 'checkbox',
				'label'    => 'Checkboxes',
				'category' => 'Choice',
				'bindable' => false,
			),
			array(
				'type'     => 'date',
				'label'    => 'Date Picker',
				'category' => 'Date & Time',
				'bindable' => true,
			),
			array(
				'type'     => 'datetime',
				'label'    => 'Date & Time',
				'category' => 'Date & Time',
				'bindable' => true,
			),
			array(
				'type'     => 'time',
				'label'    => 'Time Picker',
				'category' => 'Date & Time',
				'bindable' => true,
			),
			array(
				'type'     => 'wysiwyg',
				'label'    => 'Rich Text (HTML)',
				'category' => 'Content & Media',
				'bindable' => false,
			),
			array(
				'type'     => 'image',
				'label'    => 'Image',
				'category' => 'Content & Media',
				'bindable' => true,
			),
			array(
				'type'     => 'file',
				'label'    => 'File',
				'category' => 'Content & Media',
				'bindable' => false,
			),
			array(
				'type'     => 'gallery',
				'label'    => 'Gallery',
				'category' => 'Content & Media',
				'bindable' => false,
			),
			array(
				'type'     => 'oembed',
				'label'    => 'oEmbed',
				'category' => 'Content & Media',
				'bindable' => false,
			),
			array(
				'type'     => 'link',
				'label'    => 'Link (URL + Title)',
				'category' => 'Content & Media',
				'bindable' => true,
			),
			array(
				'type'     => 'post_object',
				'label'    => 'Post Object',
				'category' => 'Relational',
				'bindable' => false,
			),
			array(
				'type'     => 'relationship',
				'label'    => 'Bidirectional Relationship',
				'category' => 'Relational',
				'bindable' => false,
			),
			array(
				'type'     => 'taxonomy_term',
				'label'    => 'Taxonomy Term',
				'category' => 'Relational',
				'bindable' => false,
			),
			array(
				'type'     => 'user',
				'label'    => 'User',
				'category' => 'Relational',
				'bindable' => false,
			),
			array(
				'type'     => 'group',
				'label'    => 'Group (Nested Fields)',
				'category' => 'Layout',
				'bindable' => false,
			),
			array(
				'type'     => 'repeater',
				'label'    => 'Repeater (Rows)',
				'category' => 'Layout',
				'bindable' => false,
			),
			array(
				'type'     => 'tab',
				'label'    => 'Section heading',
				'category' => 'Layout',
				'bindable' => false,
			),
			array(
				'type'     => 'message',
				'label'    => 'Instructions',
				'category' => 'Layout',
				'bindable' => false,
			),
			array(
				'type'     => 'google_map',
				'label'    => 'Map coordinates',
				'category' => 'Content',
				'bindable' => false,
			),
			array(
				'type'     => 'flexible_content',
				'label'    => 'Flexible Content',
				'category' => 'Layout',
				'bindable' => false,
			),
		);
	}

	/**
	 * Determine whether a field definition is safe for external/REST/MCP/Bindings exposure.
	 *
	 * @param array<string, mixed> $field Field schema array.
	 * @return bool
	 */
	public static function is_exposable( array $field ): bool {
		$type = sanitize_key( (string) ( $field['type'] ?? 'text' ) );
		if ( in_array( $type, self::BLOCKED_TYPES, true ) ) {
			return false;
		}
		return empty( $field['exclude_from_rest'] );
	}

	/**
	 * Normalize a list of field definitions cleanly before saving a Field Group.
	 *
	 * @param array<int, mixed> $fields Raw field definitions.
	 * @return array<int, array<string, mixed>>
	 */
	public function normalize_field_definitions( array $fields ): array {
		$valid_types = array_column( self::field_types(), 'type' );
		$out         = array();
		$seen        = array();

		foreach ( $fields as $index => $raw ) {
			if ( ! is_array( $raw ) ) {
				continue;
			}
			$name = strtolower( preg_replace( '/[^a-zA-Z0-9_]+/', '_', (string) ( $raw['name'] ?? '' ) ) ?? '' );
			$name = trim( $name, '_' );
			if ( '' === $name || isset( $seen[ $name ] ) ) {
				continue;
			}
			$seen[ $name ] = true;

			$type = sanitize_key( (string) ( $raw['type'] ?? 'text' ) );
			if ( ! in_array( $type, $valid_types, true ) ) {
				$type = 'text';
			}

			$key = sanitize_key( (string) ( $raw['key'] ?? '' ) );
			if ( '' === $key ) {
				$key = 'field_' . substr( md5( $name . '_' . $index ), 0, 12 );
			}

			$choices = array();
			if ( ! empty( $raw['choices'] ) && is_array( $raw['choices'] ) ) {
				foreach ( $raw['choices'] as $k => $v ) {
					$ck = sanitize_text_field( is_int( $k ) && empty( $raw['preserve_choice_keys'] ) ? (string) $v : (string) $k );
					$cv = sanitize_text_field( (string) $v );
					if ( '' !== $ck ) {
						$choices[ $ck ] = '' !== $cv ? $cv : $ck;
					}
				}
			}

			$sub_fields = array();
			if ( ! empty( $raw['sub_fields'] ) && is_array( $raw['sub_fields'] ) && in_array( $type, array( 'group', 'repeater', 'flexible_content' ), true ) ) {
				$sub_fields = $this->normalize_field_definitions( $raw['sub_fields'] );
			}

			$conditional = array();
			if ( ! empty( $raw['conditional_logic'] ) && is_array( $raw['conditional_logic'] ) ) {
				foreach ( $raw['conditional_logic'] as $rule ) {
					if ( ! is_array( $rule ) || empty( $rule['field'] ) ) {
						continue;
					}
					$conditional[] = array(
						'field'    => sanitize_key( (string) $rule['field'] ),
						'operator' => sanitize_key( (string) ( $rule['operator'] ?? 'equals' ) ),
						'value'    => sanitize_text_field( (string) ( $rule['value'] ?? '' ) ),
					);
				}
			}

			$out[] = array(
				'key'                  => $key,
				'name'                 => $name,
				'label'                => sanitize_text_field( (string) ( $raw['label'] ?? ucwords( str_replace( '_', ' ', $name ) ) ) ),
				'type'                 => $type,
				'instructions'         => sanitize_text_field( (string) ( $raw['instructions'] ?? '' ) ),
				'placeholder'          => sanitize_text_field( (string) ( $raw['placeholder'] ?? '' ) ),
				'default_value'        => is_scalar( $raw['default_value'] ?? null ) ? sanitize_text_field( (string) $raw['default_value'] ) : '',
				'required'             => ! empty( $raw['required'] ),
				'show_in_rest'         => array_key_exists( 'show_in_rest', $raw ) ? (bool) $raw['show_in_rest'] : true,
				'allow_in_bindings'    => ! empty( $raw['allow_in_bindings'] ) && in_array( $type, self::BINDABLE_TYPES, true ),
				'show_in_dataview'     => array_key_exists( 'show_in_dataview', $raw ) ? (bool) $raw['show_in_dataview'] : in_array( $type, self::BINDABLE_TYPES, true ),
				'bidirectional'        => ! empty( $raw['bidirectional'] ) && 'relationship' === $type,
				'target_post_type'     => sanitize_key( (string) ( $raw['target_post_type'] ?? 'post' ) ),
				'target_taxonomy'      => sanitize_key( (string) ( $raw['target_taxonomy'] ?? 'category' ) ),
				'min'                  => isset( $raw['min'] ) && '' !== (string) $raw['min'] ? (float) $raw['min'] : null,
				'max'                  => isset( $raw['max'] ) && '' !== (string) $raw['max'] ? (float) $raw['max'] : null,
				'maxlength'            => isset( $raw['maxlength'] ) && '' !== (string) $raw['maxlength'] ? (int) $raw['maxlength'] : null,
				'choices'              => $choices,
				'preserve_choice_keys' => ! empty( $raw['preserve_choice_keys'] ),
				'sub_fields'           => $sub_fields,
				'conditional_logic'    => $conditional,
				'list_post_type'       => sanitize_key( (string) ( $raw['list_post_type'] ?? '' ) ),
				'multiple'             => 'post_object' === $type && ! empty( $raw['multiple'] ),
				'compact_date'         => 'date' === $type && ! empty( $raw['compact_date'] ),
				'message'              => sanitize_textarea_field( (string) ( $raw['message'] ?? '' ) ),
				'return_format'        => sanitize_text_field( (string) ( $raw['return_format'] ?? '' ) ),
			);
		}

		return $out;
	}

	/**
	 * Validate and sanitize a single field value according to its schema.
	 *
	 * @param array<string, mixed> $field Field definition.
	 * @param mixed                $value Raw incoming value.
	 * @return mixed|\WP_Error
	 */
	public function sanitize_value( array $field, $value ) {
		$type  = sanitize_key( (string) ( $field['type'] ?? 'text' ) );
		$label = (string) ( $field['label'] ?? $field['name'] ?? 'Field' );

		if ( in_array( $type, self::BLOCKED_TYPES, true ) ) {
			return new \WP_Error( 'alkamy_blocked_field', __( 'Password fields are not allowed through this interface.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$is_empty = ( null === $value || '' === $value || array() === $value );
		if ( ! empty( $field['required'] ) && $is_empty && 'toggle' !== $type ) {
			return new \WP_Error(
				'alkamy_field_required',
				sprintf(
					/* translators: %s: field label */
					__( 'Field "%s" is required.', 'alkamy-custom-types' ),
					$label
				),
				array( 'status' => 400 )
			);
		}

		if ( 'date' === $type && ! empty( $field['compact_date'] ) && ! $is_empty ) {
			$text   = is_string( $value ) ? $value : '';
			$format = str_contains( $text, '-' ) ? 'Y-m-d' : 'Ymd';
			$date   = \DateTimeImmutable::createFromFormat( '!' . $format, $text );
			if ( ! $date || $date->format( $format ) !== $text ) {
				return new \WP_Error( 'alkamy_invalid_date', __( 'Enter a valid date.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
			}
			return $date->format( 'Ymd' );
		}
		if ( 'post_object' === $type && ! empty( $field['multiple'] ) ) {
			if ( $is_empty ) {
				return array();
			}
			$ids = array();
			if ( ! is_array( $value ) || ! array_is_list( $value ) ) {
				return new \WP_Error( 'alkamy_invalid_ids', __( 'Select a list of posts.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
			}
			foreach ( $value as $id ) {
				if ( ! ( is_int( $id ) || is_string( $id ) ) || (string) absint( $id ) !== (string) $id || ! absint( $id ) ) {
					return new \WP_Error( 'alkamy_invalid_id', __( 'Select valid posts.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
				}
				$ids[] = absint( $id );
			}
			return $ids;
		}

		switch ( $type ) {
			case 'tab':
			case 'message':
				return new \WP_Error( 'alkamy_layout', __( 'Layout controls cannot store data.', 'alkamy-custom-types' ) );
			case 'google_map':
				$is_blank_map = $is_empty || (
					is_array( $value )
					&& is_scalar( $value['address'] ?? '' )
					&& is_scalar( $value['lat'] ?? '' )
					&& is_scalar( $value['lng'] ?? '' )
					&& '' === trim( (string) ( $value['address'] ?? '' ) )
					&& '' === trim( (string) ( $value['lat'] ?? '' ) )
					&& '' === trim( (string) ( $value['lng'] ?? '' ) )
				);
				if ( $is_blank_map ) {
					if ( ! empty( $field['required'] ) ) {
						return new \WP_Error(
							'alkamy_field_required',
							sprintf(
								/* translators: %s: field label */
								__( 'Field "%s" is required.', 'alkamy-custom-types' ),
								$label
							),
							array( 'status' => 400 )
						);
					}
					return '';
				}
				if ( ! is_array( $value ) || ! is_numeric( $value['lat'] ?? null ) || ! is_numeric( $value['lng'] ?? null ) || abs( (float) $value['lat'] ) > 90 || abs( (float) $value['lng'] ) > 180 ) {
					return new \WP_Error( 'alkamy_coordinates', __( 'Enter valid latitude and longitude.', 'alkamy-custom-types' ) );
				}
				return array(
					'lat'     => (float) $value['lat'],
					'lng'     => (float) $value['lng'],
					'address' => sanitize_text_field( (string) ( $value['address'] ?? '' ) ),
				);
			case 'textarea':
			case 'code':
				$clean = sanitize_textarea_field( (string) $value );
				return $this->check_maxlength( $clean, $field, $label );

			case 'wysiwyg':
				return wp_kses_post( (string) $value );

			case 'email':
				if ( $is_empty ) {
					return '';
				}
				$clean = sanitize_email( (string) $value );
				if ( '' === $clean || ! is_email( $clean ) ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_invalid_email', sprintf( __( '"%s" must be a valid email address.', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				return $clean;

			case 'url':
			case 'oembed':
				if ( $is_empty ) {
					return '';
				}
				$clean = esc_url_raw( (string) $value );
				if ( '' === $clean ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_invalid_url', sprintf( __( '"%s" must be a valid URL.', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				return $clean;

			case 'number':
			case 'range':
				if ( $is_empty ) {
					return null;
				}
				if ( ! is_numeric( $value ) ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_invalid_number', sprintf( __( '"%s" must be a number.', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				$num = (float) $value;
				if ( isset( $field['min'] ) && $num < (float) $field['min'] ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_number_min', sprintf( __( '"%s" is below the minimum value.', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				if ( isset( $field['max'] ) && $num > (float) $field['max'] ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_number_max', sprintf( __( '"%s" exceeds the maximum value.', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				return $num;

			case 'toggle':
				return filter_var( $value, FILTER_VALIDATE_BOOLEAN );

			case 'color':
				if ( $is_empty ) {
					return '';
				}
				$color = sanitize_text_field( (string) $value );
				if ( ! preg_match( '/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/', $color ) ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_invalid_color', sprintf( __( '"%s" must be a valid hex color (for example, #3858e9).', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				return $color;

			case 'select':
			case 'radio':
				if ( $is_empty ) {
					return '';
				}
				$val     = sanitize_text_field( (string) $value );
				$choices = is_array( $field['choices'] ?? null ) ? $field['choices'] : array();
				if ( ! empty( $choices ) && ! array_key_exists( $val, $choices ) && ! in_array( $val, $choices, true ) ) {
					/* translators: %s: field label */
					return new \WP_Error( 'alkamy_invalid_choice', sprintf( __( 'Invalid option selected for "%s".', 'alkamy-custom-types' ), $label ), array( 'status' => 400 ) );
				}
				return $val;

			case 'multi_select':
			case 'checkbox':
				$list    = is_array( $value ) ? $value : array();
				$choices = is_array( $field['choices'] ?? null ) ? $field['choices'] : array();
				$clean   = array();
				foreach ( $list as $item ) {
					$v = sanitize_text_field( (string) $item );
					if ( '' === $v ) {
						continue;
					}
					if ( ! empty( $choices ) && ! array_key_exists( $v, $choices ) && ! in_array( $v, $choices, true ) ) {
						continue;
					}
					$clean[] = $v;
				}
				return array_values( array_unique( $clean ) );

			case 'image':
			case 'file':
			case 'post_object':
			case 'taxonomy_term':
			case 'user':
				return absint( $value );

			case 'gallery':
			case 'relationship':
				$ids = is_array( $value ) ? $value : array();
				return array_values( array_filter( array_map( 'absint', $ids ) ) );

			case 'link':
				$arr = is_array( $value ) ? $value : array();
				return array(
					'url'    => esc_url_raw( (string) ( $arr['url'] ?? '' ) ),
					'title'  => sanitize_text_field( (string) ( $arr['title'] ?? '' ) ),
					'target' => '_blank' === (string) ( $arr['target'] ?? '' ) ? '_blank' : '_self',
				);

			case 'group':
				$arr        = is_array( $value ) ? $value : array();
				$sub_fields = is_array( $field['sub_fields'] ?? null ) ? $field['sub_fields'] : array();
				$out        = array();
				foreach ( $sub_fields as $sub ) {
					if ( in_array( $sub['type'], array( 'tab', 'message' ), true ) ) {
						continue;
					}
					if ( ! $this->evaluate_conditional_logic( $sub, $arr ) ) {
						continue;
					}
					$sub_name = (string) $sub['name'];
					$res      = $this->sanitize_value( $sub, $arr[ $sub_name ] ?? '' );
					if ( is_wp_error( $res ) ) {
						return $res;
					}
					$out[ $sub_name ] = $res;
				}
				return $out;

			case 'repeater':
			case 'flexible_content':
				$rows       = is_array( $value ) ? $value : array();
				$sub_fields = is_array( $field['sub_fields'] ?? null ) ? $field['sub_fields'] : array();
				$out        = array();
				foreach ( $rows as $row ) {
					if ( ! is_array( $row ) ) {
						continue;
					}
					$clean_row = array();
					if ( 'flexible_content' === $type && isset( $row['_layout'] ) ) {
						$clean_row['_layout'] = sanitize_key( (string) $row['_layout'] );
					}
					foreach ( $sub_fields as $sub ) {
						if ( in_array( $sub['type'], array( 'tab', 'message' ), true ) ) {
							continue;
						}
						if ( ! $this->evaluate_conditional_logic( $sub, $row ) ) {
							continue;
						}
						$sub_name = (string) $sub['name'];
						if ( ! array_key_exists( $sub_name, $row ) && 'flexible_content' === $type ) {
							continue;
						}
						$res = $this->sanitize_value( $sub, $row[ $sub_name ] ?? '' );
						if ( is_wp_error( $res ) ) {
							return $res;
						}
						$clean_row[ $sub_name ] = $res;
					}
					$out[] = $clean_row;
				}
				return $out;

			default:
				$clean = sanitize_text_field( (string) $value );
				return $this->check_maxlength( $clean, $field, $label );
		}
	}

	/**
	 * Evaluate conditional logic rules for a field against sibling values.
	 *
	 * @param array<string, mixed> $field  Field definition.
	 * @param array<string, mixed> $values Sibling field values keyed by field name.
	 * @return bool True when field should be visible/active.
	 */
	public function evaluate_conditional_logic( array $field, array $values ): bool {
		$rules = is_array( $field['conditional_logic'] ?? null ) ? $field['conditional_logic'] : array();
		if ( empty( $rules ) ) {
			return true;
		}

		foreach ( $rules as $rule ) {
			$target   = (string) ( $rule['field'] ?? '' );
			$operator = (string) ( $rule['operator'] ?? 'equals' );
			$expected = (string) ( $rule['value'] ?? '' );
			$actual   = $values[ $target ] ?? '';
			$actual_s = is_bool( $actual ) ? ( $actual ? '1' : '0' ) : ( is_scalar( $actual ) ? (string) $actual : '' );

			$pass = match ( $operator ) {
				'not_equals' => $actual_s !== $expected,
				'contains'   => '' !== $expected && false !== stripos( $actual_s, $expected ),
				'not_empty'  => '' !== $actual_s && '0' !== $actual_s,
				'empty'      => '' === $actual_s || '0' === $actual_s,
				'gt'         => is_numeric( $actual_s ) && is_numeric( $expected ) && (float) $actual_s > (float) $expected,
				'lt'         => is_numeric( $actual_s ) && is_numeric( $expected ) && (float) $actual_s < (float) $expected,
				default      => $actual_s === $expected,
			};

			if ( ! $pass ) {
				return false;
			}
		}

		return true;
	}

	/**
	 * Enforce optional maxlength constraint.
	 *
	 * @param string               $clean Sanitized string.
	 * @param array<string, mixed> $field Field schema.
	 * @param string               $label Field label.
	 * @return string|\WP_Error
	 */
	private function check_maxlength( string $clean, array $field, string $label ) {
		if ( isset( $field['maxlength'] ) && is_int( $field['maxlength'] ) && $field['maxlength'] > 0 && strlen( $clean ) > $field['maxlength'] ) {
			return new \WP_Error(
				'alkamy_maxlength_exceeded',
				sprintf(
					/* translators: 1: field label, 2: max length */
					__( '"%1$s" cannot exceed %2$d characters.', 'alkamy-custom-types' ),
					$label,
					$field['maxlength']
				),
				array( 'status' => 400 )
			);
		}
		return $clean;
	}
}
