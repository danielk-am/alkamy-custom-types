import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, apiPost, buildQuery, type ListResponse } from '../api';
import type { BootConfig, CustomTableItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, StatusBadge } from '../components/SelectField';

export function TablesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<CustomTableItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<CustomTableItem[] | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'table_name', 'row_count', 'provisioned', 'status' ],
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
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load custom tables.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const confirmDelete = async () => {
		if ( ! pendingDelete?.length ) {
			return;
		}
		setDeleting( true );
		try {
			for ( const r of pendingDelete ) {
				await apiDelete( `/tables/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDelete.length === 1
						? __( 'Custom table removed.', 'alkamy-custom-types' )
						: `${ pendingDelete.length } ${ __( 'custom tables removed.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDelete( null );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not remove custom table.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const fields = useMemo<Field<CustomTableItem>[]>(
		() => [
			{
				id: 'plural_label',
				label: __( 'Custom Table', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.tableEditor }&id=${ item.id }` } className="alkamy-ct-row-title-link">
						{ item.plural_label }
					</a>
				),
			},
			{
				id: 'table_name',
				label: __( 'Database Table', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.table_name }</code>,
			},
			{
				id: 'col_count',
				label: __( 'Columns', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.columns?.length ?? 0 }`,
			},
			{
				id: 'row_count',
				label: __( 'Records', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.row_count ?? 0 }`,
			},
			{
				id: 'provisioned',
				label: __( 'Table Status', 'alkamy-custom-types' ),
				render: ( { item } ) => (
					<span>
						{ item.provisioned
							? __( 'Table ready', 'alkamy-custom-types' )
							: __( 'Not created', 'alkamy-custom-types' ) }
					</span>
				),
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
				label: __( 'View records', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( rows[ 0 ].slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit table', 'alkamy-custom-types' ),
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.tableEditor }&id=${ rows[ 0 ].id }`;
					}
				},
			},
			{
				id: 'provision',
				label: __( 'Update table', 'alkamy-custom-types' ),
				callback: async ( rows: CustomTableItem[] ) => {
					const r = rows[ 0 ];
					if ( ! r ) {
						return;
					}
					try {
						await apiPost( `/tables/${ r.slug }/provision` );
						setNotice( { status: 'success', message: `${ __( 'Database table updated:', 'alkamy-custom-types' ) } ${ r.table_name }` } );
						load();
					} catch ( err: unknown ) {
						setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not update database table.', 'alkamy-custom-types' ) } );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows.length ) {
						setPendingDelete( rows );
					}
				},
			},
		],
		[ boot.recordsUrl, boot.urls.tableEditor, load ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Custom Tables', 'alkamy-custom-types' ) }
				subTitle={ __( 'Create dedicated database tables to store structured records outside of WordPress posts.', 'alkamy-custom-types' ) }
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
					empty={
						<div className="alkamy-ct-dataviews-empty">
							<p>{ __( 'No custom tables yet. Create one to store high-volume records like leads, bookings, or orders in their own database table.', 'alkamy-custom-types' ) }</p>
							<Button variant="secondary" size="compact" href={ boot.urls.tableEditor }>
								{ __( 'New Custom Table', 'alkamy-custom-types' ) }
							</Button>
						</div>
					}
				/>
			</Page>
			<PluginFooter version={ boot.version } />
			{ pendingDelete && (
				<ConfirmDeleteModal
					title={ __( 'Delete Custom Table', 'alkamy-custom-types' ) }
					message={
						pendingDelete.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDelete[ 0 ].plural_label }”? ${ __( 'This removes the table configuration from Custom Types. Existing database rows are not deleted.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDelete.length } ${ __( 'custom tables? Existing database rows are not deleted.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDelete }
					onCancel={ () => setPendingDelete( null ) }
				/>
			) }
		</div>
	);
}
