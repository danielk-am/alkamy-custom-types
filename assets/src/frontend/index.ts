import './style.scss';

function initAlkamyForms(): void {
	const forms = document.querySelectorAll<HTMLFormElement>( 'form[data-alkamy-form]' );
	forms.forEach( ( form ) => {
		form.addEventListener( 'submit', async ( event ) => {
			event.preventDefault();
			const endpoint = form.dataset.endpoint;
			const nonce = form.dataset.nonce ?? '';
			const statusEl = form.querySelector<HTMLElement>( '.alkamy-frontend-form__status' );
			const submitBtn = form.querySelector<HTMLButtonElement>( 'button[type="submit"]' );
			if ( ! endpoint ) {
				return;
			}

			const fd = new FormData( form );
			const fields: Record<string, unknown> = {};
			const payload: Record<string, unknown> = { fields };

			fd.forEach( ( value, key ) => {
				const match = key.match( /^fields\[([^\]]+)\]$/ );
				if ( match ) {
					fields[ match[ 1 ] ] = value;
				} else {
					payload[ key ] = value;
				}
			} );

			if ( submitBtn ) {
				submitBtn.disabled = true;
			}
			if ( statusEl ) {
				statusEl.textContent = '';
				statusEl.className = 'alkamy-frontend-form__status';
			}

			try {
				const resp = await fetch( endpoint, {
					method: 'POST',
					headers: {
						'Content-Type': 'application/json',
						'X-WP-Nonce': nonce,
					},
					body: JSON.stringify( payload ),
				} );
				const data = await resp.json();
				if ( ! resp.ok ) {
					throw new Error( data?.message || 'Could not submit the form. Please check your entries and try again.' );
				}
				if ( statusEl ) {
					statusEl.textContent = data?.success_message || 'Thank you! Your submission has been received.';
					statusEl.classList.add( 'is-success' );
				}
				form.reset();
				if ( data?.redirect_url ) {
					window.location.href = data.redirect_url;
				}
			} catch ( err: unknown ) {
				if ( statusEl ) {
					statusEl.textContent =
						err instanceof Error
							? err.message
							: 'Could not submit the form. Please check your entries and try again.';
					statusEl.classList.add( 'is-error' );
				}
			} finally {
				if ( submitBtn ) {
					submitBtn.disabled = false;
				}
			}
		} );
	} );
}

if ( document.readyState === 'loading' ) {
	document.addEventListener( 'DOMContentLoaded', initAlkamyForms );
} else {
	initAlkamyForms();
}
