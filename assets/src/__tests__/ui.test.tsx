import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { buildQuery } from '../api';
import { PluginFooter } from '../components/PluginFooter';
import { StatusBadge } from '../components/SelectField';

describe( 'Alkamy Custom Types UI helpers', () => {
	it( 'builds clean query strings ignoring empty values', () => {
		expect( buildQuery( { page: 2, search: 'lead', status: '' } ) ).toBe( '?page=2&search=lead' );
		expect( buildQuery( { status: undefined } ) ).toBe( '' );
	} );

	it( 'renders the quiet Alkamy branded footer with version', () => {
		render( <PluginFooter version="1.0.0" /> );
		expect( screen.getByRole( 'img', { name: 'Alkamy' } ) ).toBeTruthy();
		expect( screen.getByText( 'Custom Types' ) ).toBeTruthy();
		expect( screen.getByText( 'v1.0.0' ) ).toBeTruthy();
	} );

	it( 'renders status badge with semantic class', () => {
		const { container } = render( <StatusBadge status="active" /> );
		expect( container.querySelector( '.alkamy-ct-badge--success' )?.textContent ).toBe( 'active' );
	} );
} );
