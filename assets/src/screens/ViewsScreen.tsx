import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, buildQuery, type ListResponse } from '../api';
import type { BootConfig, SavedViewItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';

export function ViewsScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<SavedViewItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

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
			{
				id: 'title',
				label: __( 'DataView Preset', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.viewEditor }&id=${ item.id }` } style={ { fontWeight: 600, textDecoration: 'none' } }>
						{ item.title }
					</a>
				),
			},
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
		[ boot.urls.viewEditor ]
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
						window.location.href = `${ boot.urls.viewEditor }&id=${ rows[ 0 ].id }`;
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
		[ boot.recordsUrl, boot.urls.viewEditor, load ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'DataViews', 'alkamy-custom-types' ) }
				subTitle={ __( 'Create saved column presets, layouts, and filter configurations for any Post Type or HPOS Custom Table.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'presets', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.viewEditor }>
						{ __( 'New DataView', 'alkamy-custom-types' ) }
					</Button>
				}
			>
				{ notice && (
					<div className="alkamy-ct-notice-wrap">
						<Notice status={ notice.status } onRemove={ () => setNotice( null ) }>{ notice.message }</Notice>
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
			<PluginFooter version={ boot.version } />
		</div>
	);
}
