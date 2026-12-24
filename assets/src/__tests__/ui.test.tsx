import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { buildQuery } from '../api';
import { PluginFooter } from '../components/PluginFooter';
import { StatusBadge } from '../components/SelectField';
import { LiveFormPreview } from '../screens/FormEditorScreen';

describe( 'Alkamy Custom Types UI helpers', () => {
	it( 'builds clean query strings ignoring empty values', () => {
		expect( buildQuery( { page: 2, search: 'lead', status: '' } ) ).toBe( '?page=2&search=lead' );
		expect( buildQuery( { status: undefined } ) ).toBe( '' );
	} );

	it( 'renders the quiet Alkamy branded footer with version', () => {
		render( <PluginFooter version="1.2.1" /> );
		expect( screen.getByRole( 'img', { name: 'Alkamy' } ) ).toBeTruthy();
		expect( screen.getByText( 'Custom Types' ) ).toBeTruthy();
		expect( screen.getByText( 'v1.2.1' ) ).toBeTruthy();
	} );

	it( 'renders status badge with humanized Title Case label and supports custom label', () => {
		const { container } = render(
			<>
				<StatusBadge status="active" />
				<StatusBadge status="draft" label="Not created" />
			</>
		);
		expect( container.querySelector( '.alkamy-ct-badge--success' )?.textContent ).toBe( 'Active' );
		expect( container.querySelector( '.alkamy-ct-badge--warning' )?.textContent ).toBe( 'Not created' );
	} );

	it( 'renders LiveFormPreview with visible fields and omits hidden fields', () => {
		render(
			<LiveFormPreview
				form={ { title: 'Demo Enquiry', settings: { submit_label: 'Send Now' } } }
				fields={ [
					{
						name: 'full_name',
						label: 'Full Name',
						type: 'text',
						placeholder: 'Jane Doe',
						instructions: '',
						required: true,
						width: 'half',
						hidden: false,
						source: 'inline',
						sourceLabel: 'Form Field',
					},
					{
						name: 'secret_note',
						label: 'Hidden Note',
						type: 'text',
						placeholder: '',
						instructions: '',
						required: false,
						width: 'full',
						hidden: true,
						source: 'inline',
						sourceLabel: 'Form Field',
					},
				] }
			/>
		);
		expect( screen.getByText( 'Demo Enquiry' ) ).toBeTruthy();
		expect( screen.getByLabelText( /Full Name/ ) ).toBeTruthy();
		expect( screen.queryByText( 'Hidden Note' ) ).toBeNull();
		expect( screen.getByRole( 'button', { name: 'Send Now' } ) ).toBeTruthy();
	} );
} );
