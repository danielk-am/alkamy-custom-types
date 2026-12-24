import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, buildQuery, type ListResponse } from '../api';
import type { BootConfig, TaxonomyItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, StatusBadge } from '../components/SelectField';

export function TaxonomiesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<TaxonomyItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<TaxonomyItem[] | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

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
			const qs = buildQuery( { page: view.page ?? 1, per_page: view.perPage ?? 20, search: view.search ?? '' } );
			const res = await apiGet<ListResponse<TaxonomyItem>>( `/taxonomies${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load taxonomies.', 'alkamy-custom-types' ) } );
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
				await apiDelete( `/taxonomies/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDelete.length === 1
						? __( 'Taxonomy deleted.', 'alkamy-custom-types' )
						: `${ pendingDelete.length } ${ __( 'taxonomies deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDelete( null );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete taxonomy.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const fields = useMemo<Field<TaxonomyItem>[]>(
		() => [
			{
				id: 'plural_label',
				label: __( 'Taxonomy', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.taxonomyEditor }&id=${ item.id }` } className="alkamy-ct-row-title-link">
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
				id: 'object_types',
				label: __( 'Post Types', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.object_types ?? [] ).join( ', ' ),
			},
			{
				id: 'hierarchical',
				label: __( 'Style', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.hierarchical ? __( 'Categories', 'alkamy-custom-types' ) : __( 'Tags', 'alkamy-custom-types' ) ),
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[ boot.urls.taxonomyEditor ]
	);

	const actions = useMemo(
		() => [
			{
				id: 'edit',
				label: __( 'Edit', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: TaxonomyItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.taxonomyEditor }&id=${ rows[ 0 ].id }`;
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: ( rows: TaxonomyItem[] ) => {
					if ( rows.length ) {
						setPendingDelete( rows );
					}
				},
			},
		],
		[ boot.urls.taxonomyEditor ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Taxonomies', 'alkamy-custom-types' ) }
				subTitle={ __( 'Group and organize content with custom categories and tags.', 'alkamy-custom-types' ) }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.taxonomyEditor }>
						{ __( 'New Taxonomy', 'alkamy-custom-types' ) }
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
							<p>{ __( 'No custom taxonomies yet. Create one to group posts with custom categories or tags.', 'alkamy-custom-types' ) }</p>
							<Button variant="secondary" size="compact" href={ boot.urls.taxonomyEditor }>
								{ __( 'New Taxonomy', 'alkamy-custom-types' ) }
							</Button>
						</div>
					}
				/>
			</Page>
			<PluginFooter version={ boot.version } />
			{ pendingDelete && (
				<ConfirmDeleteModal
					title={ __( 'Delete Taxonomy', 'alkamy-custom-types' ) }
					message={
						pendingDelete.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDelete[ 0 ].plural_label }”? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDelete.length } ${ __( 'taxonomies? This cannot be undone.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDelete }
					onCancel={ () => setPendingDelete( null ) }
				/>
			) }
		</div>
	);
}
