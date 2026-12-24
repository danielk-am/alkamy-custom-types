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
import { ConfirmDeleteModal, SelectField, type SelectOption } from '../components/SelectField';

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

function formatLayout( layout: string ): string {
	if ( layout === 'grid' ) {
		return __( 'Grid', 'alkamy-custom-types' );
	}
	if ( layout === 'list' ) {
		return __( 'List', 'alkamy-custom-types' );
	}
	return __( 'Table', 'alkamy-custom-types' );
}

export function ViewEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ preset, setPreset ] = useState<Partial<SavedViewItem>>( JSON.parse( JSON.stringify( EMPTY_VIEW ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ targetFields, setTargetFields ] = useState<TargetFieldOption[]>( [] );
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
						setPreset( { ...EMPTY_VIEW, ...existing } );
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

	// Auto-fetch columns/fields whenever content source changes.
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
					? [ { key: 'title', label: __( 'Title', 'alkamy-custom-types' ) }, { key: 'status', label: __( 'Status', 'alkamy-custom-types' ) } ]
					: [ { key: 'id', label: __( 'ID', 'alkamy-custom-types' ) }, { key: 'status', label: __( 'Status', 'alkamy-custom-types' ) } ];
				const dynamic = ( res.fields ?? [] ).map( ( f ) => ( { key: f.name, label: f.label || f.name } ) );
				setTargetFields( [ ...base, ...dynamic, { key: 'updated_gmt', label: __( 'Updated (UTC)', 'alkamy-custom-types' ) } ] );
			} )
			.catch( () => {
				if ( ! cancelled ) {
					setTargetFields( [ { key: 'title', label: __( 'Title', 'alkamy-custom-types' ) }, { key: 'status', label: __( 'Status', 'alkamy-custom-types' ) }, { key: 'updated_gmt', label: __( 'Updated (UTC)', 'alkamy-custom-types' ) } ] );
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

	const labelFor = ( key: string ) => targetFields.find( ( f ) => f.key === key )?.label ?? key;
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
				subTitle={ __( 'Choose a content source, select visible columns, and set the default layout.', 'alkamy-custom-types' ) }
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
											setPreset( { ...preset, target_kind: v as 'post_type' | 'custom_table', target_slug: firstSlug } );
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
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Set as default view', 'alkamy-custom-types' ) }
										checked={ Boolean( preset.is_default ) }
										onChange={ ( v ) => setPreset( { ...preset, is_default: v ? 1 : 0 } ) }
									/>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<fieldset className="alkamy-ct-fieldset" style={ { marginBottom: '16px' } }>
									<legend>{ __( 'Visible Columns', 'alkamy-custom-types' ) }</legend>
									<div className="alkamy-ct-checkbox-grid">
										{ targetFields.map( ( f ) => (
											<CheckboxControl
												key={ f.key }
												__nextHasNoMarginBottom
												label={ `${ f.label } (${ f.key })` }
												checked={ selectedCols.includes( f.key ) }
												onChange={ ( v ) => toggleCol( f.key, v ) }
											/>
										) ) }
									</div>
								</fieldset>

								<h2 className="alkamy-ct-section-title">{ __( 'Column Order', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-field-stack">
									{ selectedCols.map( ( colKey, idx ) => {
										const colLabel = labelFor( colKey );
										return (
											<div key={ colKey } className="alkamy-ct-field-item">
												<div className="alkamy-ct-field-item__bar">
													<div className="alkamy-ct-field-item__summary">
														<span className="alkamy-ct-order-num">{ idx + 1 }</span>
														<strong className="alkamy-ct-field-item__label">{ colLabel }</strong>
														<code className="alkamy-ct-code">{ colKey }</code>
													</div>
													<div className="alkamy-ct-field-item__controls">
														<Button
															icon={ arrowUp }
															size="small"
															disabled={ idx === 0 }
															label={ `${ __( 'Move up:', 'alkamy-custom-types' ) } ${ colLabel }` }
															onClick={ () => moveCol( idx, -1 ) }
														/>
														<Button
															icon={ arrowDown }
															size="small"
															disabled={ idx === selectedCols.length - 1 }
															label={ `${ __( 'Move down:', 'alkamy-custom-types' ) } ${ colLabel }` }
															onClick={ () => moveCol( idx, 1 ) }
														/>
													</div>
												</div>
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
									<div className="alkamy-ct-view-preview-table">
										<div className="alkamy-ct-view-preview-head">
											{ selectedCols.map( ( c ) => (
												<span key={ c }>{ labelFor( c ) }</span>
											) ) }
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
