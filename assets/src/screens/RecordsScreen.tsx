import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Action, type Field, type View } from '@wordpress/dataviews';
import {
	Button,
	DropdownMenu,
	MenuGroup,
	MenuItem,
	Modal,
	Notice,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { moreVertical } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, downloadTextFile, type ListResponse } from '../api';
import type { BootConfig, RecordItem, SavedViewItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, StatusBadge } from '../components/SelectField';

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
	fields: SchemaFieldDef[];
	saved_views: SavedViewItem[];
}

export function RecordsScreen( { boot }: { boot: BootConfig } ) {
	const kind = boot.targetKind ?? 'post_type';
	const target = boot.targetSlug ?? '';

	const [ schema, setSchema ] = useState<TargetSchemaPayload | null>( null );
	const [ items, setItems ] = useState<RecordItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ deleting, setDeleting ] = useState( false );
	const [ pendingDelete, setPendingDelete ] = useState<RecordItem[] | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<{ id?: number; title: string; status: string; fields: Record<string, unknown> } | null>( null );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'status', 'updated_gmt' ],
		titleField: kind === 'post_type' ? 'title' : 'id',
	} );

	const loadSchema = useCallback( async () => {
		if ( ! target ) {
			return;
		}
		try {
			const res = await apiGet<TargetSchemaPayload>( `/records/${ kind }/${ target }/schema` );
			setSchema( res );
			const defaultPreset = res.saved_views.find( ( v ) => Boolean( v.is_default ) ) ?? res.saved_views[ 0 ];
			const dynamicCols = res.fields.slice( 0, 5 ).map( ( f ) => `f_${ f.name }` );
			const presetCols = defaultPreset?.columns?.length
				? defaultPreset.columns.map( ( c ) => ( [ 'title', 'status', 'id', 'updated_gmt' ].includes( c ) ? c : `f_${ c }` ) )
				: [ ...dynamicCols, 'status', 'updated_gmt' ];

			setView( ( prev ) => ( {
				...prev,
				type: defaultPreset?.layout_type ?? 'table',
				fields: presetCols.filter( ( c ) => c !== ( kind === 'post_type' ? 'title' : dynamicCols[ 0 ] ?? 'id' ) ),
				titleField: kind === 'post_type' ? 'title' : dynamicCols[ 0 ] ?? 'id',
			} ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load record fields.', 'alkamy-custom-types' ) } );
		}
	}, [ kind, target ] );

	const loadRecords = useCallback( async () => {
		if ( ! target ) {
			setLoading( false );
			return;
		}
		setLoading( true );
		try {
			const qs = buildQuery( {
				page: view.page ?? 1,
				per_page: view.perPage ?? 20,
				search: view.search ?? '',
			} );
			const res = await apiGet<ListResponse<RecordItem>>( `/records/${ kind }/${ target }${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load records.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ kind, target, view ] );

	useEffect( () => {
		loadSchema();
	}, [ loadSchema ] );

	useEffect( () => {
		loadRecords();
	}, [ loadRecords ] );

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

	const fields = useMemo<Field<RecordItem>[]>( () => {
		const base: Field<RecordItem>[] = [];
		if ( kind === 'post_type' ) {
			base.push( { id: 'title', label: __( 'Title', 'alkamy-custom-types' ), enableHiding: false } );
		} else {
			base.push( { id: 'id', label: __( 'ID', 'alkamy-custom-types' ), render: ( { item } ) => `#${ item.id }` } );
		}

		( schema?.fields ?? [] ).forEach( ( f ) => {
			base.push( {
				id: `f_${ f.name }`,
				label: f.label,
				getValue: ( { item } ) => item.fields?.[ f.name ] ?? '',
				render: ( { item } ) => {
					const val = item.fields?.[ f.name ];
					if ( typeof val === 'boolean' ) {
						return val ? __( 'Yes', 'alkamy-custom-types' ) : __( 'No', 'alkamy-custom-types' );
					}
					if ( val && typeof val === 'object' ) {
						return JSON.stringify( val );
					}
					return String( val ?? '—' );
				},
			} );
		} );

		base.push(
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
			{
				id: 'updated_gmt',
				label: __( 'Updated (UTC)', 'alkamy-custom-types' ),
				render: ( { item } ) => item.updated_gmt || '—',
			}
		);
		return base;
	}, [ kind, schema ] );

	const actions = useMemo<Action<RecordItem>[]>( () => {
		const list: Action<RecordItem>[] = [
			{
				id: 'edit',
				label: __( 'Quick edit', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: RecordItem[] ) => {
					const r = rows[ 0 ];
					if ( r ) {
						setEditing( {
							id: r.id,
							title: r.title ?? '',
							status: r.status,
							fields: { ...( r.fields ?? {} ) },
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
			const res = await apiGet<{ filename: string; content_type: string; body: string }>(
				`/records/${ kind }/${ target }/export?format=${ format }`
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

	const statusOptions = kind === 'post_type'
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
		];

	const singular = schema?.singular_label ?? __( 'Record', 'alkamy-custom-types' );

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ schema?.plural_label ?? target ?? __( 'Records', 'alkamy-custom-types' ) }
				subTitle={
					kind === 'custom_table'
						? __( 'Browse, edit, and export records in this custom table.', 'alkamy-custom-types' )
						: __( 'Browse, quick-edit, and export items for this post type.', 'alkamy-custom-types' )
				}
				actions={
					<div className="alkamy-ct-header-actions">
						<Button
							variant="primary"
							size="compact"
							onClick={ () =>
								setEditing( {
									title: '',
									status: kind === 'post_type' ? 'publish' : 'active',
									fields: {},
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
