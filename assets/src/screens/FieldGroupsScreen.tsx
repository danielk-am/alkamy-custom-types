import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import {
	Button,
	Modal,
	Notice,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { trash } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, FieldDefinition, FieldGroupItem, LocationRule } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge, type SelectOption } from '../components/SelectField';

const FIELD_TYPE_OPTIONS: SelectOption[] = [
	{ key: 'text', name: 'Text' },
	{ key: 'textarea', name: 'Textarea' },
	{ key: 'email', name: 'Email' },
	{ key: 'url', name: 'URL' },
	{ key: 'number', name: 'Number' },
	{ key: 'range', name: 'Range' },
	{ key: 'color', name: 'Color Picker' },
	{ key: 'toggle', name: 'Toggle (True/False)' },
	{ key: 'select', name: 'Select' },
	{ key: 'multi_select', name: 'Multi-Select' },
	{ key: 'radio', name: 'Radio' },
	{ key: 'checkbox', name: 'Checkboxes' },
	{ key: 'date', name: 'Date Picker' },
	{ key: 'datetime', name: 'Date & Time' },
	{ key: 'time', name: 'Time Picker' },
	{ key: 'wysiwyg', name: 'Rich Text (HTML)' },
	{ key: 'image', name: 'Image' },
	{ key: 'file', name: 'File' },
	{ key: 'gallery', name: 'Gallery' },
	{ key: 'link', name: 'Link (URL + Title)' },
	{ key: 'post_object', name: 'Post Object' },
	{ key: 'relationship', name: 'Bidirectional Relationship' },
	{ key: 'taxonomy_term', name: 'Taxonomy Term' },
	{ key: 'user', name: 'User' },
	{ key: 'group', name: 'Group (Nested)' },
	{ key: 'repeater', name: 'Repeater (Rows)' },
	{ key: 'flexible_content', name: 'Flexible Content' },
	{ key: 'code', name: 'Code / JSON' },
];

const EMPTY_GROUP: Partial<FieldGroupItem> = {
	slug: '',
	title: '',
	description: '',
	status: 'active',
	position: 'normal',
	priority: 'high',
	location_rules: [ { param: 'post_type', operator: '==', value: 'post' } ],
	fields: [
		{ name: 'subtitle', label: 'Subtitle', type: 'text', required: false, allow_in_bindings: true, show_in_dataview: true, show_in_rest: true },
	],
};

export function FieldGroupsScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<FieldGroupItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<FieldGroupItem> | null>( null );
	const [ saving, setSaving ] = useState( false );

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
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load field groups.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<FieldGroupItem>[]>(
		() => [
			{ id: 'title', label: __( 'Field Group', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'slug',
				label: __( 'Slug', 'alkamy-custom-types' ),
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
						.map( ( r ) => `${ r.param } ${ r.operator } ${ r.value }` )
						.join( ' · ' ) || '—',
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
		],
		[]
	);

	const actions = useMemo(
		() => [
			{
				id: 'edit',
				label: __( 'Edit Fields', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: FieldGroupItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( JSON.parse( JSON.stringify( rows[ 0 ] ) ) );
					}
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: FieldGroupItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/field-groups/${ r.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted field group.', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ load ]
	);

	const updateField = ( idx: number, patch: Partial<FieldDefinition> ) => {
		if ( ! editing ) {
			return;
		}
		const list = [ ...( editing.fields ?? [] ) ];
		list[ idx ] = { ...list[ idx ], ...patch };
		setEditing( { ...editing, fields: list } );
	};

	const updateRule = ( idx: number, patch: Partial<LocationRule> ) => {
		if ( ! editing ) {
			return;
		}
		const list = [ ...( editing.location_rules ?? [] ) ];
		list[ idx ] = { ...list[ idx ], ...patch };
		setEditing( { ...editing, location_rules: list } );
	};

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			if ( editing.id ) {
				await apiPut( `/field-groups/${ editing.id }`, editing as Record<string, unknown> );
			} else {
				await apiPost( '/field-groups', editing as Record<string, unknown> );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Field group saved.', 'alkamy-custom-types' ) } );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save field group.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Field Groups', 'alkamy-custom-types' ) }
				subTitle={ __( 'Design structured custom fields with Block Bindings, DataViews visibility, repeaters, and bidirectional relationships.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'groups', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button
						variant="primary"
						size="compact"
						onClick={ () => setEditing( JSON.parse( JSON.stringify( EMPTY_GROUP ) ) ) }
					>
						{ __( 'New Field Group', 'alkamy-custom-types' ) }
					</Button>
				}
			>
				{ notice && (
					<div className="alkamy-ct-notice-wrap">
						<Notice status={ notice.status } onRemove={ () => setNotice( null ) }>
							{ notice.message }
						</Notice>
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

			{ editing && (
				<Modal
					title={ editing.id ? __( 'Edit Field Group', 'alkamy-custom-types' ) : __( 'New Field Group', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="large"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Group Title', 'alkamy-custom-types' ) }
							value={ editing.title ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 64 )
									: editing.slug ?? '';
								setEditing( { ...editing, title: val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Slug', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
						/>
						<div className="alkamy-ct-form-grid--full">
							<TextareaControl
								label={ __( 'Description', 'alkamy-custom-types' ) }
								value={ editing.description ?? '' }
								onChange={ ( val ) => setEditing( { ...editing, description: val } ) }
							/>
						</div>
					</div>

					<hr className="alkamy-ct-section-divider" />
					<div style={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' } }>
						<strong style={ { fontSize: '13px' } }>{ __( 'Location Rules', 'alkamy-custom-types' ) }</strong>
						<Button
							variant="secondary"
							size="compact"
							onClick={ () =>
								setEditing( {
									...editing,
									location_rules: [
										...( editing.location_rules ?? [] ),
										{ param: 'post_type', operator: '==', value: 'post' },
									],
								} )
							}
						>
							{ __( 'Add rule', 'alkamy-custom-types' ) }
						</Button>
					</div>
					{ ( editing.location_rules ?? [] ).map( ( rule, idx ) => (
						<div key={ idx } className="alkamy-ct-builder-row">
							<SelectField
								label={ __( 'Target Kind', 'alkamy-custom-types' ) }
								value={ rule.param }
								options={ [
									{ key: 'post_type', name: 'Post Type' },
									{ key: 'options_page', name: 'Options Page' },
									{ key: 'taxonomy', name: 'Taxonomy' },
									{ key: 'custom_table', name: 'Custom Table' },
									{ key: 'user', name: 'User' },
								] }
								onChange={ ( val ) => updateRule( idx, { param: val as LocationRule['param'] } ) }
							/>
							<SelectField
								label={ __( 'Operator', 'alkamy-custom-types' ) }
								value={ rule.operator }
								options={ [
									{ key: '==', name: 'is equal to' },
									{ key: '!=', name: 'is not equal to' },
								] }
								onChange={ ( val ) => updateRule( idx, { operator: val as '==' | '!=' } ) }
							/>
							<TextControl
								label={ __( 'Target Slug (or "all")', 'alkamy-custom-types' ) }
								value={ rule.value }
								onChange={ ( val ) => updateRule( idx, { value: val } ) }
							/>
							<Button
								icon={ trash }
								size="small"
								isDestructive
								label={ __( 'Remove rule', 'alkamy-custom-types' ) }
								onClick={ () =>
									setEditing( {
										...editing,
										location_rules: ( editing.location_rules ?? [] ).filter( ( _, i ) => i !== idx ),
									} )
								}
							/>
						</div>
					) ) }

					<hr className="alkamy-ct-section-divider" />
					<div style={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' } }>
						<strong style={ { fontSize: '13px' } }>{ __( 'Fields', 'alkamy-custom-types' ) }</strong>
						<Button
							variant="secondary"
							size="compact"
							onClick={ () =>
								setEditing( {
									...editing,
									fields: [
										...( editing.fields ?? [] ),
										{ name: `field_${ ( editing.fields?.length ?? 0 ) + 1 }`, label: 'New Field', type: 'text', allow_in_bindings: true, show_in_dataview: true, show_in_rest: true },
									],
								} )
							}
						>
							{ __( 'Add field', 'alkamy-custom-types' ) }
						</Button>
					</div>
					{ ( editing.fields ?? [] ).map( ( field, idx ) => (
						<div key={ idx } className="alkamy-ct-builder-row">
							<TextControl
								label={ __( 'Label', 'alkamy-custom-types' ) }
								value={ field.label }
								onChange={ ( val ) => {
									const nextName = field.name.startsWith( 'field_' )
										? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
										: field.name;
									updateField( idx, { label: val, name: nextName || field.name } );
								} }
							/>
							<TextControl
								label={ __( 'Field Name (Meta Key)', 'alkamy-custom-types' ) }
								value={ field.name }
								onChange={ ( val ) => updateField( idx, { name: val.toLowerCase().replace( /[^a-z0-9_]/g, '' ) } ) }
							/>
							<SelectField
								label={ __( 'Type', 'alkamy-custom-types' ) }
								value={ field.type }
								options={ FIELD_TYPE_OPTIONS }
								onChange={ ( val ) => updateField( idx, { type: val } ) }
							/>
							<Button
								icon={ trash }
								size="small"
								isDestructive
								label={ __( 'Remove field', 'alkamy-custom-types' ) }
								onClick={ () =>
									setEditing( {
										...editing,
										fields: ( editing.fields ?? [] ).filter( ( _, i ) => i !== idx ),
									} )
								}
							/>
							<div className="alkamy-ct-builder-subrow">
								<ToggleControl
									label={ __( 'Required', 'alkamy-custom-types' ) }
									checked={ Boolean( field.required ) }
									onChange={ ( v ) => updateField( idx, { required: v } ) }
								/>
								<ToggleControl
									label={ __( 'Block Bindings', 'alkamy-custom-types' ) }
									checked={ Boolean( field.allow_in_bindings ) }
									onChange={ ( v ) => updateField( idx, { allow_in_bindings: v } ) }
								/>
								<ToggleControl
									label={ __( 'Show in DataView', 'alkamy-custom-types' ) }
									checked={ field.show_in_dataview !== false }
									onChange={ ( v ) => updateField( idx, { show_in_dataview: v } ) }
								/>
								{ field.type === 'relationship' && (
									<ToggleControl
										label={ __( 'Bidirectional', 'alkamy-custom-types' ) }
										checked={ Boolean( field.bidirectional ) }
										onChange={ ( v ) => updateField( idx, { bidirectional: v } ) }
									/>
								) }
								{ [ 'select', 'multi_select', 'radio', 'checkbox' ].includes( field.type ) && (
									<TextControl
										label={ __( 'Choices (comma-separated)', 'alkamy-custom-types' ) }
										value={ Object.values( field.choices ?? {} ).join( ', ' ) }
										onChange={ ( raw ) => {
											const map: Record<string, string> = {};
											raw.split( ',' ).map( ( s ) => s.trim() ).filter( Boolean ).forEach( ( c ) => {
												map[ c.toLowerCase().replace( /\s+/g, '_' ) ] = c;
											} );
											updateField( idx, { choices: map } );
										} }
									/>
								) }
							</div>
						</div>
					) ) }

					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Field Group', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
