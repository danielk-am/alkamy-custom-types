import { useEffect, useState } from '@wordpress/element';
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
import { moreVertical } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type { BootConfig, EditorContextPayload, TaxonomyItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, StatusBadge } from '../components/SelectField';

type TaxTab = 'general' | 'labels' | 'visibility' | 'urls' | 'rest';

const EMPTY_TAX: Partial<TaxonomyItem> = {
	slug: '',
	singular_label: '',
	plural_label: '',
	description: '',
	status: 'active',
	object_types: [ 'post' ],
	is_public: 1,
	show_in_rest: 1,
	hierarchical: 1,
	show_admin_column: 1,
	labels: {},
	rewrite: { slug: '', with_front: true, hierarchical: false },
	args: {
		show_ui: true,
		show_in_menu: true,
		show_in_quick_edit: true,
		show_tagcloud: true,
		sort: false,
		query_var: true,
		default_term_name: '',
		default_term_slug: '',
		rest_base: '',
	},
};

function defaultTaxLabels( singular: string, plural: string ): Record<string, string> {
	const s = singular || 'Term';
	const p = plural || 'Terms';
	return {
		menu_name: p,
		all_items: `All ${ p }`,
		edit_item: `Edit ${ s }`,
		update_item: `Update ${ s }`,
		add_new_item: `Add New ${ s }`,
		new_item_name: `New ${ s } Name`,
		search_items: `Search ${ p }`,
	};
}

export function TaxonomyEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ item, setItem ] = useState<Partial<TaxonomyItem>>( JSON.parse( JSON.stringify( EMPTY_TAX ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ showAdvanced, setShowAdvanced ] = useState( false );
	const [ advTab, setAdvTab ] = useState<TaxTab>( 'general' );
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
					const existing = await apiGet<TaxonomyItem>( `/taxonomies/${ initialId }` );
					if ( ! cancelled ) {
						setItem( {
							...EMPTY_TAX,
							...existing,
							rewrite: { ...EMPTY_TAX.rewrite, ...( existing.rewrite ?? {} ) },
							args: { ...( EMPTY_TAX.args ?? {} ), ...( existing.args ?? {} ) },
							labels: existing.labels ?? {},
						} );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load taxonomy.', 'alkamy-custom-types' ) } );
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

	const setArg = ( k: string, v: unknown ) => setItem( ( p ) => ( { ...p, args: { ...( p.args ?? {} ), [ k ]: v } } ) );
	const setLabel = ( k: string, v: string ) => setItem( ( p ) => ( { ...p, labels: { ...( p.labels ?? {} ), [ k ]: v } } ) );

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			if ( itemId > 0 ) {
				const updated = await apiPut<TaxonomyItem>( `/taxonomies/${ itemId }`, item as Record<string, unknown> );
				setItem( updated );
				setNotice( { status: 'success', message: __( 'Taxonomy saved.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<TaxonomyItem>( '/taxonomies', item as Record<string, unknown> );
				setItemId( created.id );
				setItem( created );
				window.history.replaceState( null, '', `${ boot.urls.taxonomyEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Taxonomy created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save taxonomy.', 'alkamy-custom-types' ) } );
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
			await apiDelete( `/taxonomies/${ itemId }` );
			window.location.href = boot.urls.taxonomies;
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete taxonomy.', 'alkamy-custom-types' ) } );
			setDeleting( false );
			setConfirmOpen( false );
		}
	};

	const rewriteSlug = item.rewrite?.slug || item.slug || 'taxonomy';
	const siteUrl = context?.site_url ?? 'https://example.test/';
	const tabs: Array<{ id: TaxTab; label: string }> = [
		{ id: 'general', label: __( 'General', 'alkamy-custom-types' ) },
		{ id: 'labels', label: __( 'Labels', 'alkamy-custom-types' ) },
		{ id: 'visibility', label: __( 'Visibility', 'alkamy-custom-types' ) },
		{ id: 'urls', label: __( 'URLs', 'alkamy-custom-types' ) },
		{ id: 'rest', label: __( 'REST API', 'alkamy-custom-types' ) },
	];

	const heading = item.plural_label || ( itemId > 0 ? __( 'Edit Taxonomy', 'alkamy-custom-types' ) : __( 'New Taxonomy', 'alkamy-custom-types' ) );

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				ariaLabel={ heading }
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.taxonomies }>{ __( 'Taxonomies', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ heading }</h1>
					</nav>
				}
				badges={ <StatusBadge status={ item.status ?? 'active' } /> }
				subTitle={ __( 'Attach hierarchical categories or flat tags to any core or custom post type.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu icon={ moreVertical } label={ __( 'Taxonomy actions', 'alkamy-custom-types' ) } toggleProps={ { size: 'compact' } }>
							{ ( { onClose } ) => (
								<>
									<MenuGroup>
										<MenuItem href={ boot.urls.taxonomies }>{ __( 'Back to Taxonomies', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); setConfirmOpen( true ); } }>
												{ __( 'Delete Taxonomy', 'alkamy-custom-types' ) }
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
						<span>{ __( 'Loading taxonomy…', 'alkamy-custom-types' ) }</span>
					</div>
				) : (
					<div className="alkamy-ct-workspace">
						<div className="alkamy-ct-workspace__main">
							<section className="alkamy-ct-editor-section">
								<h2 className="alkamy-ct-section-title">{ __( 'Basic Settings', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Plural Label', 'alkamy-custom-types' ) }
										placeholder="Industries"
										value={ item.plural_label ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! item.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 32 )
													: item.slug ?? '';
											setItem( { ...item, plural_label: val, slug: autoSlug } );
										} }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Singular Label', 'alkamy-custom-types' ) }
										placeholder="Industry"
										value={ item.singular_label ?? '' }
										onChange={ ( val ) => setItem( { ...item, singular_label: val } ) }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Taxonomy Key', 'alkamy-custom-types' ) }
										help={ __( 'Max 32 characters. Lowercase letters, numbers, and underscores only.', 'alkamy-custom-types' ) }
										value={ item.slug ?? '' }
										onChange={ ( val ) => setItem( { ...item, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ).slice( 0, 32 ) } ) }
									/>
									<SelectField
										label={ __( 'Status', 'alkamy-custom-types' ) }
										value={ item.status ?? 'active' }
										options={ [
											{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
											{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
										] }
										onChange={ ( val ) => setItem( { ...item, status: val as 'active' | 'paused' } ) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Public', 'alkamy-custom-types' ) }
										checked={ Boolean( item.is_public ) }
										onChange={ ( v ) => setItem( { ...item, is_public: v ? 1 : 0 } ) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Hierarchical', 'alkamy-custom-types' ) }
										help={ __( 'Allow parent and child terms, like Categories.', 'alkamy-custom-types' ) }
										checked={ Boolean( item.hierarchical ) }
										onChange={ ( v ) => setItem( { ...item, hierarchical: v ? 1 : 0 } ) }
									/>
									<div className="alkamy-ct-form-grid--full">
										<fieldset className="alkamy-ct-fieldset">
											<legend>{ __( 'Post Types', 'alkamy-custom-types' ) }</legend>
											<div className="alkamy-ct-checkbox-grid">
												{ ( context?.wp_post_types ?? [] ).map( ( pt ) => {
													const list = item.object_types ?? [];
													return (
														<CheckboxControl
															key={ pt.slug }
															__nextHasNoMarginBottom
															label={ `${ pt.label } (${ pt.slug })` }
															checked={ list.includes( pt.slug ) }
															onChange={ ( next ) =>
																setItem( {
																	...item,
																	object_types: next ? [ ...list, pt.slug ] : list.filter( ( s ) => s !== pt.slug ),
																} )
															}
														/>
													);
												} ) }
											</div>
										</fieldset>
									</div>
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<ToggleControl
									__nextHasNoMarginBottom
									label={ __( 'Advanced Settings', 'alkamy-custom-types' ) }
									help={ __( 'Customize default terms, labels, admin visibility, URLs, and REST API.', 'alkamy-custom-types' ) }
									checked={ showAdvanced }
									onChange={ setShowAdvanced }
								/>
								{ showAdvanced && (
									<div className="alkamy-ct-adv-panel">
										<div className="alkamy-ct-tabs-bar alkamy-ct-tabs-bar--inline" role="tablist">
											{ tabs.map( ( t ) => (
												<button
													key={ t.id }
													type="button"
													role="tab"
													aria-selected={ advTab === t.id }
													className={ `alkamy-ct-tab-btn ${ advTab === t.id ? 'is-active' : '' }` }
													onClick={ () => setAdvTab( t.id ) }
												>
													{ t.label }
												</button>
											) ) }
										</div>
										<div className="alkamy-ct-adv-body">
											{ advTab === 'general' && (
												<div className="alkamy-ct-form-grid">
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'Default Term Name', 'alkamy-custom-types' ) }
														value={ String( item.args?.default_term_name ?? '' ) }
														onChange={ ( v ) => setArg( 'default_term_name', v ) }
													/>
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'Default Term Slug', 'alkamy-custom-types' ) }
														value={ String( item.args?.default_term_slug ?? '' ) }
														onChange={ ( v ) => setArg( 'default_term_slug', v ) }
													/>
													<div className="alkamy-ct-form-grid--full">
														<TextareaControl
															__nextHasNoMarginBottom
															label={ __( 'Description', 'alkamy-custom-types' ) }
															value={ item.description ?? '' }
															onChange={ ( v ) => setItem( { ...item, description: v } ) }
														/>
													</div>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Sort Terms by Assignment Order', 'alkamy-custom-types' ) }
														checked={ Boolean( item.args?.sort ) }
														onChange={ ( v ) => setArg( 'sort', v ) }
													/>
												</div>
											) }
											{ advTab === 'labels' && (
												<div>
													<div style={ { display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' } }>
														<Button
															variant="secondary"
															size="compact"
															onClick={ () => setItem( { ...item, labels: defaultTaxLabels( item.singular_label ?? '', item.plural_label ?? '' ) } ) }
														>
															{ __( 'Reset labels', 'alkamy-custom-types' ) }
														</Button>
													</div>
													<div className="alkamy-ct-form-grid">
														{ Object.entries( defaultTaxLabels( item.singular_label ?? '', item.plural_label ?? '' ) ).map( ( [ k, ph ] ) => (
															<TextControl
																key={ k }
																__next40pxDefaultSize
																__nextHasNoMarginBottom
																label={ k.replace( /_/g, ' ' ).replace( /\b\w/g, ( c ) => c.toUpperCase() ) }
																placeholder={ ph }
																value={ item.labels?.[ k ] ?? '' }
																onChange={ ( v ) => setLabel( k, v ) }
															/>
														) ) }
													</div>
												</div>
											) }
											{ advTab === 'visibility' && (
												<div className="alkamy-ct-form-grid">
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Show in WordPress Admin', 'alkamy-custom-types' ) } checked={ item.args?.show_ui !== false } onChange={ ( v ) => setArg( 'show_ui', v ) } />
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Show in Admin Menu', 'alkamy-custom-types' ) } checked={ item.args?.show_in_menu !== false } onChange={ ( v ) => setArg( 'show_in_menu', v ) } />
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Show Column in Post List', 'alkamy-custom-types' ) } checked={ Boolean( item.show_admin_column ) } onChange={ ( v ) => setItem( { ...item, show_admin_column: v ? 1 : 0 } ) } />
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Show in Quick Edit', 'alkamy-custom-types' ) } checked={ item.args?.show_in_quick_edit !== false } onChange={ ( v ) => setArg( 'show_in_quick_edit', v ) } />
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Show in Tag Cloud', 'alkamy-custom-types' ) } checked={ item.args?.show_tagcloud !== false } onChange={ ( v ) => setArg( 'show_tagcloud', v ) } />
												</div>
											) }
											{ advTab === 'urls' && (
												<div className="alkamy-ct-form-grid">
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'URL Rewrite Slug', 'alkamy-custom-types' ) }
														placeholder={ item.slug || 'industry' }
														value={ item.rewrite?.slug ?? '' }
														onChange={ ( v ) => setItem( { ...item, rewrite: { ...( item.rewrite ?? {} ), slug: v } } ) }
													/>
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Include Blog Prefix in URL', 'alkamy-custom-types' ) } checked={ item.rewrite?.with_front !== false } onChange={ ( v ) => setItem( { ...item, rewrite: { ...( item.rewrite ?? {} ), with_front: v } } ) } />
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Hierarchical Term URLs', 'alkamy-custom-types' ) } checked={ Boolean( item.rewrite?.hierarchical ) } onChange={ ( v ) => setItem( { ...item, rewrite: { ...( item.rewrite ?? {} ), hierarchical: v } } ) } />
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Allow URL Queries', 'alkamy-custom-types' ) } checked={ item.args?.query_var !== false } onChange={ ( v ) => setArg( 'query_var', v ) } />
												</div>
											) }
											{ advTab === 'rest' && (
												<div className="alkamy-ct-form-grid">
													<ToggleControl __nextHasNoMarginBottom label={ __( 'Show in REST API', 'alkamy-custom-types' ) } checked={ Boolean( item.show_in_rest ) } onChange={ ( v ) => setItem( { ...item, show_in_rest: v ? 1 : 0 } ) } />
													<TextControl __next40pxDefaultSize __nextHasNoMarginBottom label={ __( 'REST Base Slug', 'alkamy-custom-types' ) } placeholder={ item.slug || 'industry' } value={ String( item.args?.rest_base ?? '' ) } onChange={ ( v ) => setArg( 'rest_base', v ) } />
												</div>
											) }
										</div>
									</div>
								) }
							</section>
						</div>

						<aside className="alkamy-ct-workspace__aside">
							<div className="alkamy-ct-workspace__sticky">
								<div className="alkamy-ct-aside-section">
									<div className="alkamy-ct-preview-card__header" style={ { marginBottom: 0 } }>
										<h2 className="alkamy-ct-preview-card__eyebrow">{ __( 'Summary', 'alkamy-custom-types' ) }</h2>
										<StatusBadge status={ item.status ?? 'active' } />
									</div>
									<dl className="alkamy-ct-summary-dl">
										<dt>{ __( 'Term Archive URL', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ `${ siteUrl }${ rewriteSlug }/sample-term/` }</code></dd>
										<dt>{ __( 'REST API URL', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ item.show_in_rest ? `/wp-json/wp/v2/${ ( item.args?.rest_base as string ) || item.slug || '...' }` : __( 'Disabled', 'alkamy-custom-types' ) }</code></dd>
										<dt>{ __( 'Attached Post Types', 'alkamy-custom-types' ) }</dt>
										<dd>{ ( item.object_types ?? [] ).join( ', ' ) || '—' }</dd>
									</dl>
								</div>
							</div>
						</aside>
					</div>
				) }
			</Page>
			<PluginFooter version={ boot.version } />
			{ confirmOpen && (
				<ConfirmDeleteModal
					title={ __( 'Delete Taxonomy', 'alkamy-custom-types' ) }
					message={ `${ __( 'Delete', 'alkamy-custom-types' ) } “${ item.plural_label || item.slug }”? ${ __( 'This cannot be undone.', 'alkamy-custom-types' ) }` }
					busy={ deleting }
					onConfirm={ handleDelete }
					onCancel={ () => setConfirmOpen( false ) }
				/>
			) }
		</div>
	);
}
