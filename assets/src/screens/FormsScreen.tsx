import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Modal, Notice, TextControl, TextareaControl, ToggleControl } from '@wordpress/components';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, EntryItem, FormItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge } from '../components/SelectField';

const EMPTY_FORM: Partial<FormItem> = {
	slug: '',
	title: '',
	description: '',
	status: 'active',
	action_type: 'entry',
	target_slug: '',
	field_group_ids: [],
	restrictions: { access: 'everyone', rate_limit_per_hour: 30, entry_limit: 0 },
	notifications: { enabled: false, to: '', subject: 'New submission: {form_title}' },
	settings: { submit_label: 'Submit', success_message: 'Thank you! Your submission has been received.', default_post_status: 'draft' },
};

export function FormsScreen( { boot }: { boot: BootConfig } ) {
	const [ tab, setTab ] = useState<'forms' | 'entries'>( 'forms' );
	const [ forms, setForms ] = useState<FormItem[]>( [] );
	const [ formsTotal, setFormsTotal ] = useState( 0 );
	const [ entries, setEntries ] = useState<EntryItem[]>( [] );
	const [ entriesTotal, setEntriesTotal ] = useState( 0 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<FormItem> | null>( null );
	const [ inspecting, setInspecting ] = useState<EntryItem | null>( null );
	const [ fgIdsText, setFgIdsText ] = useState( '' );
	const [ saving, setSaving ] = useState( false );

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

	const formFields = useMemo<Field<FormItem>[]>(
		() => [
			{ id: 'title', label: __( 'Form', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'shortcode',
				label: __( 'Shortcode', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ `[alkamy_form slug="${ item.slug }"]` }</code>,
			},
			{
				id: 'action_type',
				label: __( 'Action', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.target_slug ? `${ item.action_type } -> ${ item.target_slug }` : item.action_type ),
			},
			{
				id: 'submission_count',
				label: __( 'Entries', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.submission_count }`,
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[]
	);

	const entryFields = useMemo<Field<EntryItem>[]>(
		() => [
			{ id: 'id', label: __( 'Entry', 'alkamy-custom-types' ), enableHiding: false, render: ( { item } ) => `#${ item.id }` },
			{ id: 'form_slug', label: __( 'Form', 'alkamy-custom-types' ), render: ( { item } ) => <code className="alkamy-ct-code">{ item.form_slug }</code> },
			{ id: 'status', label: __( 'Status', 'alkamy-custom-types' ), render: ( { item } ) => <StatusBadge status={ item.status } /> },
			{ id: 'object_ref', label: __( 'Created Object', 'alkamy-custom-types' ), render: ( { item } ) => ( item.object_type ? `${ item.object_type } #${ item.object_id }` : 'Entry only' ) },
			{ id: 'created_gmt', label: __( 'Submitted (UTC)', 'alkamy-custom-types' ) },
		],
		[]
	);

	const formActions = useMemo(
		() => [
			{
				id: 'edit',
				label: __( 'Edit Form', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: FormItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( JSON.parse( JSON.stringify( rows[ 0 ] ) ) );
						setFgIdsText( ( rows[ 0 ].field_group_ids ?? [] ).join( ', ' ) );
					}
				},
			},
			{
				id: 'copy-shortcode',
				label: __( 'Copy Shortcode', 'alkamy-custom-types' ),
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
				callback: async ( rows: FormItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/forms/${ r.id }` );
					}
					loadForms();
				},
			},
		],
		[ loadForms ]
	);

	const entryActions = useMemo(
		() => [
			{
				id: 'inspect',
				label: __( 'Inspect Payload', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: EntryItem[] ) => {
					if ( rows[ 0 ] ) {
						setInspecting( rows[ 0 ] );
					}
				},
			},
			{
				id: 'approve',
				label: __( 'Mark Approved', 'alkamy-custom-types' ),
				callback: async ( rows: EntryItem[] ) => {
					for ( const r of rows ) {
						await apiPut( `/entries/${ r.id }`, { status: 'approved' } );
					}
					loadEntries();
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: EntryItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/entries/${ r.id }` );
					}
					loadEntries();
				},
			},
		],
		[ loadEntries ]
	);

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			const payload = {
				...editing,
				field_group_ids: fgIdsText.split( ',' ).map( ( s ) => s.trim() ).filter( Boolean ),
			};
			if ( editing.id ) {
				await apiPut( `/forms/${ editing.id }`, payload );
			} else {
				await apiPost( '/forms', payload );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Frontend form saved.', 'alkamy-custom-types' ) } );
			await loadForms();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save form.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Frontend Forms', 'alkamy-custom-types' ) }
				subTitle={ __( 'Publish accessible Gutenberg & shortcode forms that create CPT posts, insert HPOS Custom Table rows, or collect entries.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ tab === 'forms' ? `${ formsTotal } forms` : `${ entriesTotal } entries` }</span> }
				actions={
					<Button
						variant="primary"
						size="compact"
						onClick={ () => {
							setEditing( JSON.parse( JSON.stringify( EMPTY_FORM ) ) );
							setFgIdsText( '' );
						} }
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
						paginationInfo={ { totalItems: formsTotal, totalPages: Math.max( 1, Math.ceil( formsTotal / 20 ) ) } }
						defaultLayouts={ { table: {}, list: {} } }
						isLoading={ loading }
						getItemId={ ( item ) => String( item.id ) }
					/>
				) : (
					<DataViews
						data={ entries }
						fields={ entryFields }
						view={ entriesView }
						onChangeView={ setEntriesView }
						actions={ entryActions }
						paginationInfo={ { totalItems: entriesTotal, totalPages: Math.max( 1, Math.ceil( entriesTotal / 20 ) ) } }
						defaultLayouts={ { table: {}, list: {} } }
						isLoading={ loading }
						getItemId={ ( item ) => String( item.id ) }
					/>
				) }
			</Page>

			{ editing && (
				<Modal
					title={ editing.id ? __( 'Edit Frontend Form', 'alkamy-custom-types' ) : __( 'New Frontend Form', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="large"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Form Title', 'alkamy-custom-types' ) }
							value={ editing.title ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' )
									: editing.slug ?? '';
								setEditing( { ...editing, title: val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Slug', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
						/>
						<SelectField
							label={ __( 'Submission Action', 'alkamy-custom-types' ) }
							value={ editing.action_type ?? 'entry' }
							options={ [
								{ key: 'entry', name: 'Store Entry Only' },
								{ key: 'create_post', name: 'Create CPT Post + Entry' },
								{ key: 'custom_table', name: 'Insert Custom Table Row + Entry' },
							] }
							onChange={ ( val ) => setEditing( { ...editing, action_type: val as FormItem['action_type'] } ) }
						/>
						<TextControl
							label={ __( 'Target CPT or Table Slug', 'alkamy-custom-types' ) }
							value={ editing.target_slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, target_slug: val } ) }
						/>
						<TextControl
							label={ __( 'Field Group Slugs or IDs (comma-separated)', 'alkamy-custom-types' ) }
							value={ fgIdsText }
							onChange={ setFgIdsText }
						/>
						<SelectField
							label={ __( 'Who Can Submit', 'alkamy-custom-types' ) }
							value={ editing.restrictions?.access ?? 'everyone' }
							options={ [
								{ key: 'everyone', name: 'Everyone (Public)' },
								{ key: 'logged_in', name: 'Logged-in Users Only' },
								{ key: 'roles', name: 'Specific Roles' },
							] }
							onChange={ ( val ) =>
								setEditing( {
									...editing,
									restrictions: { ...( editing.restrictions ?? {} ), access: val as 'everyone' | 'logged_in' | 'roles' },
								} )
							}
						/>
						<TextControl
							label={ __( 'Submit Button Label', 'alkamy-custom-types' ) }
							value={ editing.settings?.submit_label ?? 'Submit' }
							onChange={ ( val ) => setEditing( { ...editing, settings: { ...( editing.settings ?? {} ), submit_label: val } } ) }
						/>
						<TextControl
							label={ __( 'Success Message', 'alkamy-custom-types' ) }
							value={ editing.settings?.success_message ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, settings: { ...( editing.settings ?? {} ), success_message: val } } ) }
						/>
						<ToggleControl
							label={ __( 'Send Email Notification', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.notifications?.enabled ) }
							onChange={ ( v ) => setEditing( { ...editing, notifications: { ...( editing.notifications ?? {} ), enabled: v } } ) }
						/>
						<TextControl
							label={ __( 'Notification Recipient Email', 'alkamy-custom-types' ) }
							value={ editing.notifications?.to ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, notifications: { ...( editing.notifications ?? {} ), to: val } } ) }
						/>
						<div className="alkamy-ct-form-grid--full">
							<TextareaControl
								label={ __( 'Description', 'alkamy-custom-types' ) }
								value={ editing.description ?? '' }
								onChange={ ( val ) => setEditing( { ...editing, description: val } ) }
							/>
						</div>
					</div>
					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Form', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }

			{ inspecting && (
				<Modal
					title={ `${ __( 'Submission', 'alkamy-custom-types' ) } #${ inspecting.id }` }
					onRequestClose={ () => setInspecting( null ) }
					className="alkamy-ct-modal"
					size="medium"
				>
					<pre style={ { background: '#f6f7f7', padding: '12px', borderRadius: '6px', overflow: 'auto', fontSize: '12px' } }>
						{ JSON.stringify( inspecting.payload, null, 2 ) }
					</pre>
					<div className="alkamy-ct-modal-footer">
						<Button variant="primary" onClick={ () => setInspecting( null ) }>
							{ __( 'Close', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
