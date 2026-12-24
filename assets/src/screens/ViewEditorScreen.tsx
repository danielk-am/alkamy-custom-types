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
	ToggleControl,
} from '@wordpress/components';
import { arrowDown, arrowUp, chevronDown, chevronRight, Icon, moreVertical, trash } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type {
	BootConfig,
	ClassicColumnDef,
	ColumnConfig,
	EditorContextPayload,
	SavedViewItem,
	TaxonomySchemaDef,
} from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, type SelectOption } from '../components/SelectField';

interface AvailableColumn {
	key: string;
	label: string;
	group: 'core' | 'field' | 'taxonomy' | 'classic';
	sortable: boolean;
	filterable: boolean;
	editable: boolean;
}

interface TargetSchemaResponse {
	fields?: Array<{ name: string; label?: string; type?: string }>;
	taxonomies?: TaxonomySchemaDef[];
	classic_columns?: ClassicColumnDef[];
}

const WIDTH_OPTIONS: SelectOption[] = [
	{ key: '', name: __( 'Auto', 'alkamy-custom-types' ) },
	{ key: '100px', name: __( 'Narrow (100px)', 'alkamy-custom-types' ) },
	{ key: '160px', name: __( 'Medium (160px)', 'alkamy-custom-types' ) },
	{ key: '240px', name: __( 'Wide (240px)', 'alkamy-custom-types' ) },
];

const PER_PAGE_OPTIONS: SelectOption[] = [
	{ key: '10', name: '10' },
	{ key: '20', name: '20' },
	{ key: '50', name: '50' },
	{ key: '100', name: '100' },
];

function formatLayout( layout: string ): string {
	if ( layout === 'grid' ) {
		return __( 'Grid', 'alkamy-custom-types' );
	}
	if ( layout === 'list' ) {
		return __( 'List', 'alkamy-custom-types' );
	}
	return __( 'Table', 'alkamy-custom-types' );
}

function normalizeColumnKey( raw: string, kind: string ): string {
	if ( [ 'title', 'status', 'id', 'updated_gmt', 'created_gmt' ].includes( raw ) ) {
		return raw;
	}
	if ( raw.startsWith( 'f_' ) || raw.startsWith( 'tax_' ) || raw.startsWith( 'classic_' ) ) {
		return raw;
	}
	return kind === 'custom_table' || raw ? `f_${ raw }` : raw;
}

export function ViewEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const initialKind = boot.targetKind === 'custom_table' ? 'custom_table' : 'post_type';
	const initialSlug = boot.targetSlug || ( initialKind === 'post_type' ? 'post' : '' );

	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ preset, setPreset ] = useState<Partial<SavedViewItem>>( {
		slug: '',
		title: '',
		target_kind: initialKind,
		target_slug: initialSlug,
		is_default: 1,
		layout_type: 'table',
		columns: initialKind === 'post_type' ? [ 'title', 'status', 'updated_gmt' ] : [ 'id', 'status', 'updated_gmt' ],
		view_config: {
			per_page: 20,
			sort_field: 'updated_gmt',
			sort_direction: 'desc',
			inline_edit_default: false,
			column_configs: {},
		},
	} );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ availableCols, setAvailableCols ] = useState<AvailableColumn[]>( [] );
	const [ expandedCol, setExpandedCol ] = useState<string | null>( null );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ deleting, setDeleting ] = useState( false );
	const [ confirmOpen, setConfirmOpen ] = useState( false );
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
					const existing = await apiGet<SavedViewItem>( `/views/${ initialId }` );
					if ( ! cancelled ) {
						const normCols = ( existing.columns ?? [] ).map( ( c ) =>
							normalizeColumnKey( c, existing.target_kind )
						);
						setPreset( {
							...existing,
							columns: normCols,
							view_config: {
								per_page: 20,
								sort_field: 'updated_gmt',
								sort_direction: 'desc',
								inline_edit_default: false,
								column_configs: {},
								...( existing.view_config ?? {} ),
							},
						} );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load admin view.', 'alkamy-custom-types' ) } );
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

	// Fetch real core, custom field, taxonomy, and bridged classic plugin columns for the target.
	useEffect( () => {
		const kind = preset.target_kind ?? 'post_type';
		const slug = preset.target_slug ?? '';
		if ( ! slug ) {
			setAvailableCols( [] );
			return;
		}
		let cancelled = false;
		const fetchSchema = async () => {
			try {
				const res = await apiGet<TargetSchemaResponse>( `/records/${ kind }/${ slug }/schema` );
				if ( cancelled ) {
					return;
				}
				let classicCols: ClassicColumnDef[] = res.classic_columns ?? [];
				if ( kind === 'post_type' && boot.ajaxUrl && boot.classicColsNonce ) {
					try {
						const body = new URLSearchParams( {
							action: 'alkamy_ct_classic_columns',
							mode: 'discover',
							post_type: slug,
							nonce: boot.classicColsNonce,
						} );
						const ajaxResp = await fetch( boot.ajaxUrl, {
							method: 'POST',
							credentials: 'same-origin',
							headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
							body: body.toString(),
						} );
						const ajaxJson = await ajaxResp.json();
						if ( ajaxJson?.success && Array.isArray( ajaxJson?.data?.columns ) ) {
							classicCols = ajaxJson.data.columns;
						}
					} catch {
						// Fall back cleanly to REST-discovered columns.
					}
				}
				if ( cancelled ) {
					return;
				}
				const cols: AvailableColumn[] =
					kind === 'post_type'
						? [
							{ key: 'title', label: __( 'Title', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: true },
							{ key: 'status', label: __( 'Status', 'alkamy-custom-types' ), group: 'core', sortable: false, filterable: true, editable: true },
							{ key: 'created_gmt', label: __( 'Created', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: false },
							{ key: 'updated_gmt', label: __( 'Updated', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: false },
						]
						: [
							{ key: 'id', label: __( 'ID', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: false },
							{ key: 'status', label: __( 'Status', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: true, editable: true },
							{ key: 'created_gmt', label: __( 'Created', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: false },
							{ key: 'updated_gmt', label: __( 'Updated', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: false },
						];

				( res.fields ?? [] ).forEach( ( f ) => {
					const ftype = f.type ?? 'text';
					const nonSortable = [ 'textarea', 'wysiwyg', 'group', 'repeater', 'flexible_content', 'gallery', 'json' ];
					const nonEditable = [ 'group', 'repeater', 'flexible_content', 'gallery', 'relationship', 'json' ];
					cols.push( {
						key: `f_${ f.name }`,
						label: f.label || f.name,
						group: 'field',
						sortable: kind === 'custom_table' ? ! [ 'text', 'json' ].includes( ftype ) : ! nonSortable.includes( ftype ),
						filterable: ! [ 'group', 'repeater', 'flexible_content', 'gallery', 'json' ].includes( ftype ),
						editable: ! nonEditable.includes( ftype ),
					} );
				} );

				( res.taxonomies ?? [] ).forEach( ( tx ) => {
					cols.push( {
						key: `tax_${ tx.slug }`,
						label: tx.label,
						group: 'taxonomy',
						sortable: false,
						filterable: true,
						editable: true,
					} );
				} );

				classicCols.forEach( ( cc ) => {
					cols.push( {
						key: `classic_${ cc.key }`,
						label: cc.label,
						group: 'classic',
						sortable: false,
						filterable: false,
						editable: false,
					} );
				} );

				setAvailableCols( cols );
			} catch {
				if ( ! cancelled ) {
					setAvailableCols( [
						{ key: 'title', label: __( 'Title', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: true },
						{ key: 'status', label: __( 'Status', 'alkamy-custom-types' ), group: 'core', sortable: false, filterable: true, editable: true },
						{ key: 'updated_gmt', label: __( 'Updated', 'alkamy-custom-types' ), group: 'core', sortable: true, filterable: false, editable: false },
					] );
				}
			}
		};
		fetchSchema();
		return () => {
			cancelled = true;
		};
	}, [ preset.target_kind, preset.target_slug, boot.ajaxUrl, boot.classicColsNonce ] );

	const targetOptions = useMemo<SelectOption[]>( () => {
		if ( preset.target_kind === 'custom_table' ) {
			return ( context?.tables ?? [] ).map( ( t ) => ( { key: t.slug, name: t.plural_label } ) );
		}
		return ( context?.wp_post_types ?? [] ).map( ( p ) => ( { key: p.slug, name: p.label } ) );
	}, [ context, preset.target_kind ] );

	const colMap = useMemo( () => {
		const m: Record<string, AvailableColumn> = {};
		availableCols.forEach( ( c ) => {
			m[ c.key ] = c;
		} );
		return m;
	}, [ availableCols ] );

	const selectedCols = preset.columns ?? [];
	const colConfigs = preset.view_config?.column_configs ?? {};

	const getColConfig = ( key: string ): ColumnConfig => {
		const meta = colMap[ key ];
		const stored = colConfigs[ key ] ?? {};
		return {
			key,
			label: stored.label ?? '',
			width: stored.width ?? '',
			sortable: stored.sortable !== undefined ? stored.sortable : Boolean( meta?.sortable ),
			filterable: stored.filterable !== undefined ? stored.filterable : Boolean( meta?.filterable ),
			primary_filter: Boolean( stored.primary_filter ),
			editable: stored.editable !== undefined ? stored.editable : Boolean( meta?.editable ),
		};
	};

	const updateColConfig = ( key: string, patch: Partial<ColumnConfig> ) => {
		const current = getColConfig( key );
		setPreset( ( prev ) => ( {
			...prev,
			view_config: {
				...( prev.view_config ?? {} ),
				column_configs: {
					...( prev.view_config?.column_configs ?? {} ),
					[ key ]: { ...current, ...patch, key },
				},
			},
		} ) );
	};

	const updateViewConfig = ( patch: Record<string, unknown> ) => {
		setPreset( ( prev ) => ( {
			...prev,
			view_config: {
				...( prev.view_config ?? {} ),
				...patch,
			},
		} ) );
	};

	const toggleCol = ( key: string, checked: boolean ) => {
		const next = checked
			? [ ...selectedCols.filter( ( c ) => c !== key ), key ]
			: selectedCols.filter( ( c ) => c !== key );
		setPreset( { ...preset, columns: next } );
		if ( ! checked && expandedCol === key ) {
			setExpandedCol( null );
		}
	};

	const moveCol = ( idx: number, dir: -1 | 1 ) => {
		const target = idx + dir;
		if ( target < 0 || target >= selectedCols.length ) {
			return;
		}
		const next = [ ...selectedCols ];
		const tmp = next[ idx ];
		next[ idx ] = next[ target ];
		next[ target ] = tmp;
		setPreset( { ...preset, columns: next } );
	};

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			if ( itemId > 0 ) {
				const updated = await apiPut<SavedViewItem>( `/views/${ itemId }`, preset as Record<string, unknown> );
				setPreset( updated );
				setNotice( { status: 'success', message: __( 'Admin view saved.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<SavedViewItem>( '/views', preset as Record<string, unknown> );
				setItemId( created.id );
				setPreset( created );
				window.history.replaceState( null, '', `${ boot.urls.viewEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Admin view created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save admin view.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const handleDelete = async () => {
		if ( itemId <= 0 ) {
			return;
		}
		setDeleting( true );
		try {
			await apiDelete( `/views/${ itemId }` );
			window.location.href = boot.urls.views;
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete admin view.', 'alkamy-custom-types' ) } );
			setDeleting( false );
			setConfirmOpen( false );
		}
	};

	const displayLabelFor = ( key: string ) => {
		const cfg = colConfigs[ key ];
		if ( cfg?.label && cfg.label.trim() ) {
			return cfg.label.trim();
		}
		return colMap[ key ]?.label ?? key;
	};

	const sortOptions = useMemo<SelectOption[]>( () => {
		const sortable = availableCols.filter( ( c ) => c.sortable );
		return sortable.length
			? sortable.map( ( c ) => ( { key: c.key, name: displayLabelFor( c.key ) } ) )
			: [ { key: 'updated_gmt', name: __( 'Updated', 'alkamy-custom-types' ) } ];
	}, [ availableCols, colConfigs ] );

	const pinnedFilters = selectedCols.filter( ( k ) => {
		const c = getColConfig( k );
		return c.filterable && c.primary_filter;
	} );

	const groups: Array<{ id: AvailableColumn['group']; title: string }> = [
		{ id: 'core', title: __( 'Core Columns', 'alkamy-custom-types' ) },
		{ id: 'field', title: preset.target_kind === 'custom_table' ? __( 'Table Columns', 'alkamy-custom-types' ) : __( 'Custom Fields', 'alkamy-custom-types' ) },
		{ id: 'taxonomy', title: __( 'Taxonomies', 'alkamy-custom-types' ) },
		{ id: 'classic', title: __( 'Plugin Columns (Read-only)', 'alkamy-custom-types' ) },
	];

	const heading = preset.title || ( itemId > 0 ? __( 'Edit Admin View', 'alkamy-custom-types' ) : __( 'New Admin View', 'alkamy-custom-types' ) );

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				ariaLabel={ heading }
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.views }>{ __( 'Admin Views', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ heading }</h1>
					</nav>
				}
				subTitle={ __( 'Customize columns, labels, sorting, toolbar filters, and inline editing for your post types and custom tables.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu icon={ moreVertical } label={ __( 'Admin view actions', 'alkamy-custom-types' ) } toggleProps={ { size: 'compact' } }>
							{ ( { onClose } ) => (
								<>
									<MenuGroup>
										{ preset.target_slug && (
											<MenuItem href={ `${ boot.recordsUrl }&kind=${ encodeURIComponent( preset.target_kind ?? 'post_type' ) }&target=${ encodeURIComponent( preset.target_slug ) }` }>
												{ __( 'Open view', 'alkamy-custom-types' ) }
											</MenuItem>
										) }
										<MenuItem href={ boot.urls.views }>{ __( 'Back to Admin Views', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); setConfirmOpen( true ); } }>
												{ __( 'Delete Admin View', 'alkamy-custom-types' ) }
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
					<div className="alkamy-ct-spinner-wrap" role="status">
						<Spinner />
						<span>{ __( 'Loading admin view…', 'alkamy-custom-types' ) }</span>
					</div>
				) : (
					<div className="alkamy-ct-workspace alkamy-ct-workspace--preview">
						<div className="alkamy-ct-workspace__main">
							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'View Settings', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'View Title', 'alkamy-custom-types' ) }
										placeholder="Editorial Overview"
										value={ preset.title ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! preset.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
													: preset.slug ?? '';
											setPreset( { ...preset, title: val, slug: autoSlug } );
										} }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'View Key', 'alkamy-custom-types' ) }
										value={ preset.slug ?? '' }
										onChange={ ( v ) => setPreset( { ...preset, slug: v.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
									/>
									<SelectField
										label={ __( 'Content Source', 'alkamy-custom-types' ) }
										value={ preset.target_kind ?? 'post_type' }
										options={ [
											{ key: 'post_type', name: __( 'Post Type', 'alkamy-custom-types' ) },
											{ key: 'custom_table', name: __( 'Custom Table', 'alkamy-custom-types' ) },
										] }
										onChange={ ( v ) => {
											const firstSlug = v === 'custom_table' ? ( context?.tables?.[ 0 ]?.slug ?? '' ) : ( context?.wp_post_types?.[ 0 ]?.slug ?? 'post' );
											setPreset( {
												...preset,
												target_kind: v as 'post_type' | 'custom_table',
												target_slug: firstSlug,
												columns: v === 'custom_table' ? [ 'id', 'status', 'updated_gmt' ] : [ 'title', 'status', 'updated_gmt' ],
											} );
										} }
									/>
									<SelectField
										label={ preset.target_kind === 'custom_table' ? __( 'Custom Table', 'alkamy-custom-types' ) : __( 'Post Type', 'alkamy-custom-types' ) }
										value={ preset.target_slug ?? '' }
										options={ targetOptions.length ? targetOptions : [ { key: '', name: __( '— None —', 'alkamy-custom-types' ) } ] }
										onChange={ ( v ) => setPreset( { ...preset, target_slug: v } ) }
									/>
									<SelectField
										label={ __( 'Default Layout', 'alkamy-custom-types' ) }
										value={ preset.layout_type ?? 'table' }
										options={ [
											{ key: 'table', name: __( 'Table', 'alkamy-custom-types' ) },
											{ key: 'grid', name: __( 'Grid', 'alkamy-custom-types' ) },
											{ key: 'list', name: __( 'List', 'alkamy-custom-types' ) },
										] }
										onChange={ ( v ) => setPreset( { ...preset, layout_type: v as 'table' | 'grid' | 'list' } ) }
									/>
									<SelectField
										label={ __( 'Items per Page', 'alkamy-custom-types' ) }
										value={ String( preset.view_config?.per_page ?? 20 ) }
										options={ PER_PAGE_OPTIONS }
										onChange={ ( v ) => updateViewConfig( { per_page: Number( v ) || 20 } ) }
									/>
									<SelectField
										label={ __( 'Default Sort Column', 'alkamy-custom-types' ) }
										value={ String( preset.view_config?.sort_field ?? 'updated_gmt' ) }
										options={ sortOptions }
										onChange={ ( v ) => updateViewConfig( { sort_field: v } ) }
									/>
									<SelectField
										label={ __( 'Sort Direction', 'alkamy-custom-types' ) }
										value={ String( preset.view_config?.sort_direction ?? 'desc' ) }
										options={ [
											{ key: 'desc', name: __( 'Descending (Newest / Z–A)', 'alkamy-custom-types' ) },
											{ key: 'asc', name: __( 'Ascending (Oldest / A–Z)', 'alkamy-custom-types' ) },
										] }
										onChange={ ( v ) => updateViewConfig( { sort_direction: v } ) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Set as default view', 'alkamy-custom-types' ) }
										checked={ Boolean( preset.is_default ) }
										onChange={ ( v ) => setPreset( { ...preset, is_default: v ? 1 : 0 } ) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Enable inline editing by default', 'alkamy-custom-types' ) }
										help={ __( 'Open this view ready for click-to-edit cells.', 'alkamy-custom-types' ) }
										checked={ Boolean( preset.view_config?.inline_edit_default ) }
										onChange={ ( v ) => updateViewConfig( { inline_edit_default: v } ) }
									/>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'Available Columns', 'alkamy-custom-types' ) }</h2>
								<div style={ { display: 'grid', gap: '14px', marginBottom: '20px' } }>
									{ groups.map( ( grp ) => {
										const list = availableCols.filter( ( c ) => c.group === grp.id );
										if ( list.length === 0 ) {
											return null;
										}
										return (
											<fieldset key={ grp.id } className="alkamy-ct-fieldset">
												<legend>{ grp.title }</legend>
												<div className="alkamy-ct-checkbox-grid">
													{ list.map( ( col ) => (
														<CheckboxControl
															key={ col.key }
															__nextHasNoMarginBottom
															label={ col.label }
															checked={ selectedCols.includes( col.key ) }
															onChange={ ( v ) => toggleCol( col.key, v ) }
														/>
													) ) }
												</div>
											</fieldset>
										);
									} ) }
								</div>

								<h2 className="alkamy-ct-section-title">{ __( 'Columns Manager', 'alkamy-custom-types' ) }</h2>
								<p className="alkamy-ct-muted" style={ { marginTop: '-6px', marginBottom: '12px' } }>
									{ __( 'Expand any column to customize its heading, width, sorting, toolbar filters, and inline editing.', 'alkamy-custom-types' ) }
								</p>
								<div className="alkamy-ct-field-stack">
									{ selectedCols.map( ( colKey, idx ) => {
										const meta = colMap[ colKey ];
										const cfg = getColConfig( colKey );
										const open = expandedCol === colKey;
										const label = displayLabelFor( colKey );
										return (
											<div key={ colKey } className="alkamy-ct-field-item">
												<div className="alkamy-ct-field-item__bar">
													<button
														type="button"
														aria-expanded={ open }
														className="alkamy-ct-field-item__summary"
														onClick={ () => setExpandedCol( open ? null : colKey ) }
													>
														<span className="alkamy-ct-field-item__chevron" aria-hidden="true">
															<Icon icon={ open ? chevronDown : chevronRight } size={ 16 } />
														</span>
														<span className="alkamy-ct-order-num">{ idx + 1 }</span>
														<strong className="alkamy-ct-field-item__label">{ label }</strong>
														{ cfg.sortable && <span className="alkamy-ct-pill">{ __( 'Sort', 'alkamy-custom-types' ) }</span> }
														{ cfg.filterable && (
															<span className="alkamy-ct-pill">
																{ cfg.primary_filter ? __( 'Pinned Filter', 'alkamy-custom-types' ) : __( 'Filter', 'alkamy-custom-types' ) }
															</span>
														) }
														{ cfg.editable && <span className="alkamy-ct-pill">{ __( 'Inline Edit', 'alkamy-custom-types' ) }</span> }
													</button>
													<div className="alkamy-ct-field-item__controls">
														<Button
															icon={ arrowUp }
															size="small"
															disabled={ idx === 0 }
															label={ `${ __( 'Move up:', 'alkamy-custom-types' ) } ${ label }` }
															onClick={ () => moveCol( idx, -1 ) }
														/>
														<Button
															icon={ arrowDown }
															size="small"
															disabled={ idx === selectedCols.length - 1 }
															label={ `${ __( 'Move down:', 'alkamy-custom-types' ) } ${ label }` }
															onClick={ () => moveCol( idx, 1 ) }
														/>
														<Button
															icon={ trash }
															size="small"
															isDestructive
															label={ `${ __( 'Hide column:', 'alkamy-custom-types' ) } ${ label }` }
															onClick={ () => toggleCol( colKey, false ) }
														/>
													</div>
												</div>

												{ open && (
													<div className="alkamy-ct-field-item__body">
														<div className="alkamy-ct-form-grid">
															<TextControl
																__next40pxDefaultSize
																__nextHasNoMarginBottom
																label={ __( 'Column Heading', 'alkamy-custom-types' ) }
																placeholder={ meta?.label ?? colKey }
																value={ cfg.label ?? '' }
																onChange={ ( v ) => updateColConfig( colKey, { label: v } ) }
															/>
															<SelectField
																label={ __( 'Column Width', 'alkamy-custom-types' ) }
																value={ cfg.width ?? '' }
																options={ WIDTH_OPTIONS }
																onChange={ ( v ) => updateColConfig( colKey, { width: v } ) }
															/>
															<ToggleControl
																__nextHasNoMarginBottom
																label={ __( 'Allow sorting', 'alkamy-custom-types' ) }
																disabled={ ! meta?.sortable }
																help={ ! meta?.sortable ? __( 'Sorting is not supported for this column type.', 'alkamy-custom-types' ) : undefined }
																checked={ Boolean( cfg.sortable ) }
																onChange={ ( v ) => updateColConfig( colKey, { sortable: v } ) }
															/>
															<ToggleControl
																__nextHasNoMarginBottom
																label={ __( 'Allow inline editing', 'alkamy-custom-types' ) }
																disabled={ ! meta?.editable }
																help={ ! meta?.editable ? __( 'This column is read-only.', 'alkamy-custom-types' ) : undefined }
																checked={ Boolean( cfg.editable ) }
																onChange={ ( v ) => updateColConfig( colKey, { editable: v } ) }
															/>
															<ToggleControl
																__nextHasNoMarginBottom
																label={ __( 'Allow filtering', 'alkamy-custom-types' ) }
																disabled={ ! meta?.filterable }
																help={ ! meta?.filterable ? __( 'Filtering is not supported for this column type.', 'alkamy-custom-types' ) : undefined }
																checked={ Boolean( cfg.filterable ) }
																onChange={ ( v ) => updateColConfig( colKey, { filterable: v, primary_filter: v ? cfg.primary_filter : false } ) }
															/>
															<ToggleControl
																__nextHasNoMarginBottom
																label={ __( 'Pin filter to toolbar', 'alkamy-custom-types' ) }
																disabled={ ! cfg.filterable }
																help={ __( 'Keep this filter visible above the table.', 'alkamy-custom-types' ) }
																checked={ Boolean( cfg.primary_filter ) }
																onChange={ ( v ) => updateColConfig( colKey, { primary_filter: v } ) }
															/>
														</div>
													</div>
												) }
											</div>
										);
									} ) }
								</div>
							</section>
						</div>

						<aside className="alkamy-ct-workspace__aside">
							<div className="alkamy-ct-workspace__sticky">
								<div className="alkamy-ct-preview-card">
									<div className="alkamy-ct-preview-card__header">
										<h2 className="alkamy-ct-preview-card__eyebrow">{ __( 'Layout Preview', 'alkamy-custom-types' ) }</h2>
										<span className="alkamy-ct-pill">{ formatLayout( preset.layout_type ?? 'table' ) }</span>
									</div>
									{ pinnedFilters.length > 0 && (
										<div className="alkamy-ct-pill-list" style={ { marginBottom: '12px' } }>
											{ pinnedFilters.map( ( fk ) => (
												<span key={ fk } className="alkamy-ct-pill">
													{ `${ displayLabelFor( fk ) }: ${ __( 'All', 'alkamy-custom-types' ) }` }
												</span>
											) ) }
										</div>
									) }
									<div className="alkamy-ct-view-preview-table">
										<div className="alkamy-ct-view-preview-head">
											{ selectedCols.map( ( c ) => {
												const cfg = getColConfig( c );
												return (
													<span key={ c }>
														{ displayLabelFor( c ) }
														{ cfg.sortable ? ' ↕' : '' }
													</span>
												);
											} ) }
										</div>
										<div className="alkamy-ct-view-preview-row">
											{ selectedCols.map( ( c ) => (
												<span key={ c }>{ __( 'Sample', 'alkamy-custom-types' ) }</span>
											) ) }
										</div>
									</div>
									{ preset.target_slug && (
										<div style={ { marginTop: '14px' } }>
											<Button
												variant="secondary"
												size="compact"
												href={ `${ boot.recordsUrl }&kind=${ encodeURIComponent( preset.target_kind ?? 'post_type' ) }&target=${ encodeURIComponent( preset.target_slug ) }` }
											>
												{ __( 'Open view', 'alkamy-custom-types' ) }
											</Button>
										</div>
									) }
								</div>
							</div>
						</aside>
					</div>
				) }
			</Page>
			<PluginFooter version={ boot.version } />
			{ confirmOpen && (
				<ConfirmDeleteModal
					title={ __( 'Delete Admin View', 'alkamy-custom-types' ) }
					message={ `${ __( 'Delete', 'alkamy-custom-types' ) } “${ preset.title || preset.slug }”? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }` }
					busy={ deleting }
					onConfirm={ handleDelete }
					onCancel={ () => setConfirmOpen( false ) }
				/>
			) }
		</div>
	);
}
