import { useEffect, useMemo, useState } from '@wordpress/element';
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
import { arrowDown, arrowUp, chevronDown, chevronRight, Icon, moreVertical, plus, trash } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type { BootConfig, CustomTableItem, EditorContextPayload, TableColumnDef } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, StatusBadge, type SelectOption } from '../components/SelectField';

const COL_TYPES: SelectOption[] = [
	{ key: 'string', name: __( 'Short Text', 'alkamy-custom-types' ) },
	{ key: 'text', name: __( 'Long Text', 'alkamy-custom-types' ) },
	{ key: 'integer', name: __( 'Whole Number', 'alkamy-custom-types' ) },
	{ key: 'decimal', name: __( 'Decimal Number', 'alkamy-custom-types' ) },
	{ key: 'boolean', name: __( 'Yes / No', 'alkamy-custom-types' ) },
	{ key: 'date', name: __( 'Date', 'alkamy-custom-types' ) },
	{ key: 'datetime', name: __( 'Date & Time', 'alkamy-custom-types' ) },
	{ key: 'enum', name: __( 'Choice List', 'alkamy-custom-types' ) },
	{ key: 'json', name: __( 'JSON Data', 'alkamy-custom-types' ) },
];

const SQL_TYPE_MAP: Record<TableColumnDef['type'], string> = {
	string: "VARCHAR(255) NOT NULL DEFAULT ''",
	text: 'LONGTEXT NOT NULL',
	integer: 'BIGINT NOT NULL DEFAULT 0',
	decimal: 'DECIMAL(18,4) NOT NULL DEFAULT 0.0000',
	boolean: 'TINYINT(1) NOT NULL DEFAULT 0',
	date: 'DATE DEFAULT NULL',
	datetime: 'DATETIME DEFAULT NULL',
	enum: "VARCHAR(64) NOT NULL DEFAULT ''",
	json: 'LONGTEXT NOT NULL',
};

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

export function TableEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ table, setTable ] = useState<Partial<CustomTableItem>>( JSON.parse( JSON.stringify( EMPTY_TABLE ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ expandedIdx, setExpandedIdx ] = useState<number | null>( 0 );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ syncing, setSyncing ] = useState( false );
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
					const existing = await apiGet<CustomTableItem>( `/tables/${ initialId }` );
					if ( ! cancelled ) {
						setTable( { ...EMPTY_TABLE, ...existing } );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load custom table.', 'alkamy-custom-types' ) } );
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

	const columns = table.columns ?? [];
	const prefix = context?.table_prefix ?? 'wp_alkamy_entity_';
	const resolvedTableName = table.table_name || `${ prefix }${ table.slug || 'table' }`;

	const liveDdl = useMemo( () => {
		const lines = [
			'  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT',
			"  status VARCHAR(24) NOT NULL DEFAULT 'active'",
			'  author_id BIGINT UNSIGNED NOT NULL DEFAULT 0',
		];
		const keys = [
			'  PRIMARY KEY  (id)',
			'  KEY status_created (status,created_gmt)',
			'  KEY author_status (author_id,status)',
		];
		columns.forEach( ( col ) => {
			if ( ! col.name ) {
				return;
			}
			lines.push( `  ${ col.name } ${ SQL_TYPE_MAP[ col.type ] ?? SQL_TYPE_MAP.string }` );
			if ( col.unique ) {
				keys.push( `  UNIQUE KEY uniq_${ col.name } (${ col.type === 'string' ? `${ col.name }(191)` : col.name })` );
			} else if ( col.indexed ) {
				keys.push( `  KEY idx_${ col.name } (${ col.type === 'string' ? `${ col.name }(191)` : col.name })` );
			}
		} );
		lines.push( "  created_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00'" );
		lines.push( "  updated_gmt DATETIME NOT NULL DEFAULT '0000-00-00 00:00:00'" );
		return `CREATE TABLE ${ resolvedTableName } (\n${ [ ...lines, ...keys ].join( ',\n' ) }\n) ENGINE=InnoDB;`;
	}, [ columns, resolvedTableName ] );

	const updateCol = ( idx: number, patch: Partial<TableColumnDef> ) => {
		const next = [ ...columns ];
		next[ idx ] = { ...next[ idx ], ...patch };
		setTable( { ...table, columns: next } );
	};

	const moveCol = ( idx: number, dir: -1 | 1 ) => {
		const target = idx + dir;
		if ( target < 0 || target >= columns.length ) {
			return;
		}
		const next = [ ...columns ];
		const tmp = next[ idx ];
		next[ idx ] = next[ target ];
		next[ target ] = tmp;
		setTable( { ...table, columns: next } );
		setExpandedIdx( target );
	};

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			if ( itemId > 0 ) {
				const updated = await apiPut<CustomTableItem>( `/tables/${ itemId }`, table as Record<string, unknown> );
				setTable( updated );
				setNotice( { status: 'success', message: __( 'Custom table saved and database table updated.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<CustomTableItem>( '/tables', table as Record<string, unknown> );
				setItemId( created.id );
				setTable( created );
				window.history.replaceState( null, '', `${ boot.urls.tableEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Custom table created and ready to use.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save custom table.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const handleProvision = async () => {
		if ( ! table.slug ) {
			return;
		}
		setSyncing( true );
		setNotice( null );
		try {
			await apiPost( `/tables/${ table.slug }/provision` );
			setNotice( { status: 'success', message: `${ __( 'Database table updated:', 'alkamy-custom-types' ) } ${ resolvedTableName }` } );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not update database table.', 'alkamy-custom-types' ) } );
		} finally {
			setSyncing( false );
		}
	};

	const handleDelete = async () => {
		if ( itemId <= 0 ) {
			return;
		}
		setDeleting( true );
		try {
			await apiDelete( `/tables/${ itemId }` );
			window.location.href = boot.urls.tables;
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete custom table.', 'alkamy-custom-types' ) } );
			setDeleting( false );
			setConfirmOpen( false );
		}
	};

	const heading = table.plural_label || ( itemId > 0 ? __( 'Edit Custom Table', 'alkamy-custom-types' ) : __( 'New Custom Table', 'alkamy-custom-types' ) );
	const recordCount = table.row_count ?? 0;

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				ariaLabel={ heading }
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.tables }>{ __( 'Custom Tables', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ heading }</h1>
					</nav>
				}
				badges={ <StatusBadge status={ table.status ?? 'active' } /> }
				subTitle={ __( 'Define your table columns and save to create or update the database table.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu icon={ moreVertical } label={ __( 'Table actions', 'alkamy-custom-types' ) } toggleProps={ { size: 'compact' } }>
							{ ( { onClose } ) => (
								<>
									<MenuGroup>
										{ table.slug && itemId > 0 && (
											<MenuItem href={ `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( table.slug ) }` }>
												{ __( 'View records', 'alkamy-custom-types' ) }
											</MenuItem>
										) }
										<MenuItem href={ boot.urls.tables }>{ __( 'Back to Custom Tables', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); setConfirmOpen( true ); } }>
												{ __( 'Delete Custom Table', 'alkamy-custom-types' ) }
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
						<span>{ __( 'Loading custom table…', 'alkamy-custom-types' ) }</span>
					</div>
				) : (
					<div className="alkamy-ct-workspace alkamy-ct-workspace--preview">
						<div className="alkamy-ct-workspace__main">
							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'Details', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Plural Label', 'alkamy-custom-types' ) }
										value={ table.plural_label ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! table.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 32 )
													: table.slug ?? '';
											setTable( { ...table, plural_label: val, slug: autoSlug } );
										} }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Singular Label', 'alkamy-custom-types' ) }
										value={ table.singular_label ?? '' }
										onChange={ ( v ) => setTable( { ...table, singular_label: v } ) }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Table Key', 'alkamy-custom-types' ) }
										help={ `${ __( 'Database table:', 'alkamy-custom-types' ) } ${ resolvedTableName }` }
										disabled={ itemId > 0 }
										value={ table.slug ?? '' }
										onChange={ ( v ) => setTable( { ...table, slug: v.toLowerCase().replace( /[^a-z0-9_]/g, '' ).slice( 0, 32 ) } ) }
									/>
									<SelectField
										label={ __( 'Status', 'alkamy-custom-types' ) }
										value={ table.status ?? 'active' }
										options={ [
											{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
											{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
										] }
										onChange={ ( v ) => setTable( { ...table, status: v as 'active' | 'paused' } ) }
									/>
									<div className="alkamy-ct-form-grid--full">
										<TextareaControl __nextHasNoMarginBottom label={ __( 'Description', 'alkamy-custom-types' ) } rows={ 2 } value={ table.description ?? '' } onChange={ ( v ) => setTable( { ...table, description: v } ) } />
									</div>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<div className="alkamy-ct-section-head">
									<h2 className="alkamy-ct-section-title">
										{ __( 'Columns', 'alkamy-custom-types' ) }
									</h2>
									<Button
										variant="secondary"
										size="compact"
										icon={ plus }
										iconSize={ 16 }
										onClick={ () => {
											const next: TableColumnDef = {
												name: `col_${ columns.length + 1 }`,
												label: `Column ${ columns.length + 1 }`,
												type: 'string',
												indexed: false,
												show_in_view: true,
											};
											setTable( { ...table, columns: [ ...columns, next ] } );
											setExpandedIdx( columns.length );
										} }
									>
										{ __( 'Add column', 'alkamy-custom-types' ) }
									</Button>
								</div>

								<div className="alkamy-ct-field-stack">
									{ columns.map( ( col, idx ) => {
										const open = expandedIdx === idx;
										const colTitle = col.label || col.name;
										return (
											<div key={ `${ col.name }-${ idx }` } className="alkamy-ct-field-item">
												<div className="alkamy-ct-field-item__bar">
													<button
														type="button"
														aria-expanded={ open }
														className="alkamy-ct-field-item__summary"
														onClick={ () => setExpandedIdx( open ? null : idx ) }
													>
														<span className="alkamy-ct-field-item__chevron" aria-hidden="true">
															<Icon icon={ open ? chevronDown : chevronRight } size={ 16 } />
														</span>
														<span className="alkamy-ct-order-num">{ idx + 1 }</span>
														<strong className="alkamy-ct-field-item__label">{ colTitle }</strong>
														<code className="alkamy-ct-code">{ col.name }</code>
														<span className="alkamy-ct-pill">{ col.type }</span>
														{ col.unique && <span className="alkamy-ct-pill">{ __( 'Unique', 'alkamy-custom-types' ) }</span> }
														{ ! col.unique && col.indexed && <span className="alkamy-ct-pill">{ __( 'Indexed', 'alkamy-custom-types' ) }</span> }
														{ col.required && <span className="alkamy-ct-pill">{ __( 'Required', 'alkamy-custom-types' ) }</span> }
													</button>
													<div className="alkamy-ct-field-item__controls">
														<Button icon={ arrowUp } size="small" disabled={ idx === 0 } label={ `${ __( 'Move up:', 'alkamy-custom-types' ) } ${ colTitle }` } onClick={ () => moveCol( idx, -1 ) } />
														<Button icon={ arrowDown } size="small" disabled={ idx === columns.length - 1 } label={ `${ __( 'Move down:', 'alkamy-custom-types' ) } ${ colTitle }` } onClick={ () => moveCol( idx, 1 ) } />
														<Button icon={ trash } size="small" isDestructive label={ `${ __( 'Remove column:', 'alkamy-custom-types' ) } ${ colTitle }` } onClick={ () => { setTable( { ...table, columns: columns.filter( ( _, i ) => i !== idx ) } ); setExpandedIdx( null ); } } />
													</div>
												</div>

												{ open && (
													<div className="alkamy-ct-field-item__body">
														<div className="alkamy-ct-form-grid">
															<TextControl
																__next40pxDefaultSize
																__nextHasNoMarginBottom
																label={ __( 'Column Label', 'alkamy-custom-types' ) }
																value={ col.label }
																onChange={ ( val ) => {
																	const autoName = col.name.startsWith( 'col_' )
																		? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
																		: col.name;
																	updateCol( idx, { label: val, name: autoName || col.name } );
																} }
															/>
															<TextControl __next40pxDefaultSize __nextHasNoMarginBottom label={ __( 'Column Key', 'alkamy-custom-types' ) } value={ col.name } onChange={ ( v ) => updateCol( idx, { name: v.toLowerCase().replace( /[^a-z0-9_]/g, '' ) } ) } />
															<SelectField label={ __( 'Column Type', 'alkamy-custom-types' ) } value={ col.type } options={ COL_TYPES } onChange={ ( v ) => updateCol( idx, { type: v as TableColumnDef['type'] } ) } />
															<TextControl __next40pxDefaultSize __nextHasNoMarginBottom label={ __( 'Default Value', 'alkamy-custom-types' ) } value={ col.default_value ?? '' } onChange={ ( v ) => updateCol( idx, { default_value: v } ) } />
															{ col.type === 'enum' && (
																<div className="alkamy-ct-form-grid--full">
																	<TextControl
																		__next40pxDefaultSize
																		__nextHasNoMarginBottom
																		label={ __( 'Allowed Choices (comma-separated)', 'alkamy-custom-types' ) }
																		value={ ( col.choices ?? [] ).join( ', ' ) }
																		onChange={ ( v ) => updateCol( idx, { choices: v.split( ',' ).map( ( s ) => s.trim() ).filter( Boolean ) } ) }
																	/>
																</div>
															) }
															<ToggleControl __nextHasNoMarginBottom label={ __( 'Required', 'alkamy-custom-types' ) } checked={ Boolean( col.required ) } onChange={ ( v ) => updateCol( idx, { required: v } ) } />
															<ToggleControl
																__nextHasNoMarginBottom
																label={ __( 'Indexed', 'alkamy-custom-types' ) }
																help={ __( 'Speeds up searching and filtering on this column.', 'alkamy-custom-types' ) }
																checked={ Boolean( col.indexed ) }
																onChange={ ( v ) => updateCol( idx, { indexed: v } ) }
															/>
															<ToggleControl
																__nextHasNoMarginBottom
																label={ __( 'Unique values only', 'alkamy-custom-types' ) }
																help={ __( 'Prevent duplicate values in this column.', 'alkamy-custom-types' ) }
																checked={ Boolean( col.unique ) }
																onChange={ ( v ) => updateCol( idx, { unique: v } ) }
															/>
															<ToggleControl __nextHasNoMarginBottom label={ __( 'Show in Admin Views', 'alkamy-custom-types' ) } checked={ col.show_in_view !== false } onChange={ ( v ) => updateCol( idx, { show_in_view: v } ) } />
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
										<h2 className="alkamy-ct-preview-card__eyebrow">{ __( 'SQL Preview', 'alkamy-custom-types' ) }</h2>
										<span className="alkamy-ct-pill">
											{ `${ recordCount } ${ recordCount === 1 ? __( 'record', 'alkamy-custom-types' ) : __( 'records', 'alkamy-custom-types' ) }` }
										</span>
									</div>
									<pre className="alkamy-ct-sql-pre">{ liveDdl }</pre>
									{ itemId > 0 && table.slug && (
										<div style={ { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' } }>
											<Button
												variant="secondary"
												size="compact"
												href={ `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( table.slug ) }` }
											>
												{ __( 'View records', 'alkamy-custom-types' ) }
											</Button>
											<Button variant="tertiary" size="compact" isBusy={ syncing } onClick={ handleProvision }>
												{ __( 'Update table', 'alkamy-custom-types' ) }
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
					title={ __( 'Delete Custom Table', 'alkamy-custom-types' ) }
					message={ `${ __( 'Delete', 'alkamy-custom-types' ) } “${ table.plural_label || table.slug }”? ${ __( 'This removes the table configuration from Custom Types. Existing database rows are not deleted.', 'alkamy-custom-types' ) }` }
					busy={ deleting }
					onConfirm={ handleDelete }
					onCancel={ () => setConfirmOpen( false ) }
				/>
			) }
		</div>
	);
}
