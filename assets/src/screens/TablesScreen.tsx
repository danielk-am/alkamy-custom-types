import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, apiPost, buildQuery, type ListResponse } from '../api';
import type { BootConfig, CustomTableItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { StatusBadge } from '../components/SelectField';

export function TablesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<CustomTableItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'table_name', 'col_count', 'row_count', 'provisioned', 'status' ],
		titleField: 'plural_label',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: view.page ?? 1, per_page: view.perPage ?? 20, search: view.search ?? '' } );
			const res = await apiGet<ListResponse<CustomTableItem>>( `/tables${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load custom tables.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<CustomTableItem>[]>(
		() => [
			{
				id: 'plural_label',
				label: __( 'Entity Table', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.tableEditor }&id=${ item.id }` } style={ { fontWeight: 600, textDecoration: 'none' } }>
						{ item.plural_label }
					</a>
				),
			},
			{
				id: 'table_name',
				label: __( 'MySQL Table', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.table_name }</code>,
			},
			{
				id: 'col_count',
				label: __( 'Columns', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.columns?.length ?? 0 }`,
			},
			{
				id: 'row_count',
				label: __( 'Rows', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.row_count ?? 0 }`,
			},
			{
				id: 'provisioned',
				label: __( 'DB Sync', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.provisioned ? 'active' : 'draft' } />,
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[ boot.urls.tableEditor ]
	);

	const actions = useMemo(
		() => [
			{
				id: 'browse',
				label: __( 'Open Records DataView', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( rows[ 0 ].slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit Schema', 'alkamy-custom-types' ),
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.tableEditor }&id=${ rows[ 0 ].id }`;
					}
				},
			},
			{
				id: 'provision',
				label: __( 'Sync DDL (dbDelta)', 'alkamy-custom-types' ),
				callback: async ( rows: CustomTableItem[] ) => {
					const r = rows[ 0 ];
					if ( ! r ) {
						return;
					}
					await apiPost( `/tables/${ r.slug }/provision` );
					setNotice( { status: 'success', message: `${ __( 'Provisioned table:', 'alkamy-custom-types' ) } ${ r.table_name }` } );
					load();
				},
			},
			{
				id: 'delete',
				label: __( 'Delete Definition', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: CustomTableItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/tables/${ r.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted table schema definition.', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ boot.recordsUrl, boot.urls.tableEditor, load ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Custom Tables', 'alkamy-custom-types' ) }
				subTitle={ __( 'Design HPOS-style custom InnoDB tables with typed indexed columns, instant REST APIs, and WPDS DataViews.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'tables', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.tableEditor }>
						{ __( 'New Custom Table', 'alkamy-custom-types' ) }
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
