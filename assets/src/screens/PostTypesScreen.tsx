import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, PostTypeItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { StatusBadge } from '../components/SelectField';

export function PostTypesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<PostTypeItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'slug', 'status', 'is_public', 'show_in_rest', 'has_archive' ],
		titleField: 'plural_label',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( {
				page: view.page ?? 1,
				per_page: view.perPage ?? 20,
				search: view.search ?? '',
				orderby: view.sort?.field ?? 'updated_gmt',
				order: view.sort?.direction?.toUpperCase() ?? 'DESC',
			} );
			const res = await apiGet<ListResponse<PostTypeItem>>( `/post-types${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load post types.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<PostTypeItem>[]>(
		() => [
			{
				id: 'plural_label',
				label: __( 'Post Type', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.postTypeEditor }&id=${ item.id }` } style={ { fontWeight: 600, textDecoration: 'none' } }>
						{ item.plural_label }
					</a>
				),
			},
			{
				id: 'slug',
				label: __( 'Key', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.slug }</code>,
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
			{
				id: 'is_public',
				label: __( 'Public', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.is_public ? __( 'Yes', 'alkamy-custom-types' ) : __( 'Private', 'alkamy-custom-types' ) ),
			},
			{
				id: 'show_in_rest',
				label: __( 'REST API', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.show_in_rest ? __( 'Enabled', 'alkamy-custom-types' ) : __( 'Off', 'alkamy-custom-types' ) ),
			},
			{
				id: 'has_archive',
				label: __( 'Archive', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.has_archive ? __( 'Yes', 'alkamy-custom-types' ) : __( 'No', 'alkamy-custom-types' ) ),
			},
		],
		[ boot.urls.postTypeEditor ]
	);

	const actions = useMemo(
		() => [
			{
				id: 'edit',
				label: __( 'Edit Post Type', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: PostTypeItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.postTypeEditor }&id=${ rows[ 0 ].id }`;
					}
				},
			},
			{
				id: 'open-dataview',
				label: __( 'Open Records DataView', 'alkamy-custom-types' ),
				callback: ( rows: PostTypeItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.recordsUrl }&kind=post_type&target=${ encodeURIComponent( rows[ 0 ].slug ) }`;
					}
				},
			},
			{
				id: 'toggle',
				label: __( 'Toggle Status', 'alkamy-custom-types' ),
				callback: async ( rows: PostTypeItem[] ) => {
					const row = rows[ 0 ];
					if ( ! row ) {
						return;
					}
					await apiPut( `/post-types/${ row.id }`, { status: row.status === 'active' ? 'paused' : 'active' } );
					load();
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: PostTypeItem[] ) => {
					for ( const row of rows ) {
						await apiDelete( `/post-types/${ row.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted selected post type(s).', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ boot.recordsUrl, boot.urls.postTypeEditor, load ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Post Types', 'alkamy-custom-types' ) }
				subTitle={ __( 'Register dynamic Custom Post Types with ACF-grade configuration, REST endpoints, and instant WPDS DataViews.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'total', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.postTypeEditor }>
						{ __( 'New Post Type', 'alkamy-custom-types' ) }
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
