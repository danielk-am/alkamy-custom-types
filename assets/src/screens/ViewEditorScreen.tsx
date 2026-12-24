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
import { arrowDown, arrowUp, moreVertical } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type { BootConfig, EditorContextPayload, SavedViewItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, type SelectOption } from '../components/SelectField';

interface TargetFieldOption {
	key: string;
	label: string;
}

const EMPTY_VIEW: Partial<SavedViewItem> = {
	slug: '',
	title: '',
	target_kind: 'post_type',
	target_slug: 'post',
	is_default: 0,
	layout_type: 'table',
	columns: [ 'title', 'status' ],
	view_config: { per_page: 20, sort_field: 'updated_gmt', sort_direction: 'desc' },
};

export function ViewEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ preset, setPreset ] = useState<Partial<SavedViewItem>>( JSON.parse( JSON.stringify( EMPTY_VIEW ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ targetFields, setTargetFields ] = useState<TargetFieldOption[]>( [] );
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
					const existing = await apiGet<SavedViewItem>( `/views/${ initialId }` );
					if ( ! cancelled ) {
						setPreset( { ...EMPTY_VIEW, ...existing } );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load DataView preset.', 'alkamy-custom-types' ) } );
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

	// Auto-fetch real columns/fields whenever target_kind or target_slug changes.
	useEffect( () => {
		const kind = preset.target_kind ?? 'post_type';
		const slug = preset.target_slug ?? '';
		if ( ! slug ) {
			setTargetFields( [] );
			return;
		}
		let cancelled = false;
		apiGet<{ fields: Array<{ name: string; label: string }> }>( `/records/${ kind }/${ slug }/schema` )
			.then( ( res ) => {
				if ( cancelled ) {
					return;
				}
				const base: TargetFieldOption[] = kind === 'post_type'
					? [ { key: 'title', label: 'Title' }, { key: 'status', label: 'Status' } ]
					: [ { key: 'id', label: 'ID' }, { key: 'status', label: 'Status' } ];
				const dynamic = ( res.fields ?? [] ).map( ( f ) => ( { key: f.name, label: f.label || f.name } ) );
				setTargetFields( [ ...base, ...dynamic, { key: 'updated_gmt', label: 'Updated (UTC)' } ] );
			} )
			.catch( () => {
				if ( ! cancelled ) {
					setTargetFields( [ { key: 'title', label: 'Title' }, { key: 'status', label: 'Status' }, { key: 'updated_gmt', label: 'Updated (UTC)' } ] );
				}
			} );
		return () => {
			cancelled = true;
		};
	}, [ preset.target_kind, preset.target_slug ] );

	const targetOptions = useMemo<SelectOption[]>( () => {
		if ( preset.target_kind === 'custom_table' ) {
			return ( context?.tables ?? [] ).map( ( t ) => ( { key: t.slug, name: `${ t.plural_label } (${ t.table_name })` } ) );
		}
		return ( context?.wp_post_types ?? [] ).map( ( p ) => ( { key: p.slug, name: `${ p.label } (${ p.slug })` } ) );
	}, [ context, preset.target_kind ] );

	const selectedCols = preset.columns ?? [];

	const toggleCol = ( key: string, checked: boolean ) => {
		const next = checked ? [ ...selectedCols.filter( ( c ) => c !== key ), key ] : selectedCols.filter( ( c ) => c !== key );
		setPreset( { ...preset, columns: next } );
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
				setNotice( { status: 'success', message: __( 'DataView preset saved.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<SavedViewItem>( '/views', preset as Record<string, unknown> );
				setItemId( created.id );
				setPreset( created );
				window.history.replaceState( null, '', `${ boot.urls.viewEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'DataView preset created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save DataView preset.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const handleDelete = async () => {
		if ( itemId <= 0 ) {
			return;
		}
		await apiDelete( `/views/${ itemId }` );
		window.location.href = boot.urls.views;
	};

	const labelFor = ( key: string ) => targetFields.find( ( f ) => f.key === key )?.label ?? key;

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.views }>{ __( 'DataViews', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ preset.title || ( itemId > 0 ? __( 'Edit DataView Preset', 'alkamy-custom-types' ) : __( 'New DataView Preset', 'alkamy-custom-types' ) ) }</h1>
					</nav>
				}
				subTitle={ __( 'Pick a Post Type or Custom Table, choose and order visible columns, and preview the live DataView layout.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu icon={ moreVertical } label={ __( 'DataView actions', 'alkamy-custom-types' ) } toggleProps={ { size: 'compact' } }>
							{ ( { onClose } ) => (
								<>
									<MenuGroup>
										{ preset.target_slug && (
											<MenuItem href={ `${ boot.recordsUrl }&kind=${ encodeURIComponent( preset.target_kind ?? 'post_type' ) }&target=${ encodeURIComponent( preset.target_slug ) }` }>
												{ __( 'Launch Live DataView', 'alkamy-custom-types' ) }
											</MenuItem>
										) }
										<MenuItem href={ boot.urls.views }>{ __( 'All DataView Presets', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); handleDelete(); } }>
												{ __( 'Delete Preset', 'alkamy-custom-types' ) }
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
								<h2 className="alkamy-ct-section-title">{ __( 'Preset & Target', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										label={ __( 'Preset Title', 'alkamy-custom-types' ) }
										value={ preset.title ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! preset.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' )
													: preset.slug ?? '';
											setPreset( { ...preset, title: val, slug: autoSlug } );
										} }
									/>
									<TextControl label={ __( 'Slug', 'alkamy-custom-types' ) } value={ preset.slug ?? '' } onChange={ ( v ) => setPreset( { ...preset, slug: v.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) } />
									<SelectField
										label={ __( 'Target Kind', 'alkamy-custom-types' ) }
										value={ preset.target_kind ?? 'post_type' }
										options={ [
											{ key: 'post_type', name: 'Post Type (CPT / Core)' },
											{ key: 'custom_table', name: 'HPOS Custom Table' },
										] }
										onChange={ ( v ) => {
											const firstSlug = v === 'custom_table' ? ( context?.tables?.[ 0 ]?.slug ?? '' ) : ( context?.wp_post_types?.[ 0 ]?.slug ?? 'post' );
											setPreset( { ...preset, target_kind: v as 'post_type' | 'custom_table', target_slug: firstSlug } );
										} }
									/>
									<SelectField
										label={ __( 'Target Entity', 'alkamy-custom-types' ) }
										value={ preset.target_slug ?? '' }
										options={ targetOptions.length ? targetOptions : [ { key: '', name: '— None —' } ] }
										onChange={ ( v ) => setPreset( { ...preset, target_slug: v } ) }
									/>
									<SelectField
										label={ __( 'Default Layout', 'alkamy-custom-types' ) }
										value={ preset.layout_type ?? 'table' }
										options={ [
											{ key: 'table', name: 'Table' },
											{ key: 'grid', name: 'Grid' },
											{ key: 'list', name: 'List' },
										] }
										onChange={ ( v ) => setPreset( { ...preset, layout_type: v as 'table' | 'grid' | 'list' } ) }
									/>
									<ToggleControl
										label={ __( 'Use as Default View for Target', 'alkamy-custom-types' ) }
										checked={ Boolean( preset.is_default ) }
										onChange={ ( v ) => setPreset( { ...preset, is_default: v ? 1 : 0 } ) }
									/>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'Available Fields & Columns', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-checkbox-grid" style={ { marginBottom: '16px' } }>
									{ targetFields.map( ( f ) => (
										<CheckboxControl
											key={ f.key }
											label={ `${ f.label } (${ f.key })` }
											checked={ selectedCols.includes( f.key ) }
											onChange={ ( v ) => toggleCol( f.key, v ) }
										/>
									) ) }
								</div>

								<h2 className="alkamy-ct-section-title">{ __( 'Column Display Order', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-field-stack">
									{ selectedCols.map( ( colKey, idx ) => (
										<div key={ colKey } className="alkamy-ct-field-item">
											<div className="alkamy-ct-field-item__bar">
												<div className="alkamy-ct-field-item__summary">
													<span className="alkamy-ct-order-num">{ idx + 1 }</span>
													<strong>{ labelFor( colKey ) }</strong>
													<code className="alkamy-ct-code">{ colKey }</code>
												</div>
												<div className="alkamy-ct-field-item__controls">
													<Button icon={ arrowUp } size="small" disabled={ idx === 0 } label={ __( 'Move up', 'alkamy-custom-types' ) } onClick={ () => moveCol( idx, -1 ) } />
													<Button icon={ arrowDown } size="small" disabled={ idx === selectedCols.length - 1 } label={ __( 'Move down', 'alkamy-custom-types' ) } onClick={ () => moveCol( idx, 1 ) } />
												</div>
											</div>
										</div>
									) ) }
								</div>
							</section>
						</div>

						<aside className="alkamy-ct-workspace__aside">
							<div className="alkamy-ct-workspace__sticky">
								<div className="alkamy-ct-preview-card">
									<div className="alkamy-ct-preview-card__header">
										<span className="alkamy-ct-preview-card__eyebrow">{ __( 'Live Column Preview', 'alkamy-custom-types' ) }</span>
										<span className="alkamy-ct-pill">{ preset.layout_type ?? 'table' }</span>
									</div>
									<div className="alkamy-ct-view-preview-table">
										<div className="alkamy-ct-view-preview-head">
											{ selectedCols.map( ( c ) => (
												<span key={ c }>{ labelFor( c ) }</span>
											) ) }
										</div>
										<div className="alkamy-ct-view-preview-row">
											{ selectedCols.map( ( c ) => (
												<span key={ c }>Sample</span>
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
												{ __( 'Launch Live DataView', 'alkamy-custom-types' ) }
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
		</div>
	);
}
