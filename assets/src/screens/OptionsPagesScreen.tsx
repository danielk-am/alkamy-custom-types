import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Modal, Notice, TextControl } from '@wordpress/components';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, OptionsPageItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge } from '../components/SelectField';

const EMPTY_OPT: Partial<OptionsPageItem> = {
	slug: '',
	page_title: '',
	menu_title: '',
	parent_slug: 'alkamy-custom-types',
	capability: 'manage_options',
	menu_icon: 'dashicons-admin-generic',
	menu_position: 80,
	status: 'active',
};

export function OptionsPagesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<OptionsPageItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<OptionsPageItem> | null>( null );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'slug', 'parent_slug', 'capability', 'status' ],
		titleField: 'page_title',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: view.page ?? 1, per_page: view.perPage ?? 20, search: view.search ?? '' } );
			const res = await apiGet<ListResponse<OptionsPageItem>>( `/options-pages${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load options pages.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<OptionsPageItem>[]>(
		() => [
			{ id: 'page_title', label: __( 'Options Page', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'slug',
				label: __( 'Slug', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.slug }</code>,
			},
			{
				id: 'parent_slug',
				label: __( 'Parent Menu', 'alkamy-custom-types' ),
				render: ( { item } ) => item.parent_slug || __( 'Top-level', 'alkamy-custom-types' ),
			},
			{
				id: 'capability',
				label: __( 'Capability', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.capability }</code>,
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[]
	);

	const actions = useMemo(
		() => [
			{
				id: 'open',
				label: __( 'Open Settings Screen', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: OptionsPageItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.adminUrl }?page=alkamy-options-${ encodeURIComponent( rows[ 0 ].slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit Definition', 'alkamy-custom-types' ),
				callback: ( rows: OptionsPageItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( { ...rows[ 0 ] } );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: OptionsPageItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/options-pages/${ r.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted options page.', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ boot.adminUrl, load ]
	);

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			if ( editing.id ) {
				await apiPut( `/options-pages/${ editing.id }`, editing as Record<string, unknown> );
			} else {
				await apiPost( '/options-pages', editing as Record<string, unknown> );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Options page saved.', 'alkamy-custom-types' ) } );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save options page.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Options Pages', 'alkamy-custom-types' ) }
				subTitle={ __( 'Register global site-wide WPDS settings screens powered by Field Groups and Block Bindings.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'pages', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button variant="primary" size="compact" onClick={ () => setEditing( { ...EMPTY_OPT } ) }>
						{ __( 'New Options Page', 'alkamy-custom-types' ) }
					</Button>
				}
			>
				{ notice && (
					<div className="alkamy-ct-notice-wrap">
						<Notice status={ notice.status } onRemove={ () => setNotice( null ) }>
							{ notice.message }
						</Notice>
					</div>
				) }
				<DataViews
					data={ items }
					fields={ fields }
					view={ view }
					onChangeView={ setView }
					actions={ actions }
					paginationInfo={ { totalItems: total, totalPages } }
					defaultLayouts={ { table: {}, list: {} } }
					isLoading={ loading }
					getItemId={ ( item ) => String( item.id ) }
				/>
			</Page>

			{ editing && (
				<Modal
					title={ editing.id ? __( 'Edit Options Page', 'alkamy-custom-types' ) : __( 'New Options Page', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="medium"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Page Title', 'alkamy-custom-types' ) }
							value={ editing.page_title ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' )
									: editing.slug ?? '';
								setEditing( { ...editing, page_title: val, menu_title: editing.menu_title || val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Menu Title', 'alkamy-custom-types' ) }
							value={ editing.menu_title ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, menu_title: val } ) }
						/>
						<TextControl
							label={ __( 'Slug', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
						/>
						<TextControl
							label={ __( 'Parent Menu Slug (blank for top-level)', 'alkamy-custom-types' ) }
							value={ editing.parent_slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, parent_slug: val } ) }
						/>
						<TextControl
							label={ __( 'Required Capability', 'alkamy-custom-types' ) }
							value={ editing.capability ?? 'manage_options' }
							onChange={ ( val ) => setEditing( { ...editing, capability: val } ) }
						/>
						<SelectField
							label={ __( 'Status', 'alkamy-custom-types' ) }
							value={ editing.status ?? 'active' }
							options={ [
								{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
								{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
							] }
							onChange={ ( val ) => setEditing( { ...editing, status: val as 'active' | 'paused' } ) }
						/>
					</div>
					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Options Page', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
