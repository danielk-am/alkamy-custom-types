import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Notice } from '@wordpress/components';
import { apiDelete, apiGet, buildQuery, type ListResponse } from '../api';
import type { BootConfig, FieldGroupItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, StatusBadge } from '../components/SelectField';

function formatLocationRule( rule: { param: string; operator: string; value: string } ): string {
	const paramLabels: Record<string, string> = {
		post_type: __( 'Post Type', 'alkamy-custom-types' ),
		taxonomy: __( 'Taxonomy', 'alkamy-custom-types' ),
		options_page: __( 'Options Page', 'alkamy-custom-types' ),
		custom_table: __( 'Custom Table', 'alkamy-custom-types' ),
		user_role: __( 'User Role', 'alkamy-custom-types' ),
	};
	const param = paramLabels[ rule.param ] ?? rule.param;
	const op = rule.operator === '!=' ? __( 'is not', 'alkamy-custom-types' ) : __( 'is', 'alkamy-custom-types' );
	return `${ param } ${ op } ${ rule.value }`;
}

export function FieldGroupsScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<FieldGroupItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<FieldGroupItem[] | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'slug', 'field_count', 'locations', 'status' ],
		titleField: 'title',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: view.page ?? 1, per_page: view.perPage ?? 20, search: view.search ?? '' } );
			const res = await apiGet<ListResponse<FieldGroupItem>>( `/field-groups${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load field groups.', 'alkamy-custom-types' ) } );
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
				await apiDelete( `/field-groups/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDelete.length === 1
						? __( 'Field group deleted.', 'alkamy-custom-types' )
						: `${ pendingDelete.length } ${ __( 'field groups deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDelete( null );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete field group.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const fields = useMemo<Field<FieldGroupItem>[]>(
		() => [
			{
				id: 'title',
				label: __( 'Field Group', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.fieldGroupEditor }&id=${ item.id }` } className="alkamy-ct-row-title-link">
						{ item.title }
					</a>
				),
			},
			{
				id: 'slug',
				label: __( 'Key', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.slug }</code>,
			},
			{
				id: 'field_count',
				label: __( 'Fields', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.fields?.length ?? 0 }`,
			},
			{
				id: 'locations',
				label: __( 'Location Rules', 'alkamy-custom-types' ),
				render: ( { item } ) =>
					( item.location_rules ?? [] )
						.map( formatLocationRule )
						.join( ' · ' ) || '—',
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[ boot.urls.fieldGroupEditor ]
	);

	const actions = useMemo(
		() => [
			{
				id: 'edit',
				label: __( 'Edit', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: FieldGroupItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.fieldGroupEditor }&id=${ rows[ 0 ].id }`;
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: ( rows: FieldGroupItem[] ) => {
					if ( rows.length ) {
						setPendingDelete( rows );
					}
				},
			},
		],
		[ boot.urls.fieldGroupEditor ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Field Groups', 'alkamy-custom-types' ) }
				subTitle={ __( 'Create reusable sets of custom fields and choose where they appear.', 'alkamy-custom-types' ) }
				actions={
					<Button variant="primary" size="compact" href={ boot.urls.fieldGroupEditor }>
						{ __( 'New Field Group', 'alkamy-custom-types' ) }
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
							<p>{ __( 'No field groups yet. Create one to add custom fields to post types, taxonomies, or options pages.', 'alkamy-custom-types' ) }</p>
							<Button variant="secondary" size="compact" href={ boot.urls.fieldGroupEditor }>
								{ __( 'New Field Group', 'alkamy-custom-types' ) }
							</Button>
						</div>
					}
				/>
			</Page>
			<PluginFooter version={ boot.version } />
			{ pendingDelete && (
				<ConfirmDeleteModal
					title={ __( 'Delete Field Group', 'alkamy-custom-types' ) }
					message={
						pendingDelete.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDelete[ 0 ].title }”? ${ __( 'This removes the field group from Custom Types. Saved field values remain in the database.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDelete.length } ${ __( 'field groups? Saved field values remain in the database.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDelete }
					onCancel={ () => setPendingDelete( null ) }
				/>
			) }
		</div>
	);
}
