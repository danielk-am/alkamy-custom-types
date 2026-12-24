import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import {
	Button,
	DropdownMenu,
	MenuGroup,
	MenuItem,
	Notice,
	Spinner,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { arrowDown, arrowUp, copy, moreVertical, trash } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type { BootConfig, EditorContextPayload, FieldDefinition, FieldGroupItem, LocationRule } from '../types';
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
	{ key: 'oembed', name: 'oEmbed' },
	{ key: 'link', name: 'Link (URL + Title)' },
	{ key: 'post_object', name: 'Post Object' },
	{ key: 'relationship', name: 'Bidirectional Relationship' },
	{ key: 'taxonomy_term', name: 'Taxonomy Term' },
	{ key: 'user', name: 'User' },
	{ key: 'group', name: 'Group (Nested Fields)' },
	{ key: 'repeater', name: 'Repeater (Rows)' },
	{ key: 'flexible_content', name: 'Flexible Content' },
	{ key: 'code', name: 'Code / JSON' },
];

type FieldTab = 'general' | 'validation' | 'presentation' | 'conditional';

const EMPTY_GROUP: Partial<FieldGroupItem> = {
	slug: '',
	title: '',
	description: '',
	status: 'active',
	position: 'normal',
	priority: 'high',
	location_rules: [ { param: 'post_type', operator: '==', value: 'post' } ],
	fields: [],
};

export function FieldGroupEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ group, setGroup ] = useState<Partial<FieldGroupItem>>( JSON.parse( JSON.stringify( EMPTY_GROUP ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ expandedIdx, setExpandedIdx ] = useState<number | null>( 0 );
	const [ fieldTab, setFieldTab ] = useState<FieldTab>( 'general' );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	useEffect( () => {
		let cancelled = false;
		async function load() {
			setLoading( true );
			try {
				const ctx = await apiGet<EditorContextPayload>( '/editor-context' );
				if ( cancelled ) {
					return;
				}
				setContext( ctx );
				if ( initialId > 0 ) {
					const existing = await apiGet<FieldGroupItem>( `/field-groups/${ initialId }` );
					if ( ! cancelled ) {
						setGroup( { ...EMPTY_GROUP, ...existing } );
						setExpandedIdx( existing.fields?.length ? 0 : null );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load field group.', 'alkamy-custom-types' ) } );
				}
			} finally {
				if ( ! cancelled ) {
					setLoading( false );
				}
			}
		}
		load();
		return () => {
			cancelled = true;
		};
	}, [ initialId ] );

	const fields = group.fields ?? [];

	const updateField = ( idx: number, patch: Partial<FieldDefinition> ) => {
		const next = [ ...fields ];
		next[ idx ] = { ...next[ idx ], ...patch };
		setGroup( { ...group, fields: next } );
	};

	const addField = () => {
		const num = fields.length + 1;
		const next: FieldDefinition = {
			name: `field_${ num }`,
			label: `Field ${ num }`,
			type: 'text',
			required: false,
			allow_in_bindings: true,
			show_in_dataview: true,
			show_in_rest: true,
			sub_fields: [],
			conditional_logic: [],
		};
		setGroup( { ...group, fields: [ ...fields, next ] } );
		setExpandedIdx( fields.length );
		setFieldTab( 'general' );
	};

	const duplicateField = ( idx: number ) => {
		const orig = fields[ idx ];
		if ( ! orig ) {
			return;
		}
		const clone: FieldDefinition = JSON.parse( JSON.stringify( orig ) );
		clone.name = `${ orig.name }_copy`;
		clone.label = `${ orig.label } (Copy)`;
		delete clone.key;
		const next = [ ...fields ];
		next.splice( idx + 1, 0, clone );
		setGroup( { ...group, fields: next } );
		setExpandedIdx( idx + 1 );
	};

	const moveField = ( idx: number, dir: -1 | 1 ) => {
		const target = idx + dir;
		if ( target < 0 || target >= fields.length ) {
			return;
		}
		const next = [ ...fields ];
		const tmp = next[ idx ];
		next[ idx ] = next[ target ];
		next[ target ] = tmp;
		setGroup( { ...group, fields: next } );
		setExpandedIdx( target );
	};

	const targetValueOptions = ( param: LocationRule['param'] ): SelectOption[] => {
		const base: SelectOption[] = [ { key: 'all', name: __( 'All', 'alkamy-custom-types' ) } ];
		if ( param === 'post_type' ) {
			return [ ...base, ...( context?.wp_post_types ?? [] ).map( ( pt ) => ( { key: pt.slug, name: `${ pt.label } (${ pt.slug })` } ) ) ];
		}
		if ( param === 'taxonomy' ) {
			return [ ...base, ...( context?.wp_taxonomies ?? [] ).map( ( tx ) => ( { key: tx.slug, name: `${ tx.label } (${ tx.slug })` } ) ) ];
		}
		if ( param === 'options_page' ) {
			return [ ...base, ...( context?.options_pages ?? [] ).map( ( op ) => ( { key: op.slug, name: `${ op.page_title } (${ op.slug })` } ) ) ];
		}
		if ( param === 'custom_table' ) {
			return [ ...base, ...( context?.tables ?? [] ).map( ( t ) => ( { key: t.slug, name: `${ t.plural_label } (${ t.slug })` } ) ) ];
		}
		return [ { key: 'all', name: __( 'All Users', 'alkamy-custom-types' ) } ];
	};

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			if ( itemId > 0 ) {
				const updated = await apiPut<FieldGroupItem>( `/field-groups/${ itemId }`, group as Record<string, unknown> );
				setGroup( updated );
				setNotice( { status: 'success', message: __( 'Field group saved.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<FieldGroupItem>( '/field-groups', group as Record<string, unknown> );
				setItemId( created.id );
				setGroup( created );
				window.history.replaceState( null, '', `${ boot.urls.fieldGroupEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Field group created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save field group.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const handleDelete = async () => {
		if ( itemId <= 0 ) {
			return;
		}
		await apiDelete( `/field-groups/${ itemId }` );
		window.location.href = boot.urls.fieldGroups;
	};

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.fieldGroups }>{ __( 'Field Groups', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ group.title || ( itemId > 0 ? __( 'Edit Field Group', 'alkamy-custom-types' ) : __( 'Add New Field Group', 'alkamy-custom-types' ) ) }</h1>
					</nav>
				}
				badges={
					<span style={ { display: 'inline-flex', gap: '6px', alignItems: 'center' } }>
						<StatusBadge status={ group.status ?? 'active' } />
						<span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ fields.length } ${ __( 'fields', 'alkamy-custom-types' ) }` }</span>
					</span>
				}
				subTitle={ __( 'Build reusable field schemas with ACF-style General, Validation, Presentation, and Conditional Logic tabs.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu icon={ moreVertical } label={ __( 'Field group actions', 'alkamy-custom-types' ) } toggleProps={ { size: 'compact' } }>
							{ ( { onClose } ) => (
								<>
									<MenuGroup>
										<MenuItem href={ boot.urls.fieldGroups }>{ __( 'All Field Groups', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); handleDelete(); } }>
												{ __( 'Delete Field Group', 'alkamy-custom-types' ) }
											</MenuItem>
										</MenuGroup>
									) }
								</>
							) }
						</DropdownMenu>
					</div>
				}
			>
				{ notice && (
					<div className="alkamy-ct-notice-wrap">
						<Notice status={ notice.status } onRemove={ () => setNotice( null ) }>{ notice.message }</Notice>
					</div>
				) }
				{ loading ? (
					<div className="alkamy-ct-content"><Spinner /></div>
				) : (
					<div className="alkamy-ct-workspace">
						<div className="alkamy-ct-workspace__main">
							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'Group Identity', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										label={ __( 'Field Group Title', 'alkamy-custom-types' ) }
										placeholder="Project Details"
										value={ group.title ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! group.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 64 )
													: group.slug ?? '';
											setGroup( { ...group, title: val, slug: autoSlug } );
										} }
									/>
									<TextControl
										label={ __( 'Group Key (Slug)', 'alkamy-custom-types' ) }
										value={ group.slug ?? '' }
										onChange={ ( val ) => setGroup( { ...group, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
									/>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<div className="alkamy-ct-section-head">
									<h2 className="alkamy-ct-section-title" style={ { marginBottom: 0 } }>
										{ __( 'Fields', 'alkamy-custom-types' ) }
									</h2>
									<Button variant="secondary" size="compact" onClick={ addField }>
										{ __( '+ Add Field', 'alkamy-custom-types' ) }
									</Button>
								</div>

								{ fields.length === 0 ? (
									<div className="alkamy-ct-empty-box">
										{ __( 'No fields in this group yet. Click "+ Add Field" to create your first custom field.', 'alkamy-custom-types' ) }
									</div>
								) : (
									<div className="alkamy-ct-field-stack">
										{ fields.map( ( field, idx ) => {
											const open = expandedIdx === idx;
											return (
												<div key={ `${ field.name }-${ idx }` } className="alkamy-ct-field-item">
													<div className="alkamy-ct-field-item__bar">
														<button
															type="button"
															className="alkamy-ct-field-item__summary"
															onClick={ () => {
																setExpandedIdx( open ? null : idx );
																setFieldTab( 'general' );
															} }
														>
															<span className="alkamy-ct-order-num">{ idx + 1 }</span>
															<strong>{ field.label || field.name }</strong>
															<code className="alkamy-ct-code">{ field.name }</code>
															<span className="alkamy-ct-pill">{ field.type }</span>
															{ field.required && <span className="alkamy-ct-pill">Required</span> }
															{ field.allow_in_bindings && <span className="alkamy-ct-pill">Bindings</span> }
														</button>
														<div className="alkamy-ct-field-item__controls">
															<Button icon={ arrowUp } size="small" disabled={ idx === 0 } label={ __( 'Move up', 'alkamy-custom-types' ) } onClick={ () => moveField( idx, -1 ) } />
															<Button icon={ arrowDown } size="small" disabled={ idx === fields.length - 1 } label={ __( 'Move down', 'alkamy-custom-types' ) } onClick={ () => moveField( idx, 1 ) } />
															<Button icon={ copy } size="small" label={ __( 'Duplicate field', 'alkamy-custom-types' ) } onClick={ () => duplicateField( idx ) } />
															<Button
																icon={ trash }
																size="small"
																isDestructive
																label={ __( 'Delete field', 'alkamy-custom-types' ) }
																onClick={ () => {
																	setGroup( { ...group, fields: fields.filter( ( _, i ) => i !== idx ) } );
																	setExpandedIdx( null );
																} }
															/>
														</div>
													</div>

													{ open && (
														<div className="alkamy-ct-field-item__body">
															<div className="alkamy-ct-tabs-bar alkamy-ct-tabs-bar--inline" role="tablist" style={ { marginBottom: '14px' } }>
																{ ( [
																	[ 'general', 'General' ],
																	[ 'validation', 'Validation' ],
																	[ 'presentation', 'Presentation & Bindings' ],
																	[ 'conditional', 'Conditional Logic' ],
																] as Array<[ FieldTab, string ]> ).map( ( [ tid, tlabel ] ) => (
																	<button
																		key={ tid }
																		type="button"
																		role="tab"
																		aria-selected={ fieldTab === tid }
																		className={ `alkamy-ct-tab-btn ${ fieldTab === tid ? 'is-active' : '' }` }
																		onClick={ () => setFieldTab( tid ) }
																	>
																		{ tlabel }
																	</button>
																) ) }
															</div>

															{ fieldTab === 'general' && (
																<div className="alkamy-ct-form-grid">
																	<SelectField
																		label={ __( 'Field Type', 'alkamy-custom-types' ) }
																		value={ field.type }
																		options={ FIELD_TYPE_OPTIONS }
																		onChange={ ( val ) => updateField( idx, { type: val } ) }
																	/>
																	<TextControl
																		label={ __( 'Field Label', 'alkamy-custom-types' ) }
																		value={ field.label }
																		onChange={ ( val ) => {
																			const autoName = field.name.startsWith( 'field_' )
																				? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
																				: field.name;
																			updateField( idx, { label: val, name: autoName || field.name } );
																		} }
																	/>
																	<TextControl
																		label={ __( 'Field Name (Meta Key)', 'alkamy-custom-types' ) }
																		value={ field.name }
																		onChange={ ( val ) => updateField( idx, { name: val.toLowerCase().replace( /[^a-z0-9_]/g, '' ) } ) }
																	/>
																	<TextControl
																		label={ __( 'Default Value', 'alkamy-custom-types' ) }
																		value={ field.default_value ?? '' }
																		onChange={ ( val ) => updateField( idx, { default_value: val } ) }
																	/>
																	{ [ 'select', 'multi_select', 'radio', 'checkbox' ].includes( field.type ) && (
																		<div className="alkamy-ct-form-grid--full">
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
																		</div>
																	) }
																	{ [ 'post_object', 'relationship' ].includes( field.type ) && (
																		<>
																			<SelectField
																				label={ __( 'Target Post Type', 'alkamy-custom-types' ) }
																				value={ field.target_post_type ?? 'post' }
																				options={ ( context?.wp_post_types ?? [ { slug: 'post', label: 'Posts' } ] ).map( ( p ) => ( { key: p.slug, name: `${ p.label } (${ p.slug })` } ) ) }
																				onChange={ ( val ) => updateField( idx, { target_post_type: val } ) }
																			/>
																			{ field.type === 'relationship' && (
																				<ToggleControl
																					label={ __( 'Bidirectional Sync (Indexed Relations Table)', 'alkamy-custom-types' ) }
																					checked={ Boolean( field.bidirectional ) }
																					onChange={ ( v ) => updateField( idx, { bidirectional: v } ) }
																				/>
																			) }
																		</>
																	) }
																	{ [ 'group', 'repeater', 'flexible_content' ].includes( field.type ) && (
																		<div className="alkamy-ct-form-grid--full">
																			<div style={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' } }>
																				<strong style={ { fontSize: '12px' } }>{ __( 'Sub-Fields', 'alkamy-custom-types' ) }</strong>
																				<Button
																					variant="secondary"
																					size="small"
																					onClick={ () => {
																						const subs = [ ...( field.sub_fields ?? [] ) ];
																						subs.push( { name: `sub_${ subs.length + 1 }`, label: `Sub Field ${ subs.length + 1 }`, type: 'text' } );
																						updateField( idx, { sub_fields: subs } );
																					} }
																				>
																					{ __( '+ Add Sub-Field', 'alkamy-custom-types' ) }
																				</Button>
																			</div>
																			{ ( field.sub_fields ?? [] ).map( ( sf, sidx ) => (
																				<div key={ sidx } className="alkamy-ct-builder-row">
																					<TextControl
																						label={ __( 'Label', 'alkamy-custom-types' ) }
																						value={ sf.label }
																						onChange={ ( v ) => {
																							const subs = [ ...( field.sub_fields ?? [] ) ];
																							subs[ sidx ] = { ...sf, label: v };
																							updateField( idx, { sub_fields: subs } );
																						} }
																					/>
																					<TextControl
																						label={ __( 'Name', 'alkamy-custom-types' ) }
																						value={ sf.name }
																						onChange={ ( v ) => {
																							const subs = [ ...( field.sub_fields ?? [] ) ];
																							subs[ sidx ] = { ...sf, name: v.toLowerCase().replace( /[^a-z0-9_]/g, '' ) };
																							updateField( idx, { sub_fields: subs } );
																						} }
																					/>
																					<SelectField
																						label={ __( 'Type', 'alkamy-custom-types' ) }
																						value={ sf.type }
																						options={ FIELD_TYPE_OPTIONS.slice( 0, 15 ) }
																						onChange={ ( v ) => {
																							const subs = [ ...( field.sub_fields ?? [] ) ];
																							subs[ sidx ] = { ...sf, type: v };
																							updateField( idx, { sub_fields: subs } );
																						} }
																					/>
																					<Button
																						icon={ trash }
																						size="small"
																						isDestructive
																						label={ __( 'Remove sub-field', 'alkamy-custom-types' ) }
																						onClick={ () => updateField( idx, { sub_fields: ( field.sub_fields ?? [] ).filter( ( _, j ) => j !== sidx ) } ) }
																					/>
																				</div>
																			) ) }
																		</div>
																	) }
																</div>
															) }

															{ fieldTab === 'validation' && (
																<div className="alkamy-ct-form-grid">
																	<div className="alkamy-ct-form-grid--full">
																		<ToggleControl label={ __( 'Required', 'alkamy-custom-types' ) } checked={ Boolean( field.required ) } onChange={ ( v ) => updateField( idx, { required: v } ) } />
																	</div>
																	<TextControl
																		label={ __( 'Character Limit (maxlength)', 'alkamy-custom-types' ) }
																		type="number"
																		value={ field.maxlength !== null && field.maxlength !== undefined ? String( field.maxlength ) : '' }
																		onChange={ ( v ) => updateField( idx, { maxlength: v === '' ? null : Number( v ) } ) }
																	/>
																	<TextControl
																		label={ __( 'Minimum Value (numbers)', 'alkamy-custom-types' ) }
																		type="number"
																		value={ field.min !== null && field.min !== undefined ? String( field.min ) : '' }
																		onChange={ ( v ) => updateField( idx, { min: v === '' ? null : Number( v ) } ) }
																	/>
																	<TextControl
																		label={ __( 'Maximum Value (numbers)', 'alkamy-custom-types' ) }
																		type="number"
																		value={ field.max !== null && field.max !== undefined ? String( field.max ) : '' }
																		onChange={ ( v ) => updateField( idx, { max: v === '' ? null : Number( v ) } ) }
																	/>
																</div>
															) }

															{ fieldTab === 'presentation' && (
																<div className="alkamy-ct-form-grid">
																	<TextControl label={ __( 'Placeholder Text', 'alkamy-custom-types' ) } value={ field.placeholder ?? '' } onChange={ ( v ) => updateField( idx, { placeholder: v } ) } />
																	<TextControl label={ __( 'Instructions / Help Text', 'alkamy-custom-types' ) } value={ field.instructions ?? '' } onChange={ ( v ) => updateField( idx, { instructions: v } ) } />
																	<ToggleControl label={ __( 'Show Column in WPDS DataViews', 'alkamy-custom-types' ) } checked={ field.show_in_dataview !== false } onChange={ ( v ) => updateField( idx, { show_in_dataview: v } ) } />
																	<ToggleControl label={ __( 'Expose in WordPress REST API', 'alkamy-custom-types' ) } checked={ field.show_in_rest !== false } onChange={ ( v ) => updateField( idx, { show_in_rest: v } ) } />
																	<div className="alkamy-ct-form-grid--full">
																		<ToggleControl
																			label={ __( 'Allow in WordPress Block Bindings (alkamy/field)', 'alkamy-custom-types' ) }
																			checked={ Boolean( field.allow_in_bindings ) }
																			onChange={ ( v ) => updateField( idx, { allow_in_bindings: v } ) }
																		/>
																		{ field.allow_in_bindings && (
																			<code className="alkamy-ct-code alkamy-ct-code--block">
																				{ `<!-- wp:paragraph {"metadata":{"bindings":{"content":{"source":"alkamy/field","args":{"key":"${ field.name }"}}}}} -->` }
																			</code>
																		) }
																	</div>
																</div>
															) }

															{ fieldTab === 'conditional' && (
																<div>
																	<div style={ { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' } }>
																		<span className="alkamy-ct-muted">{ __( 'Show this field when all rules below match:', 'alkamy-custom-types' ) }</span>
																		<Button
																			variant="secondary"
																			size="small"
																			onClick={ () => {
																				const sibling = fields.find( ( f, i ) => i !== idx )?.name ?? '';
																				updateField( idx, {
																					conditional_logic: [
																						...( field.conditional_logic ?? [] ),
																						{ field: sibling, operator: 'equals', value: '' },
																					],
																				} );
																			} }
																		>
																			{ __( '+ Add Rule', 'alkamy-custom-types' ) }
																		</Button>
																	</div>
																	{ ( field.conditional_logic ?? [] ).map( ( rule, ridx ) => (
																		<div key={ ridx } className="alkamy-ct-builder-row">
																			<SelectField
																				label={ __( 'Sibling Field', 'alkamy-custom-types' ) }
																				value={ rule.field }
																				options={ [
																					{ key: '', name: '— Field —' },
																					...fields.filter( ( _, i ) => i !== idx ).map( ( sf ) => ( { key: sf.name, name: sf.label || sf.name } ) ),
																				] }
																				onChange={ ( v ) => {
																					const nextRules = [ ...( field.conditional_logic ?? [] ) ];
																					nextRules[ ridx ] = { ...rule, field: v };
																					updateField( idx, { conditional_logic: nextRules } );
																				} }
																			/>
																			<SelectField
																				label={ __( 'Operator', 'alkamy-custom-types' ) }
																				value={ rule.operator }
																				options={ [
																					{ key: 'equals', name: 'Equals' },
																					{ key: 'not_equals', name: 'Does not equal' },
																					{ key: 'contains', name: 'Contains' },
																					{ key: 'not_empty', name: 'Has any value' },
																					{ key: 'empty', name: 'Is empty' },
																					{ key: 'gt', name: 'Greater than' },
																					{ key: 'lt', name: 'Less than' },
																				] }
																				onChange={ ( v ) => {
																					const nextRules = [ ...( field.conditional_logic ?? [] ) ];
																					nextRules[ ridx ] = { ...rule, operator: v };
																					updateField( idx, { conditional_logic: nextRules } );
																				} }
																			/>
																			<TextControl
																				label={ __( 'Value', 'alkamy-custom-types' ) }
																				value={ rule.value }
																				onChange={ ( v ) => {
																					const nextRules = [ ...( field.conditional_logic ?? [] ) ];
																					nextRules[ ridx ] = { ...rule, value: v };
																					updateField( idx, { conditional_logic: nextRules } );
																				} }
																			/>
																			<Button
																				icon={ trash }
																				size="small"
																				isDestructive
																				label={ __( 'Remove rule', 'alkamy-custom-types' ) }
																				onClick={ () => updateField( idx, { conditional_logic: ( field.conditional_logic ?? [] ).filter( ( _, j ) => j !== ridx ) } ) }
																			/>
																		</div>
																	) ) }
																</div>
															) }
														</div>
													) }
												</div>
											);
										} ) }
									</div>
								) }
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<div className="alkamy-ct-section-head">
									<h2 className="alkamy-ct-section-title" style={ { marginBottom: 0 } }>
										{ __( 'Location Rules', 'alkamy-custom-types' ) }
									</h2>
									<Button
										variant="secondary"
										size="compact"
										onClick={ () =>
											setGroup( {
												...group,
												location_rules: [ ...( group.location_rules ?? [] ), { param: 'post_type', operator: '==', value: 'post' } ],
											} )
										}
									>
										{ __( '+ Add Rule', 'alkamy-custom-types' ) }
									</Button>
								</div>
								{ ( group.location_rules ?? [] ).map( ( rule, ridx ) => (
									<div key={ ridx } className="alkamy-ct-builder-row">
										<SelectField
											label={ __( 'Show if', 'alkamy-custom-types' ) }
											value={ rule.param }
											options={ [
												{ key: 'post_type', name: 'Post Type' },
												{ key: 'options_page', name: 'Options Page' },
												{ key: 'taxonomy', name: 'Taxonomy' },
												{ key: 'custom_table', name: 'Custom Table' },
												{ key: 'user', name: 'User' },
											] }
											onChange={ ( v ) => {
												const rules = [ ...( group.location_rules ?? [] ) ];
												rules[ ridx ] = { ...rule, param: v as LocationRule['param'], value: 'all' };
												setGroup( { ...group, location_rules: rules } );
											} }
										/>
										<SelectField
											label={ __( 'Condition', 'alkamy-custom-types' ) }
											value={ rule.operator }
											options={ [
												{ key: '==', name: 'is equal to' },
												{ key: '!=', name: 'is not equal to' },
											] }
											onChange={ ( v ) => {
												const rules = [ ...( group.location_rules ?? [] ) ];
												rules[ ridx ] = { ...rule, operator: v as '==' | '!=' };
												setGroup( { ...group, location_rules: rules } );
											} }
										/>
										<SelectField
											label={ __( 'Target', 'alkamy-custom-types' ) }
											value={ rule.value }
											options={ targetValueOptions( rule.param ) }
											onChange={ ( v ) => {
												const rules = [ ...( group.location_rules ?? [] ) ];
												rules[ ridx ] = { ...rule, value: v };
												setGroup( { ...group, location_rules: rules } );
											} }
										/>
										<Button
											icon={ trash }
											size="small"
											isDestructive
											label={ __( 'Remove location rule', 'alkamy-custom-types' ) }
											onClick={ () => setGroup( { ...group, location_rules: ( group.location_rules ?? [] ).filter( ( _, j ) => j !== ridx ) } ) }
										/>
									</div>
								) ) }
							</section>
						</div>

						<aside className="alkamy-ct-workspace__aside">
							<div className="alkamy-ct-workspace__sticky">
								<div className="alkamy-ct-preview-card">
									<div className="alkamy-ct-preview-card__header">
										<span className="alkamy-ct-preview-card__eyebrow">{ __( 'Group Settings', 'alkamy-custom-types' ) }</span>
										<StatusBadge status={ group.status ?? 'active' } />
									</div>
									<div style={ { display: 'grid', gap: '12px' } }>
										<SelectField
											label={ __( 'Status', 'alkamy-custom-types' ) }
											value={ group.status ?? 'active' }
											options={ [
												{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
												{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
											] }
											onChange={ ( v ) => setGroup( { ...group, status: v as 'active' | 'paused' } ) }
										/>
										<SelectField
											label={ __( 'Classic Editor Position', 'alkamy-custom-types' ) }
											value={ group.position ?? 'normal' }
											options={ [
												{ key: 'normal', name: 'Normal (below content)' },
												{ key: 'side', name: 'Sidebar' },
												{ key: 'advanced', name: 'Advanced' },
											] }
											onChange={ ( v ) => setGroup( { ...group, position: v } ) }
										/>
										<SelectField
											label={ __( 'Meta Box Priority', 'alkamy-custom-types' ) }
											value={ group.priority ?? 'high' }
											options={ [
												{ key: 'high', name: 'High' },
												{ key: 'core', name: 'Core' },
												{ key: 'default', name: 'Default' },
												{ key: 'low', name: 'Low' },
											] }
											onChange={ ( v ) => setGroup( { ...group, priority: v } ) }
										/>
										<TextareaControl
											label={ __( 'Description', 'alkamy-custom-types' ) }
											rows={ 3 }
											value={ group.description ?? '' }
											onChange={ ( v ) => setGroup( { ...group, description: v } ) }
										/>
									</div>
								</div>
							</div>
						</aside>
					</div>
				) }
			</Page>
			<PluginFooter version={ boot.version } />
		</div>
	);
}
