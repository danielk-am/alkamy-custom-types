<?php
/**
 * Frontend Forms submission handler, access restriction engine, and entry store.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Service;

use Alkamy\CustomTypes\Database\DynamicTableManager;
use Alkamy\CustomTypes\DataStore\SchemaRepository;

/**
 * Resolves form fields, checks restrictions/anti-spam, dispatches actions, and records entries.
 */
final class FormService {
	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

	/**
	 * Records service.
	 *
	 * @var RecordsService
	 */
	private RecordsService $records;

	/**
	 * Dynamic table manager.
	 *
	 * @var DynamicTableManager
	 */
	private DynamicTableManager $table_manager;

	/**
	 * Field sanitizer.
	 *
	 * @var FieldSanitizer
	 */
	private FieldSanitizer $sanitizer;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository    $repository    Schema repository.
	 * @param RecordsService      $records       Records service.
	 * @param DynamicTableManager $table_manager Dynamic table manager.
	 * @param FieldSanitizer      $sanitizer     Field sanitizer.
	 */
	public function __construct(
		SchemaRepository $repository,
		RecordsService $records,
		DynamicTableManager $table_manager,
		FieldSanitizer $sanitizer
	) {
		$this->repository    = $repository;
		$this->records       = $records;
		$this->table_manager = $table_manager;
		$this->sanitizer     = $sanitizer;
	}

	/**
	 * Resolve the ordered list of fields rendered and accepted by a form.
	 *
	 * Combines linked Field Groups, Custom Table columns (when action_type is custom_table),
	 * and inline form fields (`settings.custom_fields`), then applies `settings.field_overrides`
	 * (hidden, label, placeholder, required, width) and `settings.field_order`.
	 *
	 * @param array<string, mixed> $form           Form row.
	 * @param bool                 $include_hidden Whether to retain hidden fields (for editor display).
	 * @return array<int, array<string, mixed>>
	 */
	public function resolve_form_fields( array $form, bool $include_hidden = false ): array {
		$fields = array();
		$seen   = array();

		$group_ids = is_array( $form['field_group_ids'] ?? null ) ? $form['field_group_ids'] : array();
		foreach ( $group_ids as $gid ) {
			$group = is_numeric( $gid )
				? $this->repository->find( 'field_groups', (int) $gid )
				: $this->repository->find_by_slug( 'field_groups', (string) $gid );
			if ( null === $group || empty( $group['fields'] ) || ! is_array( $group['fields'] ) ) {
				continue;
			}
			foreach ( $group['fields'] as $field ) {
				if ( ! is_array( $field ) || ! FieldSanitizer::is_exposable( $field ) ) {
					continue;
				}
				$name = (string) ( $field['name'] ?? '' );
				if ( '' !== $name && ! isset( $seen[ $name ] ) ) {
					$seen[ $name ]   = true;
					$field['source'] = 'field_group:' . (string) $group['slug'];
					$fields[]        = $field;
				}
			}
		}

		// When action is custom_table, include its typed columns so users can toggle/reorder/override them directly.
		if ( 'custom_table' === ( $form['action_type'] ?? '' ) && ! empty( $form['target_slug'] ) ) {
			$table = $this->repository->find_by_slug( 'tables', (string) $form['target_slug'] );
			if ( null !== $table && ! empty( $table['columns'] ) && is_array( $table['columns'] ) ) {
				foreach ( $this->table_manager->normalize_columns( $table['columns'] ) as $col ) {
					$cname = (string) $col['name'];
					if ( isset( $seen[ $cname ] ) ) {
						continue;
					}
					$seen[ $cname ] = true;
					$ftype          = match ( $col['type'] ) {
						'text'     => 'textarea',
						'integer', 'decimal' => 'number',
						'boolean'  => 'toggle',
						'date'     => 'date',
						'datetime' => 'datetime',
						'enum'     => 'select',
						default    => 'text',
					};
					$choices = array();
					foreach ( (array) ( $col['choices'] ?? array() ) as $c ) {
						$choices[ (string) $c ] = (string) $c;
					}
					$fields[] = array(
						'name'     => $cname,
						'label'    => (string) $col['label'],
						'type'     => $ftype,
						'required' => ! empty( $col['required'] ),
						'choices'  => $choices,
						'source'   => 'custom_table:' . (string) $table['slug'],
					);
				}
			}
		}

		$settings = is_array( $form['settings'] ?? null ) ? $form['settings'] : array();

		// Append inline standalone form fields defined in the Visual Form Editor.
		if ( ! empty( $settings['custom_fields'] ) && is_array( $settings['custom_fields'] ) ) {
			foreach ( $this->sanitizer->normalize_field_definitions( $settings['custom_fields'] ) as $inline ) {
				$iname = (string) $inline['name'];
				if ( '' !== $iname && ! isset( $seen[ $iname ] ) && FieldSanitizer::is_exposable( $inline ) ) {
					$seen[ $iname ]   = true;
					$inline['source'] = 'inline';
					$fields[]         = $inline;
				}
			}
		}

		// Apply per-field presentation & requirement overrides (width, label, placeholder, required, hidden).
		$overrides = is_array( $settings['field_overrides'] ?? null ) ? $settings['field_overrides'] : array();
		$resolved  = array();
		foreach ( $fields as $field ) {
			$name = (string) ( $field['name'] ?? '' );
			$ov   = is_array( $overrides[ $name ] ?? null ) ? $overrides[ $name ] : array();
			if ( ! $include_hidden && ! empty( $ov['hidden'] ) ) {
				continue;
			}
			if ( isset( $ov['label'] ) && '' !== trim( (string) $ov['label'] ) ) {
				$field['label'] = sanitize_text_field( (string) $ov['label'] );
			}
			if ( isset( $ov['placeholder'] ) ) {
				$field['placeholder'] = sanitize_text_field( (string) $ov['placeholder'] );
			}
			if ( isset( $ov['instructions'] ) ) {
				$field['instructions'] = sanitize_text_field( (string) $ov['instructions'] );
			}
			if ( array_key_exists( 'required', $ov ) ) {
				$field['required'] = (bool) $ov['required'];
			}
			$width           = ( 'half' === ( $ov['width'] ?? '' ) ) ? 'half' : 'full';
			$field['width']  = $width;
			$field['hidden'] = ! empty( $ov['hidden'] );
			$resolved[]      = $field;
		}

		// Apply saved display order when configured.
		$order = is_array( $settings['field_order'] ?? null ) ? array_values( array_map( 'sanitize_key', $settings['field_order'] ) ) : array();
		if ( ! empty( $order ) ) {
			$positions = array_flip( $order );
			usort(
				$resolved,
				static function ( array $a, array $b ) use ( $positions ): int {
					$pa = $positions[ (string) $a['name'] ] ?? 9999;
					$pb = $positions[ (string) $b['name'] ] ?? 9999;
					return $pa <=> $pb;
				}
			);
		}

		return $resolved;
	}

	/**
	 * Check whether the current visitor/user satisfies form access restrictions.
	 *
	 * @param array<string, mixed> $form Form row.
	 * @return true|\WP_Error
	 */
	public function check_access( array $form ) {
		if ( 'active' !== ( $form['status'] ?? 'active' ) ) {
			return new \WP_Error( 'alkamy_form_inactive', __( 'This form is currently closed.', 'alkamy-custom-types' ), array( 'status' => 403 ) );
		}

		$restrictions = is_array( $form['restrictions'] ?? null ) ? $form['restrictions'] : array();
		$access       = sanitize_key( (string) ( $restrictions['access'] ?? 'everyone' ) );

		if ( 'logged_in' === $access && ! is_user_logged_in() ) {
			return new \WP_Error( 'alkamy_form_login_required', __( 'Please log in to submit this form.', 'alkamy-custom-types' ), array( 'status' => 401 ) );
		}

		if ( 'roles' === $access ) {
			if ( ! is_user_logged_in() ) {
				return new \WP_Error( 'alkamy_form_login_required', __( 'Please log in to submit this form.', 'alkamy-custom-types' ), array( 'status' => 401 ) );
			}
			$allowed_roles = is_array( $restrictions['roles'] ?? null ) ? array_map( 'sanitize_key', $restrictions['roles'] ) : array();
			$user          = wp_get_current_user();
			$intersect     = array_intersect( $allowed_roles, (array) $user->roles );
			if ( ! empty( $allowed_roles ) && empty( $intersect ) && ! current_user_can( 'manage_options' ) ) {
				return new \WP_Error( 'alkamy_form_role_forbidden', __( 'Your account role does not have permission to submit this form.', 'alkamy-custom-types' ), array( 'status' => 403 ) );
			}
		}

		$entry_limit = (int) ( $restrictions['entry_limit'] ?? 0 );
		if ( $entry_limit > 0 && (int) ( $form['submission_count'] ?? 0 ) >= $entry_limit ) {
			return new \WP_Error( 'alkamy_form_limit_reached', __( 'This form has reached its maximum number of submissions.', 'alkamy-custom-types' ), array( 'status' => 403 ) );
		}

		return true;
	}

	/**
	 * Process a frontend form submission with anti-spam, validation, action dispatch, and notifications.
	 *
	 * @param string               $slug    Form slug.
	 * @param array<string, mixed> $payload Incoming fields + optional `_honeypot` + `post_title`.
	 * @param string               $ip      Remote IP address for hashed rate-limiting.
	 * @return array<string, mixed>|\WP_Error
	 */
	public function submit( string $slug, array $payload, string $ip = '' ) {
		$form = $this->repository->find_by_slug( 'forms', $slug );
		if ( null === $form ) {
			return new \WP_Error( 'alkamy_form_not_found', __( 'Form not found.', 'alkamy-custom-types' ), array( 'status' => 404 ) );
		}

		$access = $this->check_access( $form );
		if ( is_wp_error( $access ) ) {
			return $access;
		}

		// Honeypot check: silent rejection as 400.
		if ( ! empty( $payload['_alkamy_hp'] ) ) {
			return new \WP_Error( 'alkamy_spam_detected', __( 'Submission rejected.', 'alkamy-custom-types' ), array( 'status' => 400 ) );
		}

		$ip_hash      = '' !== $ip ? hash( 'sha256', $ip . ( function_exists( 'wp_salt' ) ? wp_salt( 'nonce' ) : 'alkamy' ) ) : '';
		$restrictions = is_array( $form['restrictions'] ?? null ) ? $form['restrictions'] : array();
		$rate_limit   = max( 0, (int) ( $restrictions['rate_limit_per_hour'] ?? 30 ) );
		if ( $rate_limit > 0 && '' !== $ip_hash && function_exists( 'get_transient' ) ) {
			$tkey  = 'alkamy_rl_' . substr( md5( $slug . ':' . $ip_hash ), 0, 20 );
			$count = (int) get_transient( $tkey );
			if ( $count >= $rate_limit ) {
				return new \WP_Error( 'alkamy_rate_limited', __( 'Too many submissions. Please try again later.', 'alkamy-custom-types' ), array( 'status' => 429 ) );
			}
			set_transient( $tkey, $count + 1, HOUR_IN_SECONDS );
		}

		$fields        = $this->resolve_form_fields( $form );
		$incoming      = is_array( $payload['fields'] ?? null ) ? $payload['fields'] : $payload;
		$clean_payload = array();

		foreach ( $fields as $field ) {
			$name = (string) $field['name'];
			if ( ! $this->sanitizer->evaluate_conditional_logic( $field, $incoming ) ) {
				continue;
			}
			$val = $this->sanitizer->sanitize_value( $field, $incoming[ $name ] ?? '' );
			if ( is_wp_error( $val ) ) {
				return $val;
			}
			$clean_payload[ $name ] = $val;
		}

		$object_type = '';
		$object_id   = 0;
		$action_type = (string) ( $form['action_type'] ?? 'entry' );
		$target_slug = sanitize_key( (string) ( $form['target_slug'] ?? '' ) );

		if ( 'create_post' === $action_type && '' !== $target_slug ) {
			$title   = sanitize_text_field( (string) ( $payload['post_title'] ?? $clean_payload['title'] ?? $form['title'] . ' Submission' ) );
			$created = $this->records->create_record(
				'post_type',
				$target_slug,
				array(
					'title'  => $title,
					'status' => sanitize_key( (string) ( $form['settings']['default_post_status'] ?? 'draft' ) ),
					'fields' => $clean_payload,
				)
			);
			if ( is_wp_error( $created ) ) {
				return $created;
			}
			$object_type = 'post';
			$object_id   = (int) ( $created['id'] ?? 0 );
		} elseif ( 'custom_table' === $action_type && '' !== $target_slug ) {
			$created = $this->table_manager->create_record(
				$target_slug,
				array(
					'status' => 'active',
					'fields' => $clean_payload,
				)
			);
			if ( is_wp_error( $created ) ) {
				return $created;
			}
			$object_type = 'custom_table';
			$object_id   = (int) ( $created['id'] ?? 0 );
		}

		$entry = $this->repository->create(
			'entries',
			array(
				'form_id'     => (int) $form['id'],
				'form_slug'   => (string) $form['slug'],
				'status'      => 'new',
				'user_id'     => function_exists( 'get_current_user_id' ) ? (int) get_current_user_id() : 0,
				'object_type' => $object_type,
				'object_id'   => $object_id,
				'payload'     => $clean_payload,
				'meta'        => array(
					'action_type' => $action_type,
					'target_slug' => $target_slug,
				),
				'ip_hash'     => $ip_hash,
			)
		);

		if ( is_wp_error( $entry ) ) {
			return $entry;
		}

		$this->repository->increment_form_submissions( (int) $form['id'] );
		$this->maybe_send_notification( $form, $entry, $clean_payload );

		$settings = is_array( $form['settings'] ?? null ) ? $form['settings'] : array();
		return array(
			'entry_id'        => (int) $entry['id'],
			'object_type'     => $object_type,
			'object_id'       => $object_id,
			'success_message' => (string) ( $settings['success_message'] ?? __( 'Thank you! Your submission has been received.', 'alkamy-custom-types' ) ),
			'redirect_url'    => esc_url_raw( (string) ( $settings['redirect_url'] ?? '' ) ),
		);
	}

	/**
	 * Send optional merge-tag email notification via wp_mail().
	 *
	 * @param array<string, mixed> $form    Form row.
	 * @param array<string, mixed> $entry   Entry row.
	 * @param array<string, mixed> $payload Sanitized field values.
	 * @return void
	 */
	private function maybe_send_notification( array $form, array $entry, array $payload ): void {
		$notif = is_array( $form['notifications'] ?? null ) ? $form['notifications'] : array();
		if ( empty( $notif['enabled'] ) || empty( $notif['to'] ) || ! function_exists( 'wp_mail' ) ) {
			return;
		}

		$to = sanitize_email( (string) $notif['to'] );
		if ( '' === $to ) {
			return;
		}

		$subject_tpl = (string) ( $notif['subject'] ?? 'New submission: {form_title}' );
		$subject     = $this->interpolate_merge_tags( $subject_tpl, $form, $entry, $payload );

		$lines = array(
			sprintf( 'Form: %s', (string) $form['title'] ),
			sprintf( 'Entry ID: #%d', (int) $entry['id'] ),
			'',
		);
		foreach ( $payload as $k => $v ) {
			$lines[] = sprintf( '%s: %s', $k, is_scalar( $v ) ? (string) $v : (string) wp_json_encode( $v ) );
		}

		wp_mail( $to, $subject, implode( "\n", $lines ) );
	}

	/**
	 * Expand `{form_title}`, `{entry_id}`, `{site_name}`, and `{field:<name>}` merge tags.
	 *
	 * @param string               $template Raw template.
	 * @param array<string, mixed> $form     Form row.
	 * @param array<string, mixed> $entry    Entry row.
	 * @param array<string, mixed> $payload  Field values.
	 * @return string
	 */
	public function interpolate_merge_tags( string $template, array $form, array $entry, array $payload ): string {
		$out = str_replace(
			array( '{form_title}', '{entry_id}', '{site_name}' ),
			array(
				(string) ( $form['title'] ?? '' ),
				(string) ( $entry['id'] ?? '' ),
				function_exists( 'get_bloginfo' ) ? (string) get_bloginfo( 'name' ) : '',
			),
			$template
		);

		return (string) preg_replace_callback(
			'/\{field:([a-zA-Z0-9_]+)\}/',
			static function ( array $matches ) use ( $payload ): string {
				$k = $matches[1];
				$v = $payload[ $k ] ?? '';
				return is_scalar( $v ) ? sanitize_text_field( (string) $v ) : '';
			},
			$out
		);
	}
}
