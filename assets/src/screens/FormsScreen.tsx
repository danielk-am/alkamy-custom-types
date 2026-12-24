import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Modal, Notice } from '@wordpress/components';
import { apiDelete, apiGet, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, EntryItem, FormItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, StatusBadge } from '../components/SelectField';

function getInitialTab(): 'forms' | 'entries' {
	if ( typeof window === 'undefined' ) {
		return 'forms';
	}
	const params = new URLSearchParams( window.location.search );
	const t = params.get( 'tab' );
	return t === 'submissions' || t === 'entries' ? 'entries' : 'forms';
}

function formatFormAction( item: FormItem ): string {
	if ( item.action_type === 'create_post' ) {
		return item.target_slug
			? `${ __( 'Create post', 'alkamy-custom-types' ) } (${ item.target_slug })`
			: __( 'Create post', 'alkamy-custom-types' );
	}
	if ( item.action_type === 'custom_table' ) {
		return item.target_slug
			? `${ __( 'Add table record', 'alkamy-custom-types' ) } (${ item.target_slug })`
			: __( 'Add table record', 'alkamy-custom-types' );
	}
	return __( 'Save submission', 'alkamy-custom-types' );
}

function formatCreatedRecord( item: EntryItem ): string {
	if ( ! item.object_type || ! item.object_id ) {
		return __( 'Submission only', 'alkamy-custom-types' );
	}
	if ( item.object_type === 'post' ) {
		return `${ __( 'Post', 'alkamy-custom-types' ) } #${ item.object_id }`;
	}
	if ( item.object_type === 'custom_table' ) {
		const target = typeof item.meta?.target_slug === 'string' && item.meta.target_slug ? ` (${ item.meta.target_slug })` : '';
		return `${ __( 'Table record', 'alkamy-custom-types' ) } #${ item.object_id }${ target }`;
	}
	return `#${ item.object_id }`;
}

export function FormsScreen( { boot }: { boot: BootConfig } ) {
	const [ tab, setTab ] = useState<'forms' | 'entries'>( getInitialTab );
	const [ forms, setForms ] = useState<FormItem[]>( [] );
	const [ formsTotal, setFormsTotal ] = useState( 0 );
	const [ formsTotalPages, setFormsTotalPages ] = useState( 1 );
	const [ entries, setEntries ] = useState<EntryItem[]>( [] );
	const [ entriesTotal, setEntriesTotal ] = useState( 0 );
	const [ entriesTotalPages, setEntriesTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDeleteForms, setPendingDeleteForms ] = useState<FormItem[] | null>( null );
	const [ pendingDeleteEntries, setPendingDeleteEntries ] = useState<EntryItem[] | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ inspecting, setInspecting ] = useState<EntryItem | null>( null );

	const [ formsView, setFormsView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'shortcode', 'action_type', 'submission_count', 'status' ],
		titleField: 'title',
	} );

	const [ entriesView, setEntriesView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'form_slug', 'status', 'object_ref', 'created_gmt' ],
		titleField: 'id',
	} );

	const loadForms = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: formsView.page ?? 1, per_page: formsView.perPage ?? 20, search: formsView.search ?? '' } );
			const res = await apiGet<ListResponse<FormItem>>( `/forms${ qs }` );
			setForms( res.items );
			setFormsTotal( res.total );
			setFormsTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load forms.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ formsView ] );

	const loadEntries = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: entriesView.page ?? 1, per_page: entriesView.perPage ?? 20, search: entriesView.search ?? '' } );
			const res = await apiGet<ListResponse<EntryItem>>( `/entries${ qs }` );
			setEntries( res.items );
			setEntriesTotal( res.total );
			setEntriesTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load submissions.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ entriesView ] );

	useEffect( () => {
		if ( tab === 'forms' ) {
			loadForms();
		} else {
			loadEntries();
		}
	}, [ tab, loadForms, loadEntries ] );

	const confirmDeleteForms = async () => {
		if ( ! pendingDeleteForms?.length ) {
			return;
		}
		setDeleting( true );
		try {
			for ( const r of pendingDeleteForms ) {
				await apiDelete( `/forms/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDeleteForms.length === 1
						? __( 'Form deleted.', 'alkamy-custom-types' )
						: `${ pendingDeleteForms.length } ${ __( 'forms deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDeleteForms( null );
			await loadForms();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete form.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const confirmDeleteEntries = async () => {
		if ( ! pendingDeleteEntries?.length ) {
			return;
		}
		setDeleting( true );
		try {
			for ( const r of pendingDeleteEntries ) {
				await apiDelete( `/entries/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDeleteEntries.length === 1
						? __( 'Submission deleted.', 'alkamy-custom-types' )
						: `${ pendingDeleteEntries.length } ${ __( 'submissions deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDeleteEntries( null );
			await loadEntries();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete submission.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const formFields = useMemo<Field<FormItem>[]>(
		() => [
			{
				id: 'title',
				label: __( 'Form', 'alkamy-custom-types' ),
				enableHiding: false,
				render: ( { item } ) => (
					<a href={ `${ boot.urls.formEditor }&id=${ item.id }` } className="alkamy-ct-row-title-link">
						{ item.title }
					</a>
				),
			},
			{
				id: 'shortcode',
				label: __( 'Shortcode', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ `[alkamy_form slug="${ item.slug }"]` }</code>,
			},
			{
				id: 'action_type',
				label: __( 'On Submit', 'alkamy-custom-types' ),
				render: ( { item } ) => formatFormAction( item ),
			},
			{
				id: 'submission_count',
				label: __( 'Submissions', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.submission_count }`,
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[ boot.urls.formEditor ]
	);

	const entryFields = useMemo<Field<EntryItem>[]>(
		() => [
			{ id: 'id', label: __( 'Submission', 'alkamy-custom-types' ), enableHiding: false, render: ( { item } ) => `#${ item.id }` },
			{ id: 'form_slug', label: __( 'Form', 'alkamy-custom-types' ), render: ( { item } ) => <code className="alkamy-ct-code">{ item.form_slug }</code> },
			{ id: 'status', label: __( 'Status', 'alkamy-custom-types' ), render: ( { item } ) => <StatusBadge status={ item.status } /> },
			{
				id: 'object_ref',
				label: __( 'Saved To', 'alkamy-custom-types' ),
				render: ( { item } ) => formatCreatedRecord( item ),
			},
			{ id: 'created_gmt', label: __( 'Submitted (UTC)', 'alkamy-custom-types' ) },
		],
		[]
	);

	const formActions = useMemo(
		() => [
			{
				id: 'edit',
				label: __( 'Edit', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: FormItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.urls.formEditor }&id=${ rows[ 0 ].id }`;
					}
				},
			},
			{
				id: 'copy-shortcode',
				label: __( 'Copy shortcode', 'alkamy-custom-types' ),
				callback: ( rows: FormItem[] ) => {
					const r = rows[ 0 ];
					if ( r && navigator.clipboard ) {
						navigator.clipboard.writeText( `[alkamy_form slug="${ r.slug }"]` );
						setNotice( { status: 'success', message: __( 'Shortcode copied to clipboard.', 'alkamy-custom-types' ) } );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: ( rows: FormItem[] ) => {
					if ( rows.length ) {
						setPendingDeleteForms( rows );
					}
				},
			},
		],
		[ boot.urls.formEditor ]
	);

	const entryActions = useMemo(
		() => [
			{
				id: 'inspect',
				label: __( 'View submission', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: EntryItem[] ) => {
					if ( rows[ 0 ] ) {
						setInspecting( rows[ 0 ] );
					}
				},
			},
			{
				id: 'approve',
				label: __( 'Mark approved', 'alkamy-custom-types' ),
				callback: async ( rows: EntryItem[] ) => {
					try {
						for ( const r of rows ) {
							await apiPut( `/entries/${ r.id }`, { status: 'approved' } );
						}
						loadEntries();
					} catch ( err: unknown ) {
						setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not update submission.', 'alkamy-custom-types' ) } );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: ( rows: EntryItem[] ) => {
					if ( rows.length ) {
						setPendingDeleteEntries( rows );
					}
				},
			},
		],
		[ loadEntries ]
	);

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Forms', 'alkamy-custom-types' ) }
				subTitle={ __( 'Build and publish forms to collect submissions, create posts, or add records to custom tables.', 'alkamy-custom-types' ) }
				actions={
					<Button
						variant="primary"
						size="compact"
						href={ boot.urls.formEditor }
					>
						{ __( 'New Form', 'alkamy-custom-types' ) }
					</Button>
				}
			>
				<div className="alkamy-ct-tabs-bar" role="tablist">
					<button
						type="button"
						role="tab"
						aria-selected={ tab === 'forms' }
						className={ `alkamy-ct-tab-btn ${ tab === 'forms' ? 'is-active' : '' }` }
						onClick={ () => setTab( 'forms' ) }
					>
						{ __( 'Forms', 'alkamy-custom-types' ) }
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={ tab === 'entries' }
						className={ `alkamy-ct-tab-btn ${ tab === 'entries' ? 'is-active' : '' }` }
						onClick={ () => setTab( 'entries' ) }
					>
						{ __( 'Submissions', 'alkamy-custom-types' ) }
					</button>
				</div>

				{ notice && (
					<div className="alkamy-ct-notice-wrap">
						<Notice status={ notice.status } onRemove={ () => setNotice( null ) }>
							{ notice.message }
						</Notice>
					</div>
				) }

				{ tab === 'forms' ? (
					<DataViews
						data={ forms }
						fields={ formFields }
						view={ formsView }
						onChangeView={ setFormsView }
						actions={ formActions }
						paginationInfo={ { totalItems: formsTotal, totalPages: formsTotalPages } }
						defaultLayouts={ { table: {}, list: {} } }
						isLoading={ loading }
						getItemId={ ( item ) => String( item.id ) }
						empty={
							<div className="alkamy-ct-dataviews-empty">
								<p>{ __( 'No forms yet. Create one to collect visitor submissions or add records directly to your site.', 'alkamy-custom-types' ) }</p>
								<Button variant="secondary" size="compact" href={ boot.urls.formEditor }>
									{ __( 'New Form', 'alkamy-custom-types' ) }
								</Button>
							</div>
						}
					/>
				) : (
					<DataViews
						data={ entries }
						fields={ entryFields }
						view={ entriesView }
						onChangeView={ setEntriesView }
						actions={ entryActions }
						paginationInfo={ { totalItems: entriesTotal, totalPages: entriesTotalPages } }
						defaultLayouts={ { table: {}, list: {} } }
						isLoading={ loading }
						getItemId={ ( item ) => String( item.id ) }
						empty={
							<div className="alkamy-ct-dataviews-empty">
								<p>{ __( 'No submissions yet. Submissions will appear here as soon as visitors submit your forms.', 'alkamy-custom-types' ) }</p>
							</div>
						}
					/>
				) }
			</Page>

			{ inspecting && (
				<Modal
					title={ `${ __( 'Submission', 'alkamy-custom-types' ) } #${ inspecting.id }` }
					onRequestClose={ () => setInspecting( null ) }
					className="alkamy-ct-modal"
					size="medium"
				>
					<pre className="alkamy-ct-code alkamy-ct-code--block" style={ { margin: 0, maxHeight: '360px', overflow: 'auto' } }>
						{ JSON.stringify( inspecting.payload, null, 2 ) }
					</pre>
					<div className="alkamy-ct-modal-footer">
						<Button variant="primary" size="compact" onClick={ () => setInspecting( null ) }>
							{ __( 'Close', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			{ pendingDeleteForms && (
				<ConfirmDeleteModal
					title={ __( 'Delete Form', 'alkamy-custom-types' ) }
					message={
						pendingDeleteForms.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDeleteForms[ 0 ].title }”? ${ __( 'Existing submissions remain stored.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDeleteForms.length } ${ __( 'forms? Existing submissions remain stored.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDeleteForms }
					onCancel={ () => setPendingDeleteForms( null ) }
				/>
			) }
			{ pendingDeleteEntries && (
				<ConfirmDeleteModal
					title={ __( 'Delete Submission', 'alkamy-custom-types' ) }
					message={
						pendingDeleteEntries.length === 1
							? `${ __( 'Delete submission', 'alkamy-custom-types' ) } #${ pendingDeleteEntries[ 0 ].id }? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDeleteEntries.length } ${ __( 'submissions? This cannot be undone.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDeleteEntries }
					onCancel={ () => setPendingDeleteEntries( null ) }
				/>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
