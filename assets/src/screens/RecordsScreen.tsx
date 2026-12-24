import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Action, type Field, type Operator, type View } from '@wordpress/dataviews';
import {
	Button,
	CheckboxControl,
	DropdownMenu,
	MenuGroup,
	MenuItem,
	Modal,
	Notice,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { pencil as editIcon, moreVertical } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, downloadTextFile, type ListResponse } from '../api';
import type {
	BootConfig,
	ClassicColumnDef,
	ColumnConfig,
	RecordItem,
	SavedViewItem,
	TaxonomySchemaDef,
} from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, StatusBadge } from '../components/SelectField';
import { InlineEditCell } from '../components/InlineEditCell';

interface SchemaFieldDef {
	name: string;
	label: string;
	type: string;
	required?: boolean;
	choices?: Record<string, string> | string[];
}

interface TargetSchemaPayload {
	kind: 'post_type' | 'custom_table';
	slug: string;
	singular_label: string;
	plural_label: string;
	table_name?: string;
	native_list_url?: string;
	native_add_url?: string;
	replace_classic_list?: boolean;
	fields: SchemaFieldDef[];
	taxonomies?: TaxonomySchemaDef[];
	classic_columns?: ClassicColumnDef[];
	saved_views: SavedViewItem[];
}

function normalizeColumnKey( raw: string ): string {
	if ( [ 'title', 'status', 'id', 'updated_gmt', 'created_gmt' ].includes( raw ) ) {
		return raw;
	}
	if ( raw.startsWith( 'f_' ) || raw.startsWith( 'tax_' ) || raw.startsWith( 'classic_' ) ) {
		return raw;
	}
	return `f_${ raw }`;
}

export function RecordsScreen( { boot }: { boot: BootConfig } ) {
	const kind = boot.targetKind ?? 'post_type';
	const target = boot.targetSlug ?? '';

	const [ schema, setSchema ] = useState<TargetSchemaPayload | null>( null );
	const [ activeViewId, setActiveViewId ] = useState<number>( 0 );
	const [ inlineEdit, setInlineEdit ] = useState( false );
	const [ items, setItems ] = useState<RecordItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<RecordItem[] | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<{
		id?: number;
		title: string;
		status: string;
		fields: Record<string, unknown>;
		taxonomies: Record<string, number[]>;
	} | null>( null );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		filters: [],
		fields: [ 'status', 'updated_gmt' ],
		titleField: kind === 'post_type' ? 'title' : 'id',
	} );

	const activeSavedView = useMemo( () => {
		const list = schema?.saved_views ?? [];
		if ( activeViewId > 0 ) {
			return list.find( ( v ) => v.id === activeViewId ) ?? list[ 0 ] ?? null;
		}
		return list.find( ( v ) => Boolean( v.is_default ) ) ?? list[ 0 ] ?? null;
	}, [ schema, activeViewId ] );

	const applySavedView = useCallback(
		( res: TargetSchemaPayload, preset: SavedViewItem | null ) => {
			const dynamicCols = res.fields.slice( 0, 4 ).map( ( f ) => `f_${ f.name }` );
			const taxCols = ( res.taxonomies ?? [] ).slice( 0, 2 ).map( ( tx ) => `tax_${ tx.slug }` );
			const classicCols = ( res.classic_columns ?? [] ).slice( 0, 2 ).map( ( cc ) => `classic_${ cc.key }` );

			const presetCols = preset?.columns?.length
				? preset.columns.map( normalizeColumnKey )
				: [ ...taxCols, ...dynamicCols, ...classicCols, 'status', 'updated_gmt' ];

			const titleField = kind === 'post_type' ? 'title' : dynamicCols[ 0 ] ?? 'id';
			const perPage = Number( preset?.view_config?.per_page ?? 20 ) || 20;
			const sortField = typeof preset?.view_config?.sort_field === 'string' ? preset.view_config.sort_field : undefined;
			const sortDir = preset?.view_config?.sort_direction === 'asc' ? 'asc' : 'desc';

			if ( preset?.view_config?.inline_edit_default ) {
				setInlineEdit( true );
			}

			setView( ( prev ) => ( {
				...prev,
				page: 1,
				perPage,
				type: preset?.layout_type ?? 'table',
				sort: sortField ? { field: sortField, direction: sortDir } : prev.sort,
				fields: Array.from( new Set( presetCols.filter( ( c ) => c !== titleField ) ) ),
				titleField,
			} ) );
		},
		[ kind ]
	);

	const loadSchema = useCallback( async () => {
		if ( ! target ) {
			return;
		}
		try {
			const res = await apiGet<TargetSchemaPayload>( `/records/${ kind }/${ target }/schema` );
			let classicCols = res.classic_columns ?? [];
			if ( kind === 'post_type' && boot.ajaxUrl && boot.classicColsNonce ) {
				try {
					const body = new URLSearchParams( {
						action: 'alkamy_ct_classic_columns',
						mode: 'discover',
						post_type: target,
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
					// Ignore bridge fallback error.
				}
			}
			const merged: TargetSchemaPayload = { ...res, classic_columns: classicCols };
			setSchema( merged );
			const defaultPreset = merged.saved_views.find( ( v ) => Boolean( v.is_default ) ) ?? merged.saved_views[ 0 ] ?? null;
			setActiveViewId( defaultPreset?.id ?? 0 );
			applySavedView( merged, defaultPreset );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load record fields.', 'alkamy-custom-types' ) } );
		}
	}, [ kind, target, applySavedView, boot.ajaxUrl, boot.classicColsNonce ] );

	const loadRecords = useCallback( async () => {
		if ( ! target ) {
			setLoading( false );
			return;
		}
		setLoading( true );
		try {
			const activeFilters = ( view.filters ?? [] ).filter(
				( f ) => f.value !== undefined && f.value !== null && f.value !== '' && ( ! Array.isArray( f.value ) || f.value.length > 0 )
			);
			const qs = buildQuery( {
				page: view.page ?? 1,
				per_page: view.perPage ?? 20,
				search: view.search ?? '',
				orderby: view.sort?.field ?? '',
				order: view.sort?.direction ? view.sort.direction.toUpperCase() : '',
				filters: activeFilters.length > 0 ? JSON.stringify( activeFilters ) : '',
			} );
			const res = await apiGet<ListResponse<RecordItem>>( `/records/${ kind }/${ target }${ qs }` );
			let nextItems = res.items;

			// Batch-hydrate bridged classic plugin columns (e.g. SEO scores) under a genuine is_admin() AJAX request.
			if ( kind === 'post_type' && nextItems.length > 0 && boot.ajaxUrl && boot.classicColsNonce ) {
				try {
					const body = new URLSearchParams( {
						action: 'alkamy_ct_classic_columns',
						mode: 'render',
						post_type: target,
						post_ids: nextItems.map( ( row ) => String( row.id ) ).join( ',' ),
						nonce: boot.classicColsNonce,
					} );
					const ajaxResp = await fetch( boot.ajaxUrl, {
						method: 'POST',
						credentials: 'same-origin',
						headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
						body: body.toString(),
					} );
					const ajaxJson = await ajaxResp.json();
					if ( ajaxJson?.success && ajaxJson?.data?.rows ) {
						const rowMap = ajaxJson.data.rows as Record<string, Record<string, { text: string; html: string }>>;
						nextItems = nextItems.map( ( row ) => ( {
							...row,
							classic_columns: {
								...( row.classic_columns ?? {} ),
								...( rowMap[ String( row.id ) ] ?? {} ),
							},
						} ) );
					}
				} catch {
					// Render records cleanly even if bridged columns fail.
				}
			}

			setItems( nextItems );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load records.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ kind, target, view, boot.ajaxUrl, boot.classicColsNonce ] );

	useEffect( () => {
		loadSchema();
	}, [ loadSchema ] );

	useEffect( () => {
		loadRecords();
	}, [ loadRecords ] );

	const handleInlinePatch = useCallback(
		async ( recordId: number, patch: Record<string, unknown> ) => {
			try {
				const updated = await apiPut<RecordItem>( `/records/${ kind }/${ target }/${ recordId }`, patch );
				setItems( ( prev ) => prev.map( ( row ) => ( row.id === recordId ? updated : row ) ) );
			} catch ( err: unknown ) {
				setNotice( {
					status: 'error',
					message: err instanceof Error ? err.message : __( 'Could not update cell.', 'alkamy-custom-types' ),
				} );
				throw err;
			}
		},
		[ kind, target ]
	);

	const confirmDelete = async () => {
		if ( ! pendingDelete?.length ) {
			return;
		}
		setDeleting( true );
		try {
			for ( const r of pendingDelete ) {
				await apiDelete( `/records/${ kind }/${ target }/${ r.id }` );
			}
			setNotice( {
				status: 'success',
				message:
					pendingDelete.length === 1
						? __( 'Record deleted.', 'alkamy-custom-types' )
						: `${ pendingDelete.length } ${ __( 'records deleted.', 'alkamy-custom-types' ) }`,
			} );
			setPendingDelete( null );
			await loadRecords();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete record.', 'alkamy-custom-types' ) } );
		} finally {
			setDeleting( false );
		}
	};

	const statusOptions = useMemo(
		() =>
			kind === 'post_type'
				? [
					{ key: 'publish', name: __( 'Published', 'alkamy-custom-types' ) },
					{ key: 'draft', name: __( 'Draft', 'alkamy-custom-types' ) },
					{ key: 'pending', name: __( 'Pending', 'alkamy-custom-types' ) },
					{ key: 'private', name: __( 'Private', 'alkamy-custom-types' ) },
				]
				: [
					{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
					{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
					{ key: 'archived', name: __( 'Archived', 'alkamy-custom-types' ) },
				],
		[ kind ]
	);

	const colConfigs = useMemo<Record<string, ColumnConfig>>(
		() => activeSavedView?.view_config?.column_configs ?? {},
		[ activeSavedView ]
	);

	const fields = useMemo<Field<RecordItem>[]>( () => {
		const cfgFor = ( id: string ) => colConfigs[ id ];
		const headingFor = ( id: string, fallback: string ) => {
			const custom = cfgFor( id )?.label?.trim();
			return custom || fallback;
		};
		const isSortable = ( id: string, fallback: boolean ) =>
			cfgFor( id )?.sortable !== undefined ? Boolean( cfgFor( id )?.sortable ) : fallback;
		const isFilterable = ( id: string, fallback: boolean ) =>
			cfgFor( id )?.filterable !== undefined ? Boolean( cfgFor( id )?.filterable ) : fallback;
		const isPrimaryFilter = ( id: string ) => Boolean( cfgFor( id )?.primary_filter );
		const isEditable = ( id: string, fallback: boolean ) =>
			inlineEdit && ( cfgFor( id )?.editable !== undefined ? Boolean( cfgFor( id )?.editable ) : fallback );

		const base: Field<RecordItem>[] = [];

		if ( kind === 'post_type' ) {
			base.push( {
				id: 'title',
				label: headingFor( 'title', __( 'Title', 'alkamy-custom-types' ) ),
				enableHiding: false,
				enableSorting: isSortable( 'title', true ),
				getValue: ( { item } ) => item.title ?? '',
				render: ( { item } ) => (
					<InlineEditCell
						enabled={ isEditable( 'title', true ) }
						kind="text"
						label={ headingFor( 'title', __( 'Title', 'alkamy-custom-types' ) ) }
						value={ item.title ?? '' }
						display={
							item.native_edit_url && ! inlineEdit ? (
								<a href={ item.native_edit_url } className="alkamy-ct-row-title-link">
									{ item.title || __( '(No title)', 'alkamy-custom-types' ) }
								</a>
							) : (
								<strong>{ item.title || __( '(No title)', 'alkamy-custom-types' ) }</strong>
							)
						}
						onSave={ ( next ) => handleInlinePatch( item.id, { title: String( next ?? '' ) } ) }
					/>
				),
			} );
		} else {
			base.push( {
				id: 'id',
				label: headingFor( 'id', __( 'ID', 'alkamy-custom-types' ) ),
				enableSorting: isSortable( 'id', true ),
				render: ( { item } ) => `#${ item.id }`,
			} );
		}

		// Native Taxonomy columns (with term filters and inline term editor)
		( schema?.taxonomies ?? [] ).forEach( ( tx ) => {
			const id = `tax_${ tx.slug }`;
			const label = headingFor( id, tx.label );
			const elements = tx.terms.map( ( t ) => ( { value: String( t.id ), label: t.name } ) );
			const filterEnabled = isFilterable( id, true ) && elements.length > 0;
			base.push( {
				id,
				label,
				enableSorting: false,
				elements: filterEnabled ? elements : undefined,
				filterBy: filterEnabled
					? {
						operators: [ 'isAny', 'isNone' ] as Operator[],
						isPrimary: isPrimaryFilter( id ),
					}
					: false,
				getValue: ( { item } ) => ( item.taxonomies?.[ tx.slug ] ?? [] ).map( ( t ) => String( t.id ) ),
				render: ( { item } ) => {
					const terms = item.taxonomies?.[ tx.slug ] ?? [];
					const display =
						terms.length > 0 ? (
							<div className="alkamy-ct-pill-list">
								{ terms.map( ( t ) => (
									<span key={ t.id } className="alkamy-ct-pill">
										{ t.name }
									</span>
								) ) }
							</div>
						) : (
							<span className="alkamy-ct-muted">—</span>
						);
					return (
						<InlineEditCell
							enabled={ isEditable( id, true ) }
							kind="taxonomy"
							label={ label }
							value={ terms.map( ( t ) => t.id ) }
							options={ elements }
							display={ display }
							onSave={ ( nextIds ) =>
								handleInlinePatch( item.id, {
									taxonomies: { [ tx.slug ]: Array.isArray( nextIds ) ? nextIds : [] },
								} )
							}
						/>
					);
				},
			} );
		} );

		// Custom Fields / Custom Table Columns
		( schema?.fields ?? [] ).forEach( ( f ) => {
			const id = `f_${ f.name }`;
			const label = headingFor( id, f.label );
			const isBool = f.type === 'toggle' || f.type === 'boolean';
			const isNum = [ 'number', 'integer', 'decimal', 'range' ].includes( f.type );
			const isDate = f.type === 'date' || f.type === 'datetime';
			const isChoice = ( f.type === 'select' || f.type === 'enum' || f.type === 'radio' ) && Boolean( f.choices );
			const nonEditable = [ 'group', 'repeater', 'flexible_content', 'gallery', 'relationship', 'json' ].includes( f.type );
			const nonSortable = [ 'textarea', 'wysiwyg', 'group', 'repeater', 'flexible_content', 'gallery', 'json' ].includes( f.type )
				|| ( kind === 'custom_table' && f.type === 'text' );

			let elements: Array<{ value: string; label: string }> | undefined;
			let filterOperators: Operator[] = [ 'contains', 'is', 'isNot' ];

			if ( isBool ) {
				elements = [
					{ value: '1', label: __( 'Yes', 'alkamy-custom-types' ) },
					{ value: '0', label: __( 'No', 'alkamy-custom-types' ) },
				];
				filterOperators = [ 'is' ];
			} else if ( isChoice && f.choices ) {
				elements = Array.isArray( f.choices )
					? f.choices.map( ( c ) => ( { value: String( c ), label: String( c ) } ) )
					: Object.entries( f.choices ).map( ( [ k, v ] ) => ( { value: k, label: v } ) );
				filterOperators = [ 'isAny', 'isNone' ];
			} else if ( isNum ) {
				filterOperators = [ 'is', 'greaterThan', 'lessThan', 'greaterThanOrEqual', 'lessThanOrEqual' ];
			} else if ( isDate ) {
				filterOperators = [ 'is', 'before', 'after' ];
			}

			const filterEnabled = isFilterable( id, isBool || isChoice || isNum || isDate ) && ! nonEditable;
			const editKind: 'text' | 'number' | 'date' | 'email' | 'url' | 'select' | 'boolean' = isBool
				? 'boolean'
				: isChoice
				? 'select'
				: isNum
				? 'number'
				: f.type === 'date'
				? 'date'
				: f.type === 'email'
				? 'email'
				: f.type === 'url'
				? 'url'
				: 'text';

			base.push( {
				id,
				label,
				type: isNum ? 'number' : isDate ? 'date' : 'text',
				enableSorting: isSortable( id, ! nonSortable ),
				elements: filterEnabled ? elements : undefined,
				filterBy: filterEnabled
					? {
						operators: filterOperators,
						isPrimary: isPrimaryFilter( id ),
					}
					: false,
				getValue: ( { item } ) => item.fields?.[ f.name ] ?? '',
				render: ( { item } ) => {
					const val = item.fields?.[ f.name ];
					let displayText = '—';
					if ( isBool ) {
						displayText = val ? __( 'Yes', 'alkamy-custom-types' ) : __( 'No', 'alkamy-custom-types' );
					} else if ( isChoice && elements ) {
						displayText = elements.find( ( e ) => e.value === String( val ?? '' ) )?.label ?? ( String( val ?? '' ) || '—' );
					} else if ( val && typeof val === 'object' ) {
						displayText = JSON.stringify( val );
					} else if ( val !== undefined && val !== null && val !== '' ) {
						displayText = String( val );
					}
					return (
						<InlineEditCell
							enabled={ isEditable( id, ! nonEditable ) }
							kind={ editKind }
							label={ label }
							value={ val }
							options={
								isChoice && elements
									? [ { value: '', label: __( '— Select —', 'alkamy-custom-types' ) }, ...elements ]
									: undefined
							}
							display={ <span>{ displayText }</span> }
							onSave={ ( next ) => handleInlinePatch( item.id, { fields: { [ f.name ]: next } } ) }
						/>
					);
				},
			} );
		} );

		// Bridged Classic Plugin Columns (read-only, e.g. Alkamy SEO score)
		( schema?.classic_columns ?? [] ).forEach( ( cc ) => {
			const id = `classic_${ cc.key }`;
			base.push( {
				id,
				label: headingFor( id, cc.label ),
				enableSorting: false,
				filterBy: false,
				getValue: ( { item } ) => item.classic_columns?.[ cc.key ]?.text ?? '',
				render: ( { item } ) => {
					const cell = item.classic_columns?.[ cc.key ];
					if ( ! cell || ! cell.text ) {
						return <span className="alkamy-ct-muted">—</span>;
					}
					return <span className="alkamy-ct-pill">{ cell.text }</span>;
				},
			} );
		} );

		const statusElements = statusOptions.map( ( s ) => ( { value: s.key, label: s.name } ) );
		base.push(
			{
				id: 'status',
				label: headingFor( 'status', __( 'Status', 'alkamy-custom-types' ) ),
				enableSorting: isSortable( 'status', kind === 'custom_table' ),
				elements: statusElements,
				filterBy: isFilterable( 'status', true )
					? {
						operators: [ 'isAny', 'isNone' ] as Operator[],
						isPrimary: isPrimaryFilter( 'status' ),
					}
					: false,
				render: ( { item } ) => (
					<InlineEditCell
						enabled={ isEditable( 'status', true ) }
						kind="select"
						label={ headingFor( 'status', __( 'Status', 'alkamy-custom-types' ) ) }
						value={ item.status }
						options={ statusElements }
						display={ <StatusBadge status={ item.status } /> }
						onSave={ ( next ) => handleInlinePatch( item.id, { status: String( next ) } ) }
					/>
				),
			},
			{
				id: 'created_gmt',
				label: headingFor( 'created_gmt', __( 'Created', 'alkamy-custom-types' ) ),
				enableSorting: isSortable( 'created_gmt', true ),
				filterBy: false,
				render: ( { item } ) => item.created_gmt || '—',
			},
			{
				id: 'updated_gmt',
				label: headingFor( 'updated_gmt', __( 'Updated', 'alkamy-custom-types' ) ),
				enableSorting: isSortable( 'updated_gmt', true ),
				filterBy: false,
				render: ( { item } ) => item.updated_gmt || '—',
			}
		);

		return base;
	}, [ kind, schema, colConfigs, inlineEdit, statusOptions, handleInlinePatch ] );

	const actions = useMemo<Action<RecordItem>[]>( () => {
		const list: Action<RecordItem>[] = [
			{
				id: 'edit',
				label: __( 'Quick edit', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: RecordItem[] ) => {
					const r = rows[ 0 ];
					if ( r ) {
						const taxMap: Record<string, number[]> = {};
						Object.entries( r.taxonomies ?? {} ).forEach( ( [ slug, terms ] ) => {
							taxMap[ slug ] = terms.map( ( t ) => t.id );
						} );
						setEditing( {
							id: r.id,
							title: r.title ?? '',
							status: r.status,
							fields: { ...( r.fields ?? {} ) },
							taxonomies: taxMap,
						} );
					}
				},
			},
		];

		if ( kind === 'post_type' ) {
			list.push( {
				id: 'native-edit',
				label: __( 'Edit in Block Editor', 'alkamy-custom-types' ),
				isPrimary: false,
				callback: ( rows: RecordItem[] ) => {
					if ( rows[ 0 ]?.native_edit_url ) {
						window.location.href = rows[ 0 ].native_edit_url;
					}
				},
			} );
		}

		list.push( {
			id: 'delete',
			label: __( 'Delete', 'alkamy-custom-types' ),
			isPrimary: false,
			callback: ( rows: RecordItem[] ) => {
				if ( rows.length ) {
					setPendingDelete( rows );
				}
			},
		} );
		return list;
	}, [ kind ] );

	const handleExport = async ( format: 'csv' | 'json' ) => {
		try {
			const activeFilters = ( view.filters ?? [] ).filter(
				( f ) => f.value !== undefined && f.value !== null && f.value !== ''
			);
			const qs = buildQuery( {
				format,
				search: view.search ?? '',
				orderby: view.sort?.field ?? '',
				order: view.sort?.direction ? view.sort.direction.toUpperCase() : '',
				filters: activeFilters.length > 0 ? JSON.stringify( activeFilters ) : '',
			} );
			const res = await apiGet<{ filename: string; content_type: string; body: string }>(
				`/records/${ kind }/${ target }/export${ qs }`
			);
			downloadTextFile( res.filename, res.body, res.content_type );
			setNotice( { status: 'success', message: `${ __( 'Exported', 'alkamy-custom-types' ) } ${ res.filename }` } );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Export failed.', 'alkamy-custom-types' ) } );
		}
	};

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			const payload: Record<string, unknown> = {
				status: editing.status,
				fields: editing.fields,
			};
			if ( kind === 'post_type' ) {
				payload.title = editing.title;
				payload.taxonomies = editing.taxonomies;
			}
			if ( editing.id ) {
				await apiPut( `/records/${ kind }/${ target }/${ editing.id }`, payload );
			} else {
				await apiPost( `/records/${ kind }/${ target }`, payload );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Record saved.', 'alkamy-custom-types' ) } );
			await loadRecords();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save record.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const singular = schema?.singular_label ?? __( 'Record', 'alkamy-custom-types' );
	const customizeColumnsUrl = activeSavedView
		? `${ boot.urls.viewEditor }&id=${ activeSavedView.id }`
		: `${ boot.urls.viewEditor }&target_kind=${ encodeURIComponent( kind ) }&target_slug=${ encodeURIComponent( target ) }`;

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ schema?.plural_label ?? target ?? __( 'Records', 'alkamy-custom-types' ) }
				subTitle={
					kind === 'custom_table'
						? __( 'Browse, filter, inline-edit, and export records in this custom table.', 'alkamy-custom-types' )
						: __( 'Browse, filter, inline-edit, and export items for this post type.', 'alkamy-custom-types' )
				}
				actions={
					<div className="alkamy-ct-header-actions">
						<Button
							variant={ inlineEdit ? 'secondary' : 'tertiary' }
							size="compact"
							icon={ editIcon }
							iconSize={ 16 }
							aria-pressed={ inlineEdit }
							onClick={ () => setInlineEdit( ( prev ) => ! prev ) }
						>
							{ inlineEdit ? __( 'Done editing', 'alkamy-custom-types' ) : __( 'Inline edit', 'alkamy-custom-types' ) }
						</Button>
						<Button
							variant="primary"
							size="compact"
							onClick={ () =>
								setEditing( {
									title: '',
									status: kind === 'post_type' ? 'publish' : 'active',
									fields: {},
									taxonomies: {},
								} )
							}
						>
							{ `${ __( 'Add', 'alkamy-custom-types' ) } ${ singular }` }
						</Button>
						<DropdownMenu
							icon={ moreVertical }
							label={ __( 'More actions', 'alkamy-custom-types' ) }
							toggleProps={ { size: 'compact' } }
						>
							{ ( { onClose } ) => (
								<>
									<MenuGroup label={ __( 'Columns & View', 'alkamy-custom-types' ) }>
										<MenuItem href={ customizeColumnsUrl }>
											{ __( 'Customize columns', 'alkamy-custom-types' ) }
										</MenuItem>
										{ schema?.native_add_url && (
											<MenuItem href={ schema.native_add_url }>
												{ `${ __( 'New', 'alkamy-custom-types' ) } ${ singular } ${ __( 'in Block Editor', 'alkamy-custom-types' ) }` }
											</MenuItem>
										) }
									</MenuGroup>
									<MenuGroup label={ __( 'Export', 'alkamy-custom-types' ) }>
										<MenuItem onClick={ () => { onClose(); handleExport( 'csv' ); } }>
											{ __( 'Export CSV', 'alkamy-custom-types' ) }
										</MenuItem>
										<MenuItem onClick={ () => { onClose(); handleExport( 'json' ); } }>
											{ __( 'Export JSON', 'alkamy-custom-types' ) }
										</MenuItem>
									</MenuGroup>
									{ schema?.native_list_url && (
										<MenuGroup label={ __( 'WordPress', 'alkamy-custom-types' ) }>
											<MenuItem href={ schema.native_list_url }>
												{ __( 'Open classic list', 'alkamy-custom-types' ) }
											</MenuItem>
										</MenuGroup>
									) }
								</>
							) }
						</DropdownMenu>
					</div>
				}
			>
				{ ( schema?.saved_views?.length ?? 0 ) > 1 && (
					<div className="alkamy-ct-tabs-bar" role="tablist" aria-label={ __( 'Admin Views', 'alkamy-custom-types' ) }>
						{ ( schema?.saved_views ?? [] ).map( ( sv ) => (
							<button
								key={ sv.id }
								type="button"
								role="tab"
								aria-selected={ activeSavedView?.id === sv.id }
								className={ `alkamy-ct-tab-btn ${ activeSavedView?.id === sv.id ? 'is-active' : '' }` }
								onClick={ () => {
									setActiveViewId( sv.id );
									if ( schema ) {
										applySavedView( schema, sv );
									}
								} }
							>
								{ sv.title }
							</button>
						) ) }
					</div>
				) }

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
					defaultLayouts={ { table: {}, grid: {}, list: {} } }
					isLoading={ loading }
					getItemId={ ( item ) => String( item.id ) }
					empty={
						<div className="alkamy-ct-dataviews-empty">
							<p>{ __( 'No records yet. Add your first record to get started.', 'alkamy-custom-types' ) }</p>
							<Button
								variant="secondary"
								size="compact"
								onClick={ () =>
									setEditing( {
										title: '',
										status: kind === 'post_type' ? 'publish' : 'active',
										fields: {},
										taxonomies: {},
									} )
								}
							>
								{ `${ __( 'Add', 'alkamy-custom-types' ) } ${ singular }` }
							</Button>
						</div>
					}
				/>
			</Page>

			{ editing && (
				<Modal
					title={ editing.id ? `${ __( 'Edit', 'alkamy-custom-types' ) } ${ singular }` : `${ __( 'New', 'alkamy-custom-types' ) } ${ singular }` }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="medium"
				>
					<div className="alkamy-ct-form-grid">
						{ kind === 'post_type' && (
							<TextControl
								__next40pxDefaultSize
								__nextHasNoMarginBottom
								label={ __( 'Title', 'alkamy-custom-types' ) }
								value={ editing.title }
								onChange={ ( val ) => setEditing( { ...editing, title: val } ) }
							/>
						) }
						<SelectField
							label={ __( 'Status', 'alkamy-custom-types' ) }
							value={ editing.status }
							options={ statusOptions }
							onChange={ ( val ) => setEditing( { ...editing, status: val } ) }
						/>

						{ ( schema?.taxonomies ?? [] ).map( ( tx ) => {
							if ( tx.terms.length === 0 ) {
								return null;
							}
							const selected = editing.taxonomies[ tx.slug ] ?? [];
							return (
								<div key={ tx.slug } className="alkamy-ct-form-grid--full">
									<fieldset className="alkamy-ct-fieldset">
										<legend>{ tx.label }</legend>
										<div className="alkamy-ct-checkbox-grid">
											{ tx.terms.map( ( term ) => (
												<CheckboxControl
													key={ term.id }
													__nextHasNoMarginBottom
													label={ term.name }
													checked={ selected.includes( term.id ) }
													onChange={ ( next ) =>
														setEditing( {
															...editing,
															taxonomies: {
																...editing.taxonomies,
																[ tx.slug ]: next
																	? [ ...selected, term.id ]
																	: selected.filter( ( x ) => x !== term.id ),
															},
														} )
													}
												/>
											) ) }
										</div>
									</fieldset>
								</div>
							);
						} ) }

						{ ( schema?.fields ?? [] ).map( ( f ) => {
							const val = editing.fields[ f.name ] ?? '';
							const setVal = ( next: unknown ) =>
								setEditing( {
									...editing,
									fields: { ...editing.fields, [ f.name ]: next },
								} );

							if ( f.type === 'toggle' || f.type === 'boolean' ) {
								return (
									<ToggleControl
										key={ f.name }
										__nextHasNoMarginBottom
										label={ f.label }
										checked={ Boolean( val ) }
										onChange={ ( v ) => setVal( v ) }
									/>
								);
							}
							if ( f.type === 'textarea' || ( f.type === 'text' && kind === 'custom_table' ) ) {
								return (
									<div key={ f.name } className="alkamy-ct-form-grid--full">
										<TextareaControl
											__nextHasNoMarginBottom
											label={ f.label }
											value={ String( val ) }
											onChange={ ( v ) => setVal( v ) }
										/>
									</div>
								);
							}
							if ( ( f.type === 'select' || f.type === 'enum' || f.type === 'radio' ) && f.choices ) {
								const opts = Array.isArray( f.choices )
									? f.choices.map( ( c ) => ( { key: String( c ), name: String( c ) } ) )
									: Object.entries( f.choices ).map( ( [ k, v ] ) => ( { key: k, name: v } ) );
								return (
									<SelectField
										key={ f.name }
										label={ f.label }
										value={ String( val ) }
										options={ [ { key: '', name: __( '— Select —', 'alkamy-custom-types' ) }, ...opts ] }
										onChange={ ( v ) => setVal( v ) }
									/>
								);
							}
							return (
								<TextControl
									key={ f.name }
									__next40pxDefaultSize
									__nextHasNoMarginBottom
									label={ f.label }
									type={ [ 'number', 'integer', 'decimal', 'range' ].includes( f.type ) ? 'number' : f.type === 'date' ? 'date' : f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text' }
									value={ typeof val === 'object' ? JSON.stringify( val ) : String( val ) }
									onChange={ ( v ) => setVal( v ) }
								/>
							);
						} ) }
					</div>
					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" size="compact" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			{ pendingDelete && (
				<ConfirmDeleteModal
					title={ __( 'Delete Record', 'alkamy-custom-types' ) }
					message={
						pendingDelete.length === 1
							? `${ __( 'Delete', 'alkamy-custom-types' ) } “${ pendingDelete[ 0 ].title || `#${ pendingDelete[ 0 ].id }` }”? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }`
							: `${ __( 'Delete', 'alkamy-custom-types' ) } ${ pendingDelete.length } ${ __( 'records? This cannot be undone.', 'alkamy-custom-types' ) }`
					}
					busy={ deleting }
					onConfirm={ confirmDelete }
					onCancel={ () => setPendingDelete( null ) }
				/>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
