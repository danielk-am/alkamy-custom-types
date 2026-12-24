import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, buildQuery, type ListResponse } from '../api';
import type { BootConfig, OptionsPageItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, StatusBadge } from '../components/SelectField';

export function OptionsPagesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<OptionsPageItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<OptionsPageItem[] | null>( null );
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
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load options pages.', 'alkamy-custom-types' ) } );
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
				await apiDelete( `/options-pages/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDelete.length === 1
						? __( 'Options page deleted.', 'alkamy-custom-types' )
						: `${ pendingDelete.length } ${ __( 'options pages deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDelete( null );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete options page.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const fields = useMemo<Field<OptionsPageItem>[]>(
		() => [
			{
				id: 'page_title',
				label: __( 'Options Page', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.optionsPageEditor }&id=${ item.id }` } className="alkamy-ct-row-title-link">
						{ item.page_title }
					</a>
				),
			},
			{
				id: 'slug',
				label: __( 'Page Key', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.slug }</code>,
			},
			{
				id: 'parent_slug',
				label: __( 'Parent Menu', 'alkamy-custom-types' ),
				render: ( { item } ) => item.parent_slug || __( 'Top-level', 'alkamy-custom-types' ),
			},
			{
				id: 'capability',
				label: __( 'Permission', 'alkamy-custom-types' ),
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
				label: __( 'Open page', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: OptionsPageItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.adminUrl }?page=alkamy-options-${ encodeURIComponent( rows[ 0 ].slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit', 'alkamy-custom-types' ),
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
				callback: ( rows: OptionsPageItem[] ) => {
					if ( rows.length ) {
						setPendingDelete( rows );
					}
				},
			},
		],
		[ boot.adminUrl, boot.urls.optionsPageEditor ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Options Pages', 'alkamy-custom-types' ) }
				subTitle={ __( 'Create custom settings pages in WordPress to manage site-wide options.', 'alkamy-custom-types' ) }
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
					empty={
						<div className="alkamy-ct-dataviews-empty">
							<p>{ __( 'No options pages yet. Create one to manage global brand details, contact info, or announcement settings.', 'alkamy-custom-types' ) }</p>
							<Button variant="secondary" size="compact" href={ boot.urls.optionsPageEditor }>
								{ __( 'New Options Page', 'alkamy-custom-types' ) }
							</Button>
						</div>
					}
				/>
			</Page>
			<PluginFooter version={ boot.version } />
			{ pendingDelete && (
				<ConfirmDeleteModal
					title={ __( 'Delete Options Page', 'alkamy-custom-types' ) }
					message={
						pendingDelete.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDelete[ 0 ].page_title }”? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDelete.length } ${ __( 'options pages? This cannot be undone.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDelete }
					onCancel={ () => setPendingDelete( null ) }
				/>
			) }
		</div>
	);
}
