import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Modal, Notice, TextControl, TextareaControl, ToggleControl } from '@wordpress/components';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, TaxonomyItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge } from '../components/SelectField';

const EMPTY_TAX = {
	slug: '',
	singular_label: '',
	plural_label: '',
	description: '',
	status: 'active' as 'active' | 'paused',
	object_types: [ 'post' ],
	is_public: 1,
	show_in_rest: 1,
	hierarchical: 1,
	show_admin_column: 1,
	rewrite: { slug: '' },
};

export function TaxonomiesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<TaxonomyItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<TaxonomyItem> | null>( null );
	const [ objectTypesText, setObjectTypesText ] = useState( 'post' );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'slug', 'object_types', 'hierarchical', 'status' ],
		titleField: 'plural_label',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( {
				page: view.page ?? 1,
				per_page: view.perPage ?? 20,
				search: view.search ?? '',
			} );
			const res = await apiGet<ListResponse<TaxonomyItem>>( `/taxonomies${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load taxonomies.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<TaxonomyItem>[]>(
		() => [
			{ id: 'plural_label', label: __( 'Taxonomy', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'slug',
				label: __( 'Slug', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.slug }</code>,
			},
			{
				id: 'object_types',
				label: __( 'Post Types', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.object_types ?? [] ).join( ', ' ),
			},
			{
				id: 'hierarchical',
				label: __( 'Hierarchical', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.hierarchical ? __( 'Category-style', 'alkamy-custom-types' ) : __( 'Tag-style', 'alkamy-custom-types' ) ),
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
				id: 'edit',
				label: __( 'Edit', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: TaxonomyItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( { ...rows[ 0 ] } );
						setObjectTypesText( ( rows[ 0 ].object_types ?? [] ).join( ', ' ) );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: TaxonomyItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/taxonomies/${ r.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted taxonomy.', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ load ]
	);

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			const payload = {
				...editing,
				object_types: objectTypesText
					.split( ',' )
					.map( ( s ) => s.trim() )
					.filter( Boolean ),
			};
			if ( editing.id ) {
				await apiPut( `/taxonomies/${ editing.id }`, payload );
			} else {
				await apiPost( '/taxonomies', payload );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Taxonomy saved.', 'alkamy-custom-types' ) } );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save taxonomy.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Taxonomies', 'alkamy-custom-types' ) }
				subTitle={ __( 'Attach hierarchical or tag-style taxonomies to core or custom post types.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'total', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button
						variant="primary"
						size="compact"
						onClick={ () => {
							setEditing( { ...EMPTY_TAX } );
							setObjectTypesText( 'post' );
						} }
					>
						{ __( 'New Taxonomy', 'alkamy-custom-types' ) }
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
					title={ editing.id ? __( 'Edit Taxonomy', 'alkamy-custom-types' ) : __( 'New Taxonomy', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="medium"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Plural Label', 'alkamy-custom-types' ) }
							value={ editing.plural_label ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 32 )
									: editing.slug ?? '';
								setEditing( { ...editing, plural_label: val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Singular Label', 'alkamy-custom-types' ) }
							value={ editing.singular_label ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, singular_label: val } ) }
						/>
						<TextControl
							label={ __( 'Slug', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ).slice( 0, 32 ) } ) }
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
						<div className="alkamy-ct-form-grid--full">
							<TextControl
								label={ __( 'Bound Post Types (comma-separated slugs)', 'alkamy-custom-types' ) }
								value={ objectTypesText }
								onChange={ setObjectTypesText }
							/>
						</div>
						<div className="alkamy-ct-form-grid--full">
							<TextareaControl
								label={ __( 'Description', 'alkamy-custom-types' ) }
								value={ editing.description ?? '' }
								onChange={ ( val ) => setEditing( { ...editing, description: val } ) }
							/>
						</div>
						<ToggleControl
							label={ __( 'Hierarchical (Categories)', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.hierarchical ) }
							onChange={ ( v ) => setEditing( { ...editing, hierarchical: v ? 1 : 0 } ) }
						/>
						<ToggleControl
							label={ __( 'Show in REST API', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.show_in_rest ) }
							onChange={ ( v ) => setEditing( { ...editing, show_in_rest: v ? 1 : 0 } ) }
						/>
						<ToggleControl
							label={ __( 'Public', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.is_public ) }
							onChange={ ( v ) => setEditing( { ...editing, is_public: v ? 1 : 0 } ) }
						/>
						<ToggleControl
							label={ __( 'Show Admin Column', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.show_admin_column ) }
							onChange={ ( v ) => setEditing( { ...editing, show_admin_column: v ? 1 : 0 } ) }
						/>
					</div>
					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Taxonomy', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
