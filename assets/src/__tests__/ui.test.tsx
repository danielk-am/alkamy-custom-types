import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { buildQuery } from '../api';
import { PluginFooter } from '../components/PluginFooter';
import { StatusBadge } from '../components/SelectField';
import { InlineEditCell } from '../components/InlineEditCell';
import { LiveFormPreview } from '../screens/FormEditorScreen';

describe( 'Alkamy Custom Types UI helpers', () => {
	it( 'builds clean query strings ignoring empty values', () => {
		expect( buildQuery( { page: 2, search: 'lead', status: '' } ) ).toBe( '?page=2&search=lead' );
		expect( buildQuery( { status: undefined } ) ).toBe( '' );
	} );

	it( 'renders the quiet Alkamy branded footer with version', () => {
		render( <PluginFooter version="1.3.0" /> );
		expect( screen.getByRole( 'img', { name: 'Alkamy' } ) ).toBeTruthy();
		expect( screen.getByText( 'Custom Types' ) ).toBeTruthy();
		expect( screen.getByText( 'v1.3.0' ) ).toBeTruthy();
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

	it( 'supports inline editing text cells when enabled and calls onSave on commit', async () => {
		const onSave = vi.fn().mockResolvedValue( undefined );
		render(
			<InlineEditCell
				enabled
				kind="text"
				label="Client"
				value="Acme Pte Ltd"
				display={ <span>Acme Pte Ltd</span> }
				onSave={ onSave }
			/>
		);

		fireEvent.click( screen.getByRole( 'button', { name: 'Edit Client' } ) );
		const input = screen.getByRole( 'textbox', { name: 'Client' } );
		fireEvent.change( input, { target: { value: 'Marina Bay Group' } } );
		fireEvent.keyDown( input, { key: 'Enter' } );

		await waitFor( () => {
			expect( onSave ).toHaveBeenCalledWith( 'Marina Bay Group' );
		} );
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
