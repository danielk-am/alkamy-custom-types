<?php
/**
 * Frontend Form shortcode `[alkamy_form]` and Gutenberg block `alkamy/custom-form` renderer.
 *
 * @package Alkamy\CustomTypes
 */

declare(strict_types=1);

namespace Alkamy\CustomTypes\Frontend;

use Alkamy\CustomTypes\DataStore\SchemaRepository;
use Alkamy\CustomTypes\Service\FormService;

/**
 * Renders scoped, accessible frontend forms without leaking wp-admin WPDS stylesheets.
 */
final class FormRenderer {
	/**
	 * Schema repository.
	 *
	 * @var SchemaRepository
	 */
	private SchemaRepository $repository;

	/**
	 * Form service.
	 *
	 * @var FormService
	 */
	private FormService $forms;

	/**
	 * Constructor.
	 *
	 * @param SchemaRepository $repository Schema repository.
	 * @param FormService      $forms      Form service.
	 */
	public function __construct( SchemaRepository $repository, FormService $forms ) {
		$this->repository = $repository;
		$this->forms      = $forms;
	}

	/**
	 * Register shortcode and Gutenberg block.
	 *
	 * @return void
	 */
	public function register_hooks(): void {
		add_shortcode( 'alkamy_form', array( $this, 'render_shortcode' ) );
		add_action( 'init', array( $this, 'register_block' ) );
	}

	/**
	 * Register the `alkamy/custom-form` dynamic Gutenberg block.
	 *
	 * @return void
	 */
	public function register_block(): void {
		if ( ! function_exists( 'register_block_type' ) ) {
			return;
		}
		$block_dir = ALKAMY_CUSTOM_TYPES_DIR . 'blocks/custom-form';
		if ( file_exists( $block_dir . '/block.json' ) ) {
			register_block_type(
				$block_dir,
				array(
					'render_callback' => array( $this, 'render_block' ),
				)
			);
		}
	}

	/**
	 * Render callback for `[alkamy_form slug="..."]`.
	 *
	 * @param array<string, mixed>|string $atts Shortcode attributes.
	 * @return string
	 */
	public function render_shortcode( $atts ): string {
		$parsed = shortcode_atts( array( 'slug' => '' ), is_array( $atts ) ? $atts : array(), 'alkamy_form' );
		return $this->render_form_html( sanitize_key( (string) $parsed['slug'] ) );
	}

	/**
	 * Render callback for the `alkamy/custom-form` Gutenberg block.
	 *
	 * @param array<string, mixed> $attributes Block attributes.
	 * @return string
	 */
	public function render_block( array $attributes ): string {
		$slug = sanitize_key( (string) ( $attributes['slug'] ?? '' ) );
		if ( '' === $slug ) {
			return '<div class="alkamy-form-notice">' . esc_html__( 'Choose a form in the block settings to display it here.', 'alkamy-custom-types' ) . '</div>';
		}
		return $this->render_form_html( $slug );
	}

	/**
	 * Render an accessible, scoped frontend form backed by REST submission.
	 *
	 * @param string $slug Form slug.
	 * @return string
	 */
	public function render_form_html( string $slug ): string {
		if ( '' === $slug ) {
			return '';
		}
		$form = $this->repository->find_by_slug( 'forms', $slug );
		if ( null === $form ) {
			return '';
		}

		$access = $this->forms->check_access( $form );
		if ( is_wp_error( $access ) ) {
			return '<div class="alkamy-form-notice alkamy-form-notice--error">' . esc_html( $access->get_error_message() ) . '</div>';
		}

		$this->enqueue_frontend_assets();
		$fields   = $this->forms->resolve_form_fields( $form );
		$settings = is_array( $form['settings'] ?? null ) ? $form['settings'] : array();
		$submit   = (string) ( $settings['submit_label'] ?? __( 'Submit', 'alkamy-custom-types' ) );
		$endpoint = rest_url( 'alkamy-custom-types/v1/forms/' . rawurlencode( $slug ) . '/submit' );

		ob_start();
		?>
		<form
			class="alkamy-frontend-form"
			data-alkamy-form="<?php echo esc_attr( $slug ); ?>"
			data-endpoint="<?php echo esc_url( $endpoint ); ?>"
			data-nonce="<?php echo esc_attr( wp_create_nonce( 'wp_rest' ) ); ?>"
			method="post"
			novalidate
		>
			<div class="alkamy-frontend-form__hp" aria-hidden="true">
				<label>Leave empty <input type="text" name="_alkamy_hp" tabindex="-1" autocomplete="off" /></label>
			</div>

			<div class="alkamy-frontend-form__grid">
			<?php if ( 'create_post' === ( $form['action_type'] ?? '' ) ) : ?>
				<div class="alkamy-frontend-form__field alkamy-frontend-form__field--full">
					<label for="alkamy-f-<?php echo esc_attr( $slug ); ?>-post_title"><?php esc_html_e( 'Title', 'alkamy-custom-types' ); ?> <span aria-hidden="true">*</span></label>
					<input id="alkamy-f-<?php echo esc_attr( $slug ); ?>-post_title" name="post_title" type="text" required />
				</div>
			<?php endif; ?>

			<?php foreach ( $fields as $field ) : ?>
				<?php
				$fname       = (string) ( $field['name'] ?? '' );
				$label       = (string) ( $field['label'] ?? $fname );
				$ftype       = (string) ( $field['type'] ?? 'text' );
				$req         = ! empty( $field['required'] );
				$placeholder = (string) ( $field['placeholder'] ?? '' );
				$help        = (string) ( $field['instructions'] ?? '' );
				$width_cls   = 'half' === ( $field['width'] ?? '' ) ? 'alkamy-frontend-form__field--half' : 'alkamy-frontend-form__field--full';
				$fid         = 'alkamy-f-' . sanitize_html_class( $slug . '-' . $fname );
				?>
				<div class="alkamy-frontend-form__field <?php echo esc_attr( $width_cls ); ?>">
					<label for="<?php echo esc_attr( $fid ); ?>">
						<?php echo esc_html( $label ); ?>
						<?php if ( $req ) : ?>
							<span aria-hidden="true">*</span>
						<?php endif; ?>
					</label>
					<?php if ( in_array( $ftype, array( 'textarea', 'wysiwyg', 'code' ), true ) ) : ?>
						<textarea id="<?php echo esc_attr( $fid ); ?>" name="fields[<?php echo esc_attr( $fname ); ?>]" rows="4" placeholder="<?php echo esc_attr( $placeholder ); ?>" <?php echo $req ? 'required' : ''; ?>></textarea>
					<?php elseif ( 'select' === $ftype || 'radio' === $ftype ) : ?>
						<select id="<?php echo esc_attr( $fid ); ?>" name="fields[<?php echo esc_attr( $fname ); ?>]" <?php echo $req ? 'required' : ''; ?>>
							<option value=""><?php echo esc_html( '' !== $placeholder ? $placeholder : __( 'Select an option…', 'alkamy-custom-types' ) ); ?></option>
							<?php foreach ( (array) ( $field['choices'] ?? array() ) as $ck => $cv ) : ?>
								<option value="<?php echo esc_attr( (string) $ck ); ?>"><?php echo esc_html( (string) $cv ); ?></option>
							<?php endforeach; ?>
						</select>
					<?php elseif ( 'toggle' === $ftype ) : ?>
						<input id="<?php echo esc_attr( $fid ); ?>" name="fields[<?php echo esc_attr( $fname ); ?>]" type="checkbox" value="1" />
					<?php else : ?>
						<?php
						$html_type = match ( $ftype ) {
							'email'  => 'email',
							'url'    => 'url',
							'number', 'range' => 'number',
							'date'   => 'date',
							'time'   => 'time',
							'color'  => 'color',
							default  => 'text',
						};
	?>
						<input id="<?php echo esc_attr( $fid ); ?>" name="fields[<?php echo esc_attr( $fname ); ?>]" type="<?php echo esc_attr( $html_type ); ?>" placeholder="<?php echo esc_attr( $placeholder ); ?>" <?php echo $req ? 'required' : ''; ?> />
					<?php endif; ?>
					<?php if ( '' !== $help ) : ?>
						<small class="alkamy-frontend-form__help"><?php echo esc_html( $help ); ?></small>
					<?php endif; ?>
				</div>
			<?php endforeach; ?>
			</div>

			<div class="alkamy-frontend-form__status" role="status" aria-live="polite"></div>

			<button type="submit" class="alkamy-frontend-form__submit">
				<?php echo esc_html( $submit ); ?>
			</button>
		</form>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Enqueue compiled frontend script & scoped stylesheet when a form renders.
	 *
	 * @return void
	 */
	private function enqueue_frontend_assets(): void {
		$asset_path = ALKAMY_CUSTOM_TYPES_DIR . 'build/frontend.asset.php';
		$asset      = file_exists( $asset_path ) ? require $asset_path : array(
			'dependencies' => array(),
			'version'      => ALKAMY_CUSTOM_TYPES_VERSION,
		);

		if ( file_exists( ALKAMY_CUSTOM_TYPES_DIR . 'build/frontend.js' ) ) {
			wp_enqueue_script(
				'alkamy-custom-types-frontend',
				ALKAMY_CUSTOM_TYPES_URL . 'build/frontend.js',
				(array) ( $asset['dependencies'] ?? array() ),
				(string) ( $asset['version'] ?? ALKAMY_CUSTOM_TYPES_VERSION ),
				true
			);
		}
		if ( file_exists( ALKAMY_CUSTOM_TYPES_DIR . 'build/style-frontend.css' ) ) {
			wp_enqueue_style(
				'alkamy-custom-types-frontend',
				ALKAMY_CUSTOM_TYPES_URL . 'build/style-frontend.css',
				array(),
				(string) ( $asset['version'] ?? ALKAMY_CUSTOM_TYPES_VERSION )
			);
		}
	}
}
