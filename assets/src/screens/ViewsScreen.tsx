import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, buildQuery, type ListResponse } from '../api';
import type { BootConfig, SavedViewItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal } from '../components/SelectField';

function formatViewSource( kind: string, slug: string ): string {
	const label =
		kind === 'custom_table'
			? __( 'Custom Table', 'alkamy-custom-types' )
			: __( 'Post Type', 'alkamy-custom-types' );
	return `${ label }: ${ slug }`;
}

function formatLayout( layout: string ): string {
	const map: Record<string, string> = {
		table: __( 'Table', 'alkamy-custom-types' ),
		grid: __( 'Grid', 'alkamy-custom-types' ),
		list: __( 'List', 'alkamy-custom-types' ),
	};
	return map[ layout ] ?? layout;
}

export function ViewsScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<SavedViewItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<SavedViewItem[] | null>( null );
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
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load admin views.', 'alkamy-custom-types' ) } );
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
				await apiDelete( `/views/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDelete.length === 1
						? __( 'Admin view deleted.', 'alkamy-custom-types' )
						: `${ pendingDelete.length } ${ __( 'admin views deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDelete( null );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete admin view.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const fields = useMemo<Field<SavedViewItem>[]>(
		() => [
			{
				id: 'title',
				label: __( 'Admin View', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.viewEditor }&id=${ item.id }` } className="alkamy-ct-row-title-link">
						{ item.title }
					</a>
				),
			},
			{
				id: 'target',
				label: __( 'Content Source', 'alkamy-custom-types' ),
				render: ( { item } ) => formatViewSource( item.target_kind, item.target_slug ),
			},
			{
				id: 'layout_type',
				label: __( 'Layout', 'alkamy-custom-types' ),
				render: ( { item } ) => formatLayout( item.layout_type ),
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
				label: __( 'Open view', 'alkamy-custom-types' ),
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
				label: __( 'Edit', 'alkamy-custom-types' ),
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
				callback: ( rows: SavedViewItem[] ) => {
					if ( rows.length ) {
						setPendingDelete( rows );
					}
				},
			},
		],
		[ boot.recordsUrl, boot.urls.viewEditor ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Admin Views', 'alkamy-custom-types' ) }
				subTitle={ __( 'Customize columns, layouts, and default views for your post types and custom tables.', 'alkamy-custom-types' ) }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.viewEditor }>
						{ __( 'New Admin View', 'alkamy-custom-types' ) }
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
							<p>{ __( 'No admin views yet. Create one to choose which columns and layout appear when browsing records.', 'alkamy-custom-types' ) }</p>
							<Button variant="secondary" size="compact" href={ boot.urls.viewEditor }>
								{ __( 'New Admin View', 'alkamy-custom-types' ) }
							</Button>
						</div>
					}
				/>
			</Page>
			<PluginFooter version={ boot.version } />
			{ pendingDelete && (
				<ConfirmDeleteModal
					title={ __( 'Delete Admin View', 'alkamy-custom-types' ) }
					message={
						pendingDelete.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDelete[ 0 ].title }”? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDelete.length } ${ __( 'admin views? This cannot be undone.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDelete }
					onCancel={ () => setPendingDelete( null ) }
				/>
			) }
		</div>
	);
}
