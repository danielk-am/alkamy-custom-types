import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Modal, Notice, TextControl, ToggleControl } from '@wordpress/components';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, SavedViewItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField } from '../components/SelectField';

const EMPTY_VIEW: Partial<SavedViewItem> = {
	slug: '',
	title: '',
	target_kind: 'post_type',
	target_slug: 'post',
	is_default: 0,
	layout_type: 'table',
	columns: [ 'title', 'status' ],
};

export function ViewsScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<SavedViewItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<SavedViewItem> | null>( null );
	const [ colsText, setColsText ] = useState( 'title, status' );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'target', 'layout_type', 'columns', 'is_default' ],
		titleField: 'title',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: view.page ?? 1, per_page: view.perPage ?? 20, search: view.search ?? '' } );
			const res = await apiGet<ListResponse<SavedViewItem>>( `/views${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load DataViews.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<SavedViewItem>[]>(
		() => [
			{ id: 'title', label: __( 'DataView Preset', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'target',
				label: __( 'Target', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ `${ item.target_kind }:${ item.target_slug }` }</code>,
			},
			{
				id: 'layout_type',
				label: __( 'Layout', 'alkamy-custom-types' ),
				render: ( { item } ) => item.layout_type,
			},
			{
				id: 'columns',
				label: __( 'Visible Columns', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.columns ?? [] ).join( ', ' ) || '—',
			},
			{
				id: 'is_default',
				label: __( 'Default', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.is_default ? __( 'Default', 'alkamy-custom-types' ) : '—' ),
			},
		],
		[]
	);

	const actions = useMemo(
		() => [
			{
				id: 'open',
				label: __( 'Launch DataView', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: SavedViewItem[] ) => {
					const r = rows[ 0 ];
					if ( r ) {
						window.location.href = `${ boot.recordsUrl }&kind=${ encodeURIComponent( r.target_kind ) }&target=${ encodeURIComponent( r.target_slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit Preset', 'alkamy-custom-types' ),
				callback: ( rows: SavedViewItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( { ...rows[ 0 ] } );
						setColsText( ( rows[ 0 ].columns ?? [] ).join( ', ' ) );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: SavedViewItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/views/${ r.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted DataView preset.', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ boot.recordsUrl, load ]
	);

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			const payload = {
				...editing,
				columns: colsText.split( ',' ).map( ( s ) => s.trim() ).filter( Boolean ),
			};
			if ( editing.id ) {
				await apiPut( `/views/${ editing.id }`, payload );
			} else {
				await apiPost( '/views', payload );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'DataView preset saved.', 'alkamy-custom-types' ) } );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save DataView preset.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'DataViews', 'alkamy-custom-types' ) }
				subTitle={ __( 'Create saved column presets, layouts, and filter configurations for any Post Type or HPOS Custom Table.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'presets', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button
						variant="primary"
						size="compact"
						onClick={ () => {
							setEditing( { ...EMPTY_VIEW } );
							setColsText( 'title, status' );
						} }
					>
						{ __( 'New DataView', 'alkamy-custom-types' ) }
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
					title={ editing.id ? __( 'Edit DataView Preset', 'alkamy-custom-types' ) : __( 'New DataView Preset', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="medium"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Preset Title', 'alkamy-custom-types' ) }
							value={ editing.title ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
									: editing.slug ?? '';
								setEditing( { ...editing, title: val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Slug', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
						/>
						<SelectField
							label={ __( 'Target Kind', 'alkamy-custom-types' ) }
							value={ editing.target_kind ?? 'post_type' }
							options={ [
								{ key: 'post_type', name: 'Post Type (CPT / Core)' },
								{ key: 'custom_table', name: 'HPOS Custom Table' },
							] }
							onChange={ ( val ) => setEditing( { ...editing, target_kind: val as 'post_type' | 'custom_table' } ) }
						/>
						<TextControl
							label={ __( 'Target Slug (e.g. portfolio, leads, post)', 'alkamy-custom-types' ) }
							value={ editing.target_slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, target_slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
						/>
						<SelectField
							label={ __( 'Default Layout', 'alkamy-custom-types' ) }
							value={ editing.layout_type ?? 'table' }
							options={ [
								{ key: 'table', name: 'Table' },
								{ key: 'grid', name: 'Grid' },
								{ key: 'list', name: 'List' },
							] }
							onChange={ ( val ) => setEditing( { ...editing, layout_type: val as 'table' | 'grid' | 'list' } ) }
						/>
						<ToggleControl
							label={ __( 'Set as default view for this target', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.is_default ) }
							onChange={ ( v ) => setEditing( { ...editing, is_default: v ? 1 : 0 } ) }
						/>
						<div className="alkamy-ct-form-grid--full">
							<TextControl
								label={ __( 'Visible Column Keys (comma-separated)', 'alkamy-custom-types' ) }
								value={ colsText }
								onChange={ setColsText }
							/>
						</div>
					</div>
					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save DataView', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
