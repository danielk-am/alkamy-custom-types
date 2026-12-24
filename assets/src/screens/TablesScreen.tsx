import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import { Button, Modal, Notice, TextControl, TextareaControl, ToggleControl } from '@wordpress/components';
import { trash } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, CustomTableItem, TableColumnDef } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge, type SelectOption } from '../components/SelectField';

const COL_TYPES: SelectOption[] = [
	{ key: 'string', name: 'String (VARCHAR 255)' },
	{ key: 'text', name: 'Long Text' },
	{ key: 'integer', name: 'Integer (BIGINT)' },
	{ key: 'decimal', name: 'Decimal (18,4)' },
	{ key: 'boolean', name: 'Boolean' },
	{ key: 'date', name: 'Date (YYYY-MM-DD)' },
	{ key: 'datetime', name: 'DateTime (UTC)' },
	{ key: 'enum', name: 'Enum / Choices' },
	{ key: 'json', name: 'JSON Payload' },
];

const EMPTY_TABLE: Partial<CustomTableItem> = {
	slug: '',
	singular_label: '',
	plural_label: '',
	description: '',
	status: 'active',
	columns: [
		{ name: 'name', label: 'Name', type: 'string', required: true, indexed: true, show_in_view: true },
	],
};

export function TablesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<CustomTableItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<CustomTableItem> | null>( null );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'table_name', 'col_count', 'row_count', 'provisioned', 'status' ],
		titleField: 'plural_label',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( { page: view.page ?? 1, per_page: view.perPage ?? 20, search: view.search ?? '' } );
			const res = await apiGet<ListResponse<CustomTableItem>>( `/tables${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load custom tables.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<CustomTableItem>[]>(
		() => [
			{ id: 'plural_label', label: __( 'Entity Table', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'table_name',
				label: __( 'MySQL Table', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.table_name }</code>,
			},
			{
				id: 'col_count',
				label: __( 'Columns', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.columns?.length ?? 0 }`,
			},
			{
				id: 'row_count',
				label: __( 'Rows', 'alkamy-custom-types' ),
				render: ( { item } ) => `${ item.row_count ?? 0 }`,
			},
			{
				id: 'provisioned',
				label: __( 'DB Sync', 'alkamy-custom-types' ),
				render: ( { item } ) => (
					<StatusBadge status={ item.provisioned ? 'active' : 'draft' } />
				),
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
				id: 'browse',
				label: __( 'Open Records DataView', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows[ 0 ] ) {
						window.location.href = `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( rows[ 0 ].slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit Schema', 'alkamy-custom-types' ),
				callback: ( rows: CustomTableItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( JSON.parse( JSON.stringify( rows[ 0 ] ) ) );
					}
				},
			},
			{
				id: 'provision',
				label: __( 'Sync DDL (dbDelta)', 'alkamy-custom-types' ),
				callback: async ( rows: CustomTableItem[] ) => {
					const r = rows[ 0 ];
					if ( ! r ) {
						return;
					}
					await apiPost( `/tables/${ r.slug }/provision` );
					setNotice( { status: 'success', message: `${ __( 'Provisioned table:', 'alkamy-custom-types' ) } ${ r.table_name }` } );
					load();
				},
			},
			{
				id: 'delete',
				label: __( 'Delete Definition', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: CustomTableItem[] ) => {
					for ( const r of rows ) {
						await apiDelete( `/tables/${ r.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted table schema definition.', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ boot.recordsUrl, load ]
	);

	const updateCol = ( idx: number, patch: Partial<TableColumnDef> ) => {
		if ( ! editing ) {
			return;
		}
		const cols = [ ...( editing.columns ?? [] ) ];
		cols[ idx ] = { ...cols[ idx ], ...patch };
		setEditing( { ...editing, columns: cols } );
	};

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		try {
			if ( editing.id ) {
				await apiPut( `/tables/${ editing.id }`, editing as Record<string, unknown> );
			} else {
				await apiPost( '/tables', editing as Record<string, unknown> );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Custom table schema saved and provisioned via dbDelta().', 'alkamy-custom-types' ) } );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save custom table.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Custom Tables', 'alkamy-custom-types' ) }
				subTitle={ __( 'Design HPOS-style custom InnoDB tables with typed indexed columns, instant REST APIs, and WPDS DataViews.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'tables', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button
						variant="primary"
						size="compact"
						onClick={ () => setEditing( JSON.parse( JSON.stringify( EMPTY_TABLE ) ) ) }
					>
						{ __( 'New Custom Table', 'alkamy-custom-types' ) }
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
					title={ editing.id ? __( 'Edit Custom Table Schema', 'alkamy-custom-types' ) : __( 'New HPOS Custom Table', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="large"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Plural Label', 'alkamy-custom-types' ) }
							value={ editing.plural_label ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 32 )
									: editing.slug ?? '';
								setEditing( { ...editing, plural_label: val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Singular Label', 'alkamy-custom-types' ) }
							value={ editing.singular_label ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, singular_label: val } ) }
						/>
						<TextControl
							label={ __( 'Entity Slug (becomes wp_alkamy_entity_<slug>)', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							disabled={ Boolean( editing.id ) }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_]/g, '' ).slice( 0, 32 ) } ) }
						/>
						<SelectField
							label={ __( 'Status', 'alkamy-custom-types' ) }
							value={ editing.status ?? 'active' }
							options={ [
								{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
								{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
							] }
							onChange={ ( val ) => setEditing( { ...editing, status: val as 'active' | 'paused' } ) }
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
						<strong style={ { fontSize: '13px' } }>{ __( 'Typed Columns', 'alkamy-custom-types' ) }</strong>
						<Button
							variant="secondary"
							size="compact"
							onClick={ () =>
								setEditing( {
									...editing,
									columns: [
										...( editing.columns ?? [] ),
										{ name: `col_${ ( editing.columns?.length ?? 0 ) + 1 }`, label: 'New Column', type: 'string', indexed: false, show_in_view: true },
									],
								} )
							}
						>
							{ __( 'Add column', 'alkamy-custom-types' ) }
						</Button>
					</div>
					{ ( editing.columns ?? [] ).map( ( col, idx ) => (
						<div key={ idx } className="alkamy-ct-builder-row">
							<TextControl
								label={ __( 'Label', 'alkamy-custom-types' ) }
								value={ col.label }
								onChange={ ( val ) => {
									const nextName = col.name.startsWith( 'col_' )
										? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
										: col.name;
									updateCol( idx, { label: val, name: nextName || col.name } );
								} }
							/>
							<TextControl
								label={ __( 'Column Name', 'alkamy-custom-types' ) }
								value={ col.name }
								onChange={ ( val ) => updateCol( idx, { name: val.toLowerCase().replace( /[^a-z0-9_]/g, '' ) } ) }
							/>
							<SelectField
								label={ __( 'SQL Type', 'alkamy-custom-types' ) }
								value={ col.type }
								options={ COL_TYPES }
								onChange={ ( val ) => updateCol( idx, { type: val as TableColumnDef['type'] } ) }
							/>
							<Button
								icon={ trash }
								size="small"
								isDestructive
								label={ __( 'Remove column', 'alkamy-custom-types' ) }
								onClick={ () =>
									setEditing( {
										...editing,
										columns: ( editing.columns ?? [] ).filter( ( _, i ) => i !== idx ),
									} )
								}
							/>
							<div className="alkamy-ct-builder-subrow">
								<ToggleControl
									label={ __( 'Required', 'alkamy-custom-types' ) }
									checked={ Boolean( col.required ) }
									onChange={ ( v ) => updateCol( idx, { required: v } ) }
								/>
								<ToggleControl
									label={ __( 'Indexed', 'alkamy-custom-types' ) }
									checked={ Boolean( col.indexed ) }
									onChange={ ( v ) => updateCol( idx, { indexed: v } ) }
								/>
								<ToggleControl
									label={ __( 'Unique', 'alkamy-custom-types' ) }
									checked={ Boolean( col.unique ) }
									onChange={ ( v ) => updateCol( idx, { unique: v } ) }
								/>
								{ col.type === 'enum' && (
									<TextControl
										label={ __( 'Allowed values (comma-separated)', 'alkamy-custom-types' ) }
										value={ ( col.choices ?? [] ).join( ', ' ) }
										onChange={ ( val ) => updateCol( idx, { choices: val.split( ',' ).map( ( s ) => s.trim() ).filter( Boolean ) } ) }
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
							{ __( 'Save & Provision Table', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }
			<PluginFooter version={ boot.version } />
		</div>
	);
}
