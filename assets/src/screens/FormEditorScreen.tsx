import { useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import {
	Button,
	CheckboxControl,
	DropdownMenu,
	MenuGroup,
	MenuItem,
	Notice,
	Spinner,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { arrowDown, arrowUp, chevronDown, chevronRight, Icon, moreVertical, plus, trash } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type {
	BootConfig,
	CustomTableItem,
	FieldDefinition,
	FieldGroupItem,
	FormFieldOverride,
	FormItem,
	PostTypeItem,
} from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, StatusBadge, type SelectOption } from '../components/SelectField';

interface EditorContextPayload {
	field_groups: FieldGroupItem[];
	post_types: PostTypeItem[];
	wp_post_types: Array<{ slug: string; label: string }>;
	tables: CustomTableItem[];
}

export interface ComposedField {
	name: string;
	label: string;
	type: string;
	placeholder: string;
	instructions: string;
	required: boolean;
	width: 'full' | 'half';
	hidden: boolean;
	choices?: Record<string, string>;
	source: 'inline' | 'field_group' | 'custom_table';
	sourceLabel: string;
}

const INLINE_FIELD_TYPES: SelectOption[] = [
	{ key: 'text', name: __( 'Text', 'alkamy-custom-types' ) },
	{ key: 'email', name: __( 'Email', 'alkamy-custom-types' ) },
	{ key: 'textarea', name: __( 'Textarea', 'alkamy-custom-types' ) },
	{ key: 'select', name: __( 'Select', 'alkamy-custom-types' ) },
	{ key: 'number', name: __( 'Number', 'alkamy-custom-types' ) },
	{ key: 'url', name: __( 'URL', 'alkamy-custom-types' ) },
	{ key: 'date', name: __( 'Date', 'alkamy-custom-types' ) },
	{ key: 'toggle', name: __( 'Toggle', 'alkamy-custom-types' ) },
];

const QUICK_ADD_TYPES: Array<{ type: string; label: string }> = [
	{ type: 'text', label: __( 'Text', 'alkamy-custom-types' ) },
	{ type: 'email', label: __( 'Email', 'alkamy-custom-types' ) },
	{ type: 'textarea', label: __( 'Textarea', 'alkamy-custom-types' ) },
	{ type: 'select', label: __( 'Select', 'alkamy-custom-types' ) },
	{ type: 'number', label: __( 'Number', 'alkamy-custom-types' ) },
	{ type: 'date', label: __( 'Date', 'alkamy-custom-types' ) },
	{ type: 'toggle', label: __( 'Toggle', 'alkamy-custom-types' ) },
];

const EMPTY_FORM: Omit<FormItem, 'id' | 'submission_count' | 'updated_gmt'> = {
	slug: '',
	title: '',
	description: '',
	status: 'active',
	action_type: 'entry',
	target_slug: '',
	field_group_ids: [],
	restrictions: { access: 'everyone', rate_limit_per_hour: 30, entry_limit: 0 },
	notifications: { enabled: false, to: '', subject: 'New submission: {form_title}' },
	settings: {
		submit_label: 'Submit',
		success_message: 'Thank you! Your submission has been received.',
		redirect_url: '',
		default_post_status: 'draft',
		custom_fields: [],
		field_order: [],
		field_overrides: {},
	},
};

export function LiveFormPreview( {
	form,
	fields,
}: {
	form: Partial<FormItem>;
	fields: ComposedField[];
} ) {
	const [ previewSubmitted, setPreviewSubmitted ] = useState( false );
	const visibleFields = fields.filter( ( f ) => ! f.hidden );
	const submitLabel = form.settings?.submit_label || __( 'Submit', 'alkamy-custom-types' );
	const successMsg =
		form.settings?.success_message ||
		__( 'Thank you! Your submission has been received.', 'alkamy-custom-types' );

	return (
		<div className="alkamy-ct-preview-card">
			<div className="alkamy-ct-preview-card__header">
				<h2 className="alkamy-ct-preview-card__eyebrow">
					{ __( 'Live Preview', 'alkamy-custom-types' ) }
				</h2>
				<span className="alkamy-ct-pill">
					{ `${ visibleFields.length } ${ visibleFields.length === 1 ? __( 'field', 'alkamy-custom-types' ) : __( 'fields', 'alkamy-custom-types' ) }` }
				</span>
			</div>

			<form
				className="alkamy-ct-preview-form"
				onSubmit={ ( e ) => {
					e.preventDefault();
					setPreviewSubmitted( true );
				} }
			>
				{ form.title && <h3 className="alkamy-ct-preview-form__title">{ form.title }</h3> }
				{ form.description && <p className="alkamy-ct-preview-form__desc">{ form.description }</p> }

				{ visibleFields.length === 0 && form.action_type !== 'create_post' ? (
					<div className="alkamy-ct-preview-empty">
						{ __( 'Add fields on the left or link a field group or custom table to preview your form.', 'alkamy-custom-types' ) }
					</div>
				) : (
					<div className="alkamy-ct-preview-grid">
						{ form.action_type === 'create_post' && (
							<div className="alkamy-ct-preview-field alkamy-ct-preview-field--full">
								<label htmlFor="alkamy-ct-preview-post-title">{ __( 'Title', 'alkamy-custom-types' ) } <span aria-hidden="true">*</span></label>
								<input id="alkamy-ct-preview-post-title" type="text" placeholder={ __( 'Post title…', 'alkamy-custom-types' ) } />
							</div>
						) }
						{ visibleFields.map( ( f ) => {
							const inputId = `alkamy-ct-preview-field-${ f.name }`;
							return (
								<div
									key={ f.name }
									className={ `alkamy-ct-preview-field alkamy-ct-preview-field--${ f.width }` }
								>
									<label htmlFor={ inputId }>
										{ f.label }
										{ f.required && <span aria-hidden="true"> *</span> }
									</label>
									{ f.type === 'textarea' || f.type === 'wysiwyg' || f.type === 'code' ? (
										<textarea id={ inputId } rows={ 3 } placeholder={ f.placeholder } />
									) : f.type === 'select' || f.type === 'radio' ? (
										<select id={ inputId } defaultValue="">
											<option value="">{ f.placeholder || __( 'Select an option…', 'alkamy-custom-types' ) }</option>
											{ Object.entries( f.choices ?? {} ).map( ( [ k, v ] ) => (
												<option key={ k } value={ k }>{ v }</option>
											) ) }
										</select>
									) : f.type === 'toggle' ? (
										<label className="alkamy-ct-preview-checkbox" htmlFor={ inputId }>
											<input id={ inputId } type="checkbox" />
											<span>{ f.placeholder || __( 'Yes', 'alkamy-custom-types' ) }</span>
										</label>
									) : (
										<input
											id={ inputId }
											type={
												f.type === 'email'
													? 'email'
													: f.type === 'url'
													? 'url'
													: f.type === 'number'
													? 'number'
													: f.type === 'date'
													? 'date'
													: 'text'
											}
											placeholder={ f.placeholder }
										/>
									) }
									{ f.instructions && <small>{ f.instructions }</small> }
								</div>
							);
						} ) }
					</div>
				) }

				{ previewSubmitted && (
					<div className="alkamy-ct-preview-success" role="status">
						{ successMsg }
						<button
							type="button"
							className="alkamy-ct-preview-reset"
							onClick={ () => setPreviewSubmitted( false ) }
						>
							{ __( 'Dismiss', 'alkamy-custom-types' ) }
						</button>
					</div>
				) }

				<button type="submit" className="alkamy-ct-preview-submit">
					{ submitLabel }
				</button>
			</form>
		</div>
	);
}

export function FormEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.formId ?? 0;
	const [ formId, setFormId ] = useState<number>( initialId );
	const [ form, setForm ] = useState<Partial<FormItem>>( JSON.parse( JSON.stringify( EMPTY_FORM ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ expandedField, setExpandedField ] = useState<string | null>( null );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ deleting, setDeleting ] = useState( false );
	const [ confirmOpen, setConfirmOpen ] = useState( false );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	useEffect( () => {
		let cancelled = false;
		async function loadAll() {
			setLoading( true );
			try {
				const ctx = await apiGet<EditorContextPayload>( '/forms/editor-context' );
				if ( cancelled ) {
					return;
				}
				setContext( ctx );
				if ( initialId > 0 ) {
					const existing = await apiGet<FormItem>( `/forms/${ initialId }` );
					if ( ! cancelled ) {
						setForm( {
							...EMPTY_FORM,
							...existing,
							restrictions: { ...EMPTY_FORM.restrictions, ...( existing.restrictions ?? {} ) },
							notifications: { ...EMPTY_FORM.notifications, ...( existing.notifications ?? {} ) },
							settings: {
								...EMPTY_FORM.settings,
								...( existing.settings ?? {} ),
								custom_fields: existing.settings?.custom_fields ?? [],
								field_order: existing.settings?.field_order ?? [],
								field_overrides: existing.settings?.field_overrides ?? {},
							},
						} );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( {
						status: 'error',
						message: err instanceof Error ? err.message : __( 'Could not load form editor.', 'alkamy-custom-types' ),
					} );
				}
			} finally {
				if ( ! cancelled ) {
					setLoading( false );
				}
			}
		}
		loadAll();
		return () => {
			cancelled = true;
		};
	}, [ initialId ] );

	// Compute live composed fields identically to FormService::resolve_form_fields().
	const composedFields = useMemo<ComposedField[]>( () => {
		const list: ComposedField[] = [];
		const seen = new Set<string>();
		const overrides = form.settings?.field_overrides ?? {};

		const pushField = (
			raw: FieldDefinition,
			source: ComposedField['source'],
			sourceLabel: string
		) => {
			if ( ! raw.name || seen.has( raw.name ) ) {
				return;
			}
			seen.add( raw.name );
			const ov = overrides[ raw.name ] ?? {};
			list.push( {
				name: raw.name,
				label: ov.label && ov.label.trim() ? ov.label : raw.label || raw.name,
				type: raw.type || 'text',
				placeholder: ov.placeholder ?? raw.placeholder ?? '',
				instructions: ov.instructions ?? raw.instructions ?? '',
				required: ov.required !== undefined ? ov.required : Boolean( raw.required ),
				width: ov.width === 'half' ? 'half' : 'full',
				hidden: Boolean( ov.hidden ),
				choices: raw.choices,
				source,
				sourceLabel,
			} );
		};

		// 1. Linked Field Groups
		const selectedGroups = ( form.field_group_ids ?? [] ).map( String );
		( context?.field_groups ?? [] ).forEach( ( fg ) => {
			if ( selectedGroups.includes( String( fg.id ) ) || selectedGroups.includes( fg.slug ) ) {
				( fg.fields ?? [] ).forEach( ( f ) => pushField( f, 'field_group', fg.title ) );
			}
		} );

		// 2. Linked Custom Table columns
		if ( form.action_type === 'custom_table' && form.target_slug ) {
			const tbl = ( context?.tables ?? [] ).find( ( t ) => t.slug === form.target_slug );
			( tbl?.columns ?? [] ).forEach( ( col ) => {
				const ftype =
					col.type === 'text'
						? 'textarea'
						: col.type === 'integer' || col.type === 'decimal'
						? 'number'
						: col.type === 'boolean'
						? 'toggle'
						: col.type === 'enum'
						? 'select'
						: col.type === 'date'
						? 'date'
						: 'text';
				const choices: Record<string, string> = {};
				( col.choices ?? [] ).forEach( ( c ) => {
					choices[ c ] = c;
				} );
				pushField(
					{
						name: col.name,
						label: col.label,
						type: ftype,
						required: Boolean( col.required ),
						choices,
					},
					'custom_table',
					tbl?.plural_label ?? form.target_slug ?? 'Table'
				);
			} );
		}

		// 3. Inline standalone custom fields
		( form.settings?.custom_fields ?? [] ).forEach( ( f ) =>
			pushField( f, 'inline', __( 'Form Field', 'alkamy-custom-types' ) )
		);

		const order = form.settings?.field_order ?? [];
		if ( order.length > 0 ) {
			list.sort( ( a, b ) => {
				const ia = order.indexOf( a.name );
				const ib = order.indexOf( b.name );
				return ( ia === -1 ? 9999 : ia ) - ( ib === -1 ? 9999 : ib );
			} );
		}

		return list;
	}, [ context, form ] );

	const updateOverride = ( name: string, patch: Partial<FormFieldOverride> ) => {
		setForm( ( prev ) => ( {
			...prev,
			settings: {
				...( prev.settings ?? {} ),
				field_overrides: {
					...( prev.settings?.field_overrides ?? {} ),
					[ name ]: {
						...( prev.settings?.field_overrides?.[ name ] ?? {} ),
						...patch,
					},
				},
			},
		} ) );
	};

	const updateInlineField = ( name: string, patch: Partial<FieldDefinition> ) => {
		setForm( ( prev ) => {
			const nextFields = ( prev.settings?.custom_fields ?? [] ).map( ( f ) =>
				f.name === name ? { ...f, ...patch } : f
			);
			return {
				...prev,
				settings: {
					...( prev.settings ?? {} ),
					custom_fields: nextFields,
				},
			};
		} );
	};

	const addInlineField = ( type: string ) => {
		const idx = ( form.settings?.custom_fields?.length ?? 0 ) + 1;
		const baseName = `${ type }_field_${ idx }`;
		const labelMap: Record<string, string> = {
			text: 'Full Name',
			email: 'Email Address',
			textarea: 'Message',
			select: 'Topic',
			number: 'Quantity',
			date: 'Preferred Date',
			toggle: 'I agree to the terms',
		};
		const newField: FieldDefinition = {
			name: baseName,
			label: labelMap[ type ] ?? `Field ${ idx }`,
			type,
			placeholder: '',
			required: type === 'email',
			choices: type === 'select' ? { general: 'General Enquiry', support: 'Support', sales: 'Sales' } : undefined,
		};
		setForm( ( prev ) => ( {
			...prev,
			settings: {
				...( prev.settings ?? {} ),
				custom_fields: [ ...( prev.settings?.custom_fields ?? [] ), newField ],
				field_order: [ ...composedFields.map( ( f ) => f.name ), baseName ],
			},
		} ) );
		setExpandedField( baseName );
	};

	const removeInlineField = ( name: string ) => {
		setForm( ( prev ) => ( {
			...prev,
			settings: {
				...( prev.settings ?? {} ),
				custom_fields: ( prev.settings?.custom_fields ?? [] ).filter( ( f ) => f.name !== name ),
				field_order: ( prev.settings?.field_order ?? [] ).filter( ( n ) => n !== name ),
			},
		} ) );
		if ( expandedField === name ) {
			setExpandedField( null );
		}
	};

	const moveField = ( index: number, direction: -1 | 1 ) => {
		const targetIdx = index + direction;
		if ( targetIdx < 0 || targetIdx >= composedFields.length ) {
			return;
		}
		const names = composedFields.map( ( f ) => f.name );
		const tmp = names[ index ];
		names[ index ] = names[ targetIdx ];
		names[ targetIdx ] = tmp;
		setForm( ( prev ) => ( {
			...prev,
			settings: {
				...( prev.settings ?? {} ),
				field_order: names,
			},
		} ) );
	};

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			const payload = {
				...form,
				settings: {
					...( form.settings ?? {} ),
					field_order: composedFields.map( ( f ) => f.name ),
				},
			};
			if ( formId > 0 ) {
				const updated = await apiPut<FormItem>( `/forms/${ formId }`, payload as Record<string, unknown> );
				setForm( updated );
				setNotice( { status: 'success', message: __( 'Form saved.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<FormItem>( '/forms', payload as Record<string, unknown> );
				setFormId( created.id );
				setForm( created );
				window.history.replaceState( null, '', `${ boot.urls.formEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Form created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message: err instanceof Error ? err.message : __( 'Could not save form.', 'alkamy-custom-types' ),
			} );
		} finally {
			setSaving( false );
		}
	};

	const handleDelete = async () => {
		if ( formId <= 0 ) {
			return;
		}
		setDeleting( true );
		try {
			await apiDelete( `/forms/${ formId }` );
			window.location.href = boot.urls.forms;
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message: err instanceof Error ? err.message : __( 'Could not delete form.', 'alkamy-custom-types' ),
			} );
			setDeleting( false );
			setConfirmOpen( false );
		}
	};

	const targetOptions = useMemo<SelectOption[]>( () => {
		if ( form.action_type === 'custom_table' ) {
			return [
				{ key: '', name: __( '— Select Custom Table —', 'alkamy-custom-types' ) },
				...( context?.tables ?? [] ).map( ( t ) => ( {
					key: t.slug,
					name: `${ t.plural_label } (${ t.table_name })`,
				} ) ),
			];
		}
		if ( form.action_type === 'create_post' ) {
			return [
				{ key: '', name: __( '— Select Post Type —', 'alkamy-custom-types' ) },
				...( context?.wp_post_types ?? [] ).map( ( pt ) => ( {
					key: pt.slug,
					name: `${ pt.label } (${ pt.slug })`,
				} ) ),
			];
		}
		return [];
	}, [ context, form.action_type ] );

	const shortcode = form.slug ? `[alkamy_form slug="${ form.slug }"]` : '[alkamy_form slug="your-form-key"]';
	const heading = form.title || ( formId > 0 ? __( 'Edit Form', 'alkamy-custom-types' ) : __( 'New Form', 'alkamy-custom-types' ) );

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				ariaLabel={ heading }
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.forms }>{ __( 'Forms', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ heading }</h1>
					</nav>
				}
				badges={ <StatusBadge status={ form.status ?? 'active' } /> }
				subTitle={ __( 'Arrange form fields, choose where submissions go, and preview your form live.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu
							icon={ moreVertical }
							label={ __( 'Form actions', 'alkamy-custom-types' ) }
							toggleProps={ { size: 'compact' } }
						>
							{ ( { onClose } ) => (
								<>
									<MenuGroup label={ __( 'Actions', 'alkamy-custom-types' ) }>
										<MenuItem
											onClick={ () => {
												onClose();
												if ( navigator.clipboard ) {
													navigator.clipboard.writeText( shortcode );
													setNotice( { status: 'success', message: __( 'Shortcode copied to clipboard.', 'alkamy-custom-types' ) } );
												}
											} }
										>
											{ __( 'Copy shortcode', 'alkamy-custom-types' ) }
										</MenuItem>
										<MenuItem href={ boot.urls.forms }>
											{ __( 'Back to Forms', 'alkamy-custom-types' ) }
										</MenuItem>
									</MenuGroup>
									{ formId > 0 && (
										<MenuGroup>
											<MenuItem
												isDestructive
												onClick={ () => {
													onClose();
													setConfirmOpen( true );
												} }
											>
												{ __( 'Delete Form', 'alkamy-custom-types' ) }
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
						<Notice status={ notice.status } onRemove={ () => setNotice( null ) }>
							{ notice.message }
						</Notice>
					</div>
				) }

				{ loading ? (
					<div className="alkamy-ct-spinner-wrap" role="status">
						<Spinner />
						<span>{ __( 'Loading form…', 'alkamy-custom-types' ) }</span>
					</div>
				) : (
					<div className="alkamy-ct-workspace alkamy-ct-workspace--preview">
						<div className="alkamy-ct-workspace__main">
							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'Form Settings', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Form Title', 'alkamy-custom-types' ) }
										value={ form.title ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												formId === 0 && ! form.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' )
													: form.slug ?? '';
											setForm( { ...form, title: val, slug: autoSlug } );
										} }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Form Key', 'alkamy-custom-types' ) }
										value={ form.slug ?? '' }
										onChange={ ( val ) => setForm( { ...form, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
									/>
									<SelectField
										label={ __( 'On Submit', 'alkamy-custom-types' ) }
										value={ form.action_type ?? 'entry' }
										options={ [
											{ key: 'entry', name: __( 'Save submission only', 'alkamy-custom-types' ) },
											{ key: 'create_post', name: __( 'Create a post and save submission', 'alkamy-custom-types' ) },
											{ key: 'custom_table', name: __( 'Add a custom table record and save submission', 'alkamy-custom-types' ) },
										] }
										onChange={ ( val ) =>
											setForm( {
												...form,
												action_type: val as FormItem['action_type'],
												target_slug: val === 'entry' ? '' : form.target_slug ?? '',
											} )
										}
									/>
									<SelectField
										label={ __( 'Status', 'alkamy-custom-types' ) }
										value={ form.status ?? 'active' }
										options={ [
											{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
											{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
										] }
										onChange={ ( val ) => setForm( { ...form, status: val as 'active' | 'paused' } ) }
									/>
									{ form.action_type !== 'entry' && (
										<div className="alkamy-ct-form-grid--full">
											<SelectField
												label={
													form.action_type === 'custom_table'
														? __( 'Target Custom Table', 'alkamy-custom-types' )
														: __( 'Target Post Type', 'alkamy-custom-types' )
												}
												value={ form.target_slug ?? '' }
												options={ targetOptions }
												onChange={ ( val ) => setForm( { ...form, target_slug: val } ) }
											/>
										</div>
									) }
									<div className="alkamy-ct-form-grid--full">
										<TextareaControl
											__nextHasNoMarginBottom
											label={ __( 'Form Description', 'alkamy-custom-types' ) }
											help={ __( 'Optional intro text shown above the form fields.', 'alkamy-custom-types' ) }
											rows={ 2 }
											value={ form.description ?? '' }
											onChange={ ( val ) => setForm( { ...form, description: val } ) }
										/>
									</div>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<fieldset className="alkamy-ct-fieldset">
									<legend>{ __( 'Field Groups', 'alkamy-custom-types' ) }</legend>
									{ ( context?.field_groups?.length ?? 0 ) === 0 ? (
										<p className="alkamy-ct-muted" style={ { margin: 0 } }>
											{ __( 'No field groups yet. Add fields directly below or create reusable field groups.', 'alkamy-custom-types' ) }
										</p>
									) : (
										<div className="alkamy-ct-checkbox-grid">
											{ ( context?.field_groups ?? [] ).map( ( fg ) => {
												const list = ( form.field_group_ids ?? [] ).map( String );
												const checked = list.includes( fg.slug ) || list.includes( String( fg.id ) );
												const count = fg.fields?.length ?? 0;
												return (
													<CheckboxControl
														key={ fg.slug }
														__nextHasNoMarginBottom
														label={ `${ fg.title } (${ count } ${ count === 1 ? __( 'field', 'alkamy-custom-types' ) : __( 'fields', 'alkamy-custom-types' ) })` }
														checked={ checked }
														onChange={ ( next ) => {
															const cleaned = list.filter( ( x ) => x !== fg.slug && x !== String( fg.id ) );
															setForm( {
																...form,
																field_group_ids: next ? [ ...cleaned, fg.slug ] : cleaned,
															} );
														} }
													/>
												);
											} ) }
										</div>
									) }
								</fieldset>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<div className="alkamy-ct-section-head">
									<h2 className="alkamy-ct-section-title">
										{ __( 'Form Fields', 'alkamy-custom-types' ) }
									</h2>
									<DropdownMenu
										icon={ plus }
										text={ __( 'Add field', 'alkamy-custom-types' ) }
										label={ __( 'Add field', 'alkamy-custom-types' ) }
										toggleProps={ { variant: 'secondary', size: 'compact' } }
									>
										{ ( { onClose } ) => (
											<MenuGroup label={ __( 'Field type', 'alkamy-custom-types' ) }>
												{ QUICK_ADD_TYPES.map( ( qt ) => (
													<MenuItem
														key={ qt.type }
														onClick={ () => {
															addInlineField( qt.type );
															onClose();
														} }
													>
														{ qt.label }
													</MenuItem>
												) ) }
											</MenuGroup>
										) }
									</DropdownMenu>
								</div>

								{ composedFields.length === 0 ? (
									<div className="alkamy-ct-empty-box">
										<p style={ { margin: 0 } }>
											{ __( 'No fields in this form yet. Select Add field above, or link a field group or custom table.', 'alkamy-custom-types' ) }
										</p>
									</div>
								) : (
									<div className="alkamy-ct-field-stack">
										{ composedFields.map( ( field, idx ) => {
											const isExpanded = expandedField === field.name;
											return (
												<div
													key={ field.name }
													className={ `alkamy-ct-field-item ${ field.hidden ? 'is-hidden' : '' }` }
												>
													<div className="alkamy-ct-field-item__bar">
														<button
															type="button"
															aria-expanded={ isExpanded }
															className="alkamy-ct-field-item__summary"
															onClick={ () => setExpandedField( isExpanded ? null : field.name ) }
														>
															<span className="alkamy-ct-field-item__chevron" aria-hidden="true">
																<Icon icon={ isExpanded ? chevronDown : chevronRight } size={ 16 } />
															</span>
															<strong className="alkamy-ct-field-item__label">{ field.label }</strong>
															<code className="alkamy-ct-code">{ field.name }</code>
															<span className="alkamy-ct-pill">{ field.type }</span>
															{ field.width === 'half' && <span className="alkamy-ct-pill">50%</span> }
															{ field.required && <span className="alkamy-ct-pill">{ __( 'Required', 'alkamy-custom-types' ) }</span> }
															{ field.hidden && <span className="alkamy-ct-pill">{ __( 'Hidden', 'alkamy-custom-types' ) }</span> }
														</button>
														<div className="alkamy-ct-field-item__controls">
															<Button
																icon={ arrowUp }
																size="small"
																disabled={ idx === 0 }
																label={ `${ __( 'Move up:', 'alkamy-custom-types' ) } ${ field.label }` }
																onClick={ () => moveField( idx, -1 ) }
															/>
															<Button
																icon={ arrowDown }
																size="small"
																disabled={ idx === composedFields.length - 1 }
																label={ `${ __( 'Move down:', 'alkamy-custom-types' ) } ${ field.label }` }
																onClick={ () => moveField( idx, 1 ) }
															/>
															<Button
																variant="tertiary"
																size="small"
																aria-label={ `${ __( 'Toggle width for', 'alkamy-custom-types' ) } ${ field.label } (${ field.width === 'half' ? '50%' : '100%' })` }
																onClick={ () =>
																	updateOverride( field.name, {
																		width: field.width === 'half' ? 'full' : 'half',
																	} )
																}
															>
																{ field.width === 'half' ? '50%' : '100%' }
															</Button>
															{ field.source === 'inline' && (
																<Button
																	icon={ trash }
																	size="small"
																	isDestructive
																	label={ `${ __( 'Delete:', 'alkamy-custom-types' ) } ${ field.label }` }
																	onClick={ () => removeInlineField( field.name ) }
																/>
															) }
														</div>
													</div>

													{ isExpanded && (
														<div className="alkamy-ct-field-item__body">
															<div className="alkamy-ct-form-grid">
																<TextControl
																	__next40pxDefaultSize
																	__nextHasNoMarginBottom
																	label={ __( 'Field Label', 'alkamy-custom-types' ) }
																	value={ field.label }
																	onChange={ ( val ) => {
																		if ( field.source === 'inline' ) {
																			updateInlineField( field.name, { label: val } );
																		}
																		updateOverride( field.name, { label: val } );
																	} }
																/>
																<TextControl
																	__next40pxDefaultSize
																	__nextHasNoMarginBottom
																	label={ __( 'Placeholder', 'alkamy-custom-types' ) }
																	value={ field.placeholder }
																	onChange={ ( val ) => {
																		if ( field.source === 'inline' ) {
																			updateInlineField( field.name, { placeholder: val } );
																		}
																		updateOverride( field.name, { placeholder: val } );
																	} }
																/>
																{ field.source === 'inline' && (
																	<SelectField
																		label={ __( 'Field Type', 'alkamy-custom-types' ) }
																		value={ field.type }
																		options={ INLINE_FIELD_TYPES }
																		onChange={ ( val ) => updateInlineField( field.name, { type: val } ) }
																	/>
																) }
																<SelectField
																	label={ __( 'Column Width', 'alkamy-custom-types' ) }
																	value={ field.width }
																	options={ [
																		{ key: 'full', name: __( 'Full Width (100%)', 'alkamy-custom-types' ) },
																		{ key: 'half', name: __( 'Half Width (50%)', 'alkamy-custom-types' ) },
																	] }
																	onChange={ ( val ) => updateOverride( field.name, { width: val as 'full' | 'half' } ) }
																/>
																<div className="alkamy-ct-form-grid--full">
																	<TextControl
																		__next40pxDefaultSize
																		__nextHasNoMarginBottom
																		label={ __( 'Help Text', 'alkamy-custom-types' ) }
																		help={ __( 'Shown directly below the input.', 'alkamy-custom-types' ) }
																		value={ field.instructions }
																		onChange={ ( val ) => {
																			if ( field.source === 'inline' ) {
																				updateInlineField( field.name, { instructions: val } );
																			}
																			updateOverride( field.name, { instructions: val } );
																		} }
																	/>
																</div>
																{ field.source === 'inline' && field.type === 'select' && (
																	<div className="alkamy-ct-form-grid--full">
																		<TextControl
																			__next40pxDefaultSize
																			__nextHasNoMarginBottom
																			label={ __( 'Choices (comma-separated)', 'alkamy-custom-types' ) }
																			value={ Object.values( field.choices ?? {} ).join( ', ' ) }
																			onChange={ ( raw ) => {
																				const map: Record<string, string> = {};
																				raw
																					.split( ',' )
																					.map( ( s ) => s.trim() )
																					.filter( Boolean )
																					.forEach( ( c ) => {
																						map[ c.toLowerCase().replace( /\s+/g, '_' ) ] = c;
																					} );
																				updateInlineField( field.name, { choices: map } );
																			} }
																		/>
																	</div>
																) }
																<ToggleControl
																	__nextHasNoMarginBottom
																	label={ __( 'Required', 'alkamy-custom-types' ) }
																	checked={ field.required }
																	onChange={ ( v ) => updateOverride( field.name, { required: v } ) }
																/>
																<ToggleControl
																	__nextHasNoMarginBottom
																	label={ __( 'Show on form', 'alkamy-custom-types' ) }
																	checked={ ! field.hidden }
																	onChange={ ( v ) => updateOverride( field.name, { hidden: ! v } ) }
																/>
															</div>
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
								<h2 className="alkamy-ct-section-title">{ __( 'Confirmation, Access & Notifications', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Submit Button Label', 'alkamy-custom-types' ) }
										value={ form.settings?.submit_label ?? 'Submit' }
										onChange={ ( val ) => setForm( { ...form, settings: { ...( form.settings ?? {} ), submit_label: val } } ) }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Redirect URL', 'alkamy-custom-types' ) }
										value={ form.settings?.redirect_url ?? '' }
										onChange={ ( val ) => setForm( { ...form, settings: { ...( form.settings ?? {} ), redirect_url: val } } ) }
									/>
									<div className="alkamy-ct-form-grid--full">
										<TextControl
											__next40pxDefaultSize
											__nextHasNoMarginBottom
											label={ __( 'Success Message', 'alkamy-custom-types' ) }
											value={ form.settings?.success_message ?? '' }
											onChange={ ( val ) => setForm( { ...form, settings: { ...( form.settings ?? {} ), success_message: val } } ) }
										/>
									</div>
									<SelectField
										label={ __( 'Who Can Submit', 'alkamy-custom-types' ) }
										value={ form.restrictions?.access ?? 'everyone' }
										options={ [
											{ key: 'everyone', name: __( 'Everyone (Public)', 'alkamy-custom-types' ) },
											{ key: 'logged_in', name: __( 'Logged-in Users Only', 'alkamy-custom-types' ) },
											{ key: 'roles', name: __( 'Specific Roles', 'alkamy-custom-types' ) },
										] }
										onChange={ ( val ) =>
											setForm( {
												...form,
												restrictions: { ...( form.restrictions ?? {} ), access: val as 'everyone' | 'logged_in' | 'roles' },
											} )
										}
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Submission Limit (per hour)', 'alkamy-custom-types' ) }
										help={ __( 'Max submissions per visitor each hour. Set to 0 for no limit.', 'alkamy-custom-types' ) }
										type="number"
										value={ String( form.restrictions?.rate_limit_per_hour ?? 30 ) }
										onChange={ ( val ) =>
											setForm( {
												...form,
												restrictions: { ...( form.restrictions ?? {} ), rate_limit_per_hour: Number( val ) || 0 },
											} )
										}
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Email notifications', 'alkamy-custom-types' ) }
										help={ __( 'Send an email whenever someone submits this form.', 'alkamy-custom-types' ) }
										checked={ Boolean( form.notifications?.enabled ) }
										onChange={ ( v ) =>
											setForm( {
												...form,
												notifications: { ...( form.notifications ?? {} ), enabled: v },
											} )
										}
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Recipient Email', 'alkamy-custom-types' ) }
										type="email"
										value={ form.notifications?.to ?? '' }
										onChange={ ( val ) =>
											setForm( {
												...form,
												notifications: { ...( form.notifications ?? {} ), to: val },
											} )
										}
									/>
								</div>
							</section>
						</div>

						<aside className="alkamy-ct-workspace__aside">
							<div className="alkamy-ct-workspace__sticky">
								<LiveFormPreview form={ form } fields={ composedFields } />

								<div className="alkamy-ct-embed-card">
									<div className="alkamy-ct-embed-card__row">
										<h2 className="alkamy-ct-preview-card__eyebrow">{ __( 'Embed Form', 'alkamy-custom-types' ) }</h2>
										<Button
											variant="secondary"
											size="compact"
											onClick={ () => {
												if ( navigator.clipboard ) {
													navigator.clipboard.writeText( shortcode );
													setNotice( { status: 'success', message: __( 'Shortcode copied to clipboard.', 'alkamy-custom-types' ) } );
												}
											} }
										>
											{ __( 'Copy shortcode', 'alkamy-custom-types' ) }
										</Button>
									</div>
									<code className="alkamy-ct-code alkamy-ct-code--block">{ shortcode }</code>
									<p className="alkamy-ct-muted" style={ { margin: '8px 0 0' } }>
										{ __( 'Or insert the Alkamy Form block in the Block Editor and enter this form key.', 'alkamy-custom-types' ) }
									</p>
								</div>
							</div>
						</aside>
					</div>
				) }
			</Page>
			<PluginFooter version={ boot.version } />
			{ confirmOpen && (
				<ConfirmDeleteModal
					title={ __( 'Delete Form', 'alkamy-custom-types' ) }
					message={ `${ __( 'Delete', 'alkamy-custom-types' ) } “${ form.title || form.slug }”? ${ __( 'Existing submissions remain stored.', 'alkamy-custom-types' ) }` }
					busy={ deleting }
					onConfirm={ handleDelete }
					onCancel={ () => setConfirmOpen( false ) }
				/>
			) }
		</div>
	);
}
