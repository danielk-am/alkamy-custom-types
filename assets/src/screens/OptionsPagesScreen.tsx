import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, buildQuery, type ListResponse } from '../api';
import type { BootConfig, OptionsPageItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { StatusBadge } from '../components/SelectField';

export function OptionsPagesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<OptionsPageItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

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
			{
				id: 'page_title',
				label: __( 'Options Page', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.optionsPageEditor }&id=${ item.id }` } style={ { fontWeight: 600, textDecoration: 'none' } }>
						{ item.page_title }
					</a>
				),
			},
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
		[ boot.urls.optionsPageEditor ]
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
				label: __( 'Edit Configuration', 'alkamy-custom-types' ),
				callback: ( rows: OptionsPageItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.optionsPageEditor }&id=${ rows[ 0 ].id }`;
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
		[ boot.adminUrl, boot.urls.optionsPageEditor, load ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Options Pages', 'alkamy-custom-types' ) }
				subTitle={ __( 'Register global site-wide WPDS settings screens powered by Field Groups and Block Bindings.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'pages', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.optionsPageEditor }>
						{ __( 'New Options Page', 'alkamy-custom-types' ) }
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
