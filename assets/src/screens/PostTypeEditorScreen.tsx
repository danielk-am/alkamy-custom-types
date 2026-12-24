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
import type { BootConfig, EditorContextPayload, PostTypeItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { ConfirmDeleteModal, SelectField, StatusBadge, type SelectOption } from '../components/SelectField';

const SUPPORTS_LIST = [
	{ key: 'title', label: __( 'Title', 'alkamy-custom-types' ) },
	{ key: 'editor', label: __( 'Block Editor', 'alkamy-custom-types' ) },
	{ key: 'thumbnail', label: __( 'Featured Image', 'alkamy-custom-types' ) },
	{ key: 'excerpt', label: __( 'Excerpt', 'alkamy-custom-types' ) },
	{ key: 'custom-fields', label: __( 'Custom Fields', 'alkamy-custom-types' ) },
	{ key: 'author', label: __( 'Author', 'alkamy-custom-types' ) },
	{ key: 'revisions', label: __( 'Revisions', 'alkamy-custom-types' ) },
	{ key: 'page-attributes', label: __( 'Page Attributes', 'alkamy-custom-types' ) },
	{ key: 'comments', label: __( 'Comments', 'alkamy-custom-types' ) },
];

const ICON_OPTIONS: SelectOption[] = [
	{ key: 'dashicons-admin-post', name: __( 'Post (Pin)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-portfolio', name: __( 'Portfolio (Briefcase)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-groups', name: __( 'Team (Groups)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-calendar-alt', name: __( 'Events (Calendar)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-building', name: __( 'Listings (Building)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-book', name: __( 'Knowledge Base (Book)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-cart', name: __( 'Catalog (Cart)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-testimonial', name: __( 'Testimonials (Quote)', 'alkamy-custom-types' ) },
	{ key: 'dashicons-database', name: __( 'Records (Database)', 'alkamy-custom-types' ) },
];

type AdvTab = 'general' | 'labels' | 'visibility' | 'urls' | 'permissions' | 'rest';

const EMPTY_CPT: Partial<PostTypeItem> = {
	slug: '',
	singular_label: '',
	plural_label: '',
	description: '',
	status: 'active',
	menu_icon: 'dashicons-admin-post',
	menu_position: 25,
	is_public: 1,
	show_in_rest: 1,
	has_archive: 1,
	hierarchical: 0,
	supports: [ 'title', 'editor', 'thumbnail', 'custom-fields' ],
	taxonomies: [],
	labels: {},
	rewrite: { slug: '', with_front: true },
	args: {
		exclude_from_search: false,
		show_ui: true,
		show_in_menu: true,
		capability_type: 'post',
		map_meta_cap: true,
		can_export: true,
		delete_with_user: false,
		query_var: true,
		archive_slug: '',
		rest_base: '',
		rest_namespace: 'wp/v2',
	},
};

function buildDefaultLabels( singular: string, plural: string ): Record<string, string> {
	const s = singular || 'Item';
	const p = plural || 'Items';
	return {
		menu_name: p,
		all_items: `All ${ p }`,
		add_new_item: `Add New ${ s }`,
		edit_item: `Edit ${ s }`,
		new_item: `New ${ s }`,
		view_item: `View ${ s }`,
		search_items: `Search ${ p }`,
	};
}

export function PostTypeEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ item, setItem ] = useState<Partial<PostTypeItem>>( JSON.parse( JSON.stringify( EMPTY_CPT ) ) );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ showAdvanced, setShowAdvanced ] = useState( false );
	const [ advTab, setAdvTab ] = useState<AdvTab>( 'general' );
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
					const existing = await apiGet<PostTypeItem>( `/post-types/${ initialId }` );
					if ( ! cancelled ) {
						setItem( {
							...EMPTY_CPT,
							...existing,
							rewrite: { ...EMPTY_CPT.rewrite, ...( existing.rewrite ?? {} ) },
							args: { ...( EMPTY_CPT.args ?? {} ), ...( existing.args ?? {} ) },
							labels: existing.labels ?? {},
						} );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load post type.', 'alkamy-custom-types' ) } );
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

	const setArg = ( key: string, value: unknown ) => {
		setItem( ( prev ) => ( { ...prev, args: { ...( prev.args ?? {} ), [ key ]: value } } ) );
	};

	const setLabel = ( key: string, value: string ) => {
		setItem( ( prev ) => ( { ...prev, labels: { ...( prev.labels ?? {} ), [ key ]: value } } ) );
	};

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			if ( itemId > 0 ) {
				const updated = await apiPut<PostTypeItem>( `/post-types/${ itemId }`, item as Record<string, unknown> );
				setItem( updated );
				setNotice( { status: 'success', message: __( 'Post type saved. Permalinks will update automatically.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<PostTypeItem>( '/post-types', item as Record<string, unknown> );
				setItemId( created.id );
				setItem( created );
				window.history.replaceState( null, '', `${ boot.urls.postTypeEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Post type created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save post type.', 'alkamy-custom-types' ) } );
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
			await apiDelete( `/post-types/${ itemId }` );
			window.location.href = boot.urls.postTypes;
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not delete post type.', 'alkamy-custom-types' ) } );
			setDeleting( false );
			setConfirmOpen( false );
		}
	};

	const rewriteSlug = item.rewrite?.slug || item.slug || 'post-type';
	const siteUrl = context?.site_url ?? 'https://example.test/';
	const restBase = ( item.args?.rest_base as string ) || item.slug || 'post-type';
	const restNs = ( item.args?.rest_namespace as string ) || 'wp/v2';

	const tabs: Array<{ id: AdvTab; label: string }> = [
		{ id: 'general', label: __( 'General', 'alkamy-custom-types' ) },
		{ id: 'labels', label: __( 'Labels', 'alkamy-custom-types' ) },
		{ id: 'visibility', label: __( 'Visibility', 'alkamy-custom-types' ) },
		{ id: 'urls', label: __( 'URLs', 'alkamy-custom-types' ) },
		{ id: 'permissions', label: __( 'Permissions', 'alkamy-custom-types' ) },
		{ id: 'rest', label: __( 'REST API', 'alkamy-custom-types' ) },
	];

	const heading = item.plural_label || ( itemId > 0 ? __( 'Edit Post Type', 'alkamy-custom-types' ) : __( 'New Post Type', 'alkamy-custom-types' ) );

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				ariaLabel={ heading }
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.postTypes }>{ __( 'Post Types', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ heading }</h1>
					</nav>
				}
				badges={ <StatusBadge status={ item.status ?? 'active' } /> }
				subTitle={ __( 'Set up how this post type is named, organized, and displayed in WordPress.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu
							icon={ moreVertical }
							label={ __( 'Post type actions', 'alkamy-custom-types' ) }
							toggleProps={ { size: 'compact' } }
						>
							{ ( { onClose } ) => (
								<>
									<MenuGroup label={ __( 'Navigate', 'alkamy-custom-types' ) }>
										{ item.slug && (
											<MenuItem href={ `${ boot.recordsUrl }&kind=post_type&target=${ encodeURIComponent( item.slug ) }` }>
												{ __( 'View records', 'alkamy-custom-types' ) }
											</MenuItem>
										) }
										<MenuItem href={ boot.urls.postTypes }>{ __( 'Back to Post Types', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); setConfirmOpen( true ); } }>
												{ __( 'Delete Post Type', 'alkamy-custom-types' ) }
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
						<span>{ __( 'Loading post type…', 'alkamy-custom-types' ) }</span>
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
										placeholder="Projects"
										value={ item.plural_label ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! item.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 20 )
													: item.slug ?? '';
											setItem( { ...item, plural_label: val, slug: autoSlug } );
										} }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Singular Label', 'alkamy-custom-types' ) }
										placeholder="Project"
										value={ item.singular_label ?? '' }
										onChange={ ( val ) => setItem( { ...item, singular_label: val } ) }
									/>
									<TextControl
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ __( 'Post Type Key', 'alkamy-custom-types' ) }
										help={ __( 'Max 20 characters. Lowercase letters, numbers, and underscores only.', 'alkamy-custom-types' ) }
										value={ item.slug ?? '' }
										onChange={ ( val ) => setItem( { ...item, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ).slice( 0, 20 ) } ) }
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
										help={ __( 'Visible on your site and in search results.', 'alkamy-custom-types' ) }
										checked={ Boolean( item.is_public ) }
										onChange={ ( v ) => setItem( { ...item, is_public: v ? 1 : 0 } ) }
									/>
									<ToggleControl
										__nextHasNoMarginBottom
										label={ __( 'Hierarchical', 'alkamy-custom-types' ) }
										help={ __( 'Allow parent and child items, like Pages.', 'alkamy-custom-types' ) }
										checked={ Boolean( item.hierarchical ) }
										onChange={ ( v ) => setItem( { ...item, hierarchical: v ? 1 : 0 } ) }
									/>
									<div className="alkamy-ct-form-grid--full">
										<fieldset className="alkamy-ct-fieldset">
											<legend>{ __( 'Taxonomies', 'alkamy-custom-types' ) }</legend>
											<div className="alkamy-ct-checkbox-grid">
												{ ( context?.wp_taxonomies ?? [] ).map( ( tax ) => {
													const list = item.taxonomies ?? [];
													const checked = list.includes( tax.slug );
													return (
														<CheckboxControl
															key={ tax.slug }
															__nextHasNoMarginBottom
															label={ `${ tax.label } (${ tax.slug })` }
															checked={ checked }
															onChange={ ( next ) =>
																setItem( {
																	...item,
																	taxonomies: next ? [ ...list, tax.slug ] : list.filter( ( s ) => s !== tax.slug ),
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
									help={ __( 'Customize editor features, labels, menus, URLs, permissions, and REST API.', 'alkamy-custom-types' ) }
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
													<div className="alkamy-ct-form-grid--full">
														<fieldset className="alkamy-ct-fieldset">
															<legend>{ __( 'Editor Features', 'alkamy-custom-types' ) }</legend>
															<div className="alkamy-ct-checkbox-grid">
																{ SUPPORTS_LIST.map( ( sup ) => {
																	const list = item.supports ?? [];
																	return (
																		<CheckboxControl
																			key={ sup.key }
																			__nextHasNoMarginBottom
																			label={ sup.label }
																			checked={ list.includes( sup.key ) }
																			onChange={ ( next ) =>
																				setItem( {
																					...item,
																					supports: next ? [ ...list, sup.key ] : list.filter( ( s ) => s !== sup.key ),
																				} )
																			}
																		/>
																	);
																} ) }
															</div>
														</fieldset>
													</div>
													<div className="alkamy-ct-form-grid--full">
														<TextareaControl
															__nextHasNoMarginBottom
															label={ __( 'Description', 'alkamy-custom-types' ) }
															value={ item.description ?? '' }
															onChange={ ( val ) => setItem( { ...item, description: val } ) }
														/>
													</div>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Exclude From Search', 'alkamy-custom-types' ) }
														checked={ Boolean( item.args?.exclude_from_search ) }
														onChange={ ( v ) => setArg( 'exclude_from_search', v ) }
													/>
												</div>
											) }

											{ advTab === 'labels' && (
												<div>
													<div style={ { display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' } }>
														<Button
															variant="secondary"
															size="compact"
															onClick={ () =>
																setItem( {
																	...item,
																	labels: buildDefaultLabels( item.singular_label ?? '', item.plural_label ?? '' ),
																} )
															}
														>
															{ __( 'Reset labels', 'alkamy-custom-types' ) }
														</Button>
													</div>
													<div className="alkamy-ct-form-grid">
														{ Object.entries( buildDefaultLabels( item.singular_label ?? '', item.plural_label ?? '' ) ).map( ( [ k, placeholder ] ) => (
															<TextControl
																key={ k }
																__next40pxDefaultSize
																__nextHasNoMarginBottom
																label={ k.replace( /_/g, ' ' ).replace( /\b\w/g, ( c ) => c.toUpperCase() ) }
																placeholder={ placeholder }
																value={ item.labels?.[ k ] ?? '' }
																onChange={ ( val ) => setLabel( k, val ) }
															/>
														) ) }
													</div>
												</div>
											) }

											{ advTab === 'visibility' && (
												<div className="alkamy-ct-form-grid">
													<SelectField
														label={ __( 'Menu Icon', 'alkamy-custom-types' ) }
														value={ item.menu_icon ?? 'dashicons-admin-post' }
														options={ ICON_OPTIONS }
														onChange={ ( val ) => setItem( { ...item, menu_icon: val } ) }
													/>
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'Menu Position', 'alkamy-custom-types' ) }
														type="number"
														value={ String( item.menu_position ?? 25 ) }
														onChange={ ( val ) => setItem( { ...item, menu_position: Number( val ) || 25 } ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Show in WordPress Admin', 'alkamy-custom-types' ) }
														checked={ item.args?.show_ui !== false }
														onChange={ ( v ) => setArg( 'show_ui', v ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Show in Admin Menu', 'alkamy-custom-types' ) }
														checked={ item.args?.show_in_menu !== false }
														onChange={ ( v ) => setArg( 'show_in_menu', v ) }
													/>
													<div className="alkamy-ct-form-grid--full">
														<ToggleControl
															__nextHasNoMarginBottom
															label={ __( 'Replace classic list screen', 'alkamy-custom-types' ) }
															help={ __( 'Open this post type in the modern Admin View by default (classic list remains available in the menu).', 'alkamy-custom-types' ) }
															checked={ Boolean( item.args?.replace_classic_list ) }
															onChange={ ( v ) => setArg( 'replace_classic_list', v ) }
														/>
													</div>
												</div>
											) }

											{ advTab === 'urls' && (
												<div className="alkamy-ct-form-grid">
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'URL Rewrite Slug', 'alkamy-custom-types' ) }
														placeholder={ item.slug || 'portfolio' }
														value={ item.rewrite?.slug ?? '' }
														onChange={ ( val ) => setItem( { ...item, rewrite: { ...( item.rewrite ?? {} ), slug: val } } ) }
													/>
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'Custom Archive Slug', 'alkamy-custom-types' ) }
														value={ String( item.args?.archive_slug ?? '' ) }
														onChange={ ( val ) => setArg( 'archive_slug', val ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Has Archive Page', 'alkamy-custom-types' ) }
														checked={ Boolean( item.has_archive ) }
														onChange={ ( v ) => setItem( { ...item, has_archive: v ? 1 : 0 } ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Include Blog Prefix in URL', 'alkamy-custom-types' ) }
														checked={ item.rewrite?.with_front !== false }
														onChange={ ( v ) => setItem( { ...item, rewrite: { ...( item.rewrite ?? {} ), with_front: v } } ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Allow URL Queries', 'alkamy-custom-types' ) }
														checked={ item.args?.query_var !== false }
														onChange={ ( v ) => setArg( 'query_var', v ) }
													/>
												</div>
											) }

											{ advTab === 'permissions' && (
												<div className="alkamy-ct-form-grid">
													<SelectField
														label={ __( 'Capability Type', 'alkamy-custom-types' ) }
														value={ String( item.args?.capability_type ?? 'post' ) }
														options={ [
															{ key: 'post', name: __( 'Post (default)', 'alkamy-custom-types' ) },
															{ key: 'page', name: __( 'Page', 'alkamy-custom-types' ) },
														] }
														onChange={ ( val ) => setArg( 'capability_type', val ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Use Standard WordPress Permissions', 'alkamy-custom-types' ) }
														checked={ item.args?.map_meta_cap !== false }
														onChange={ ( v ) => setArg( 'map_meta_cap', v ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Allow WordPress Export', 'alkamy-custom-types' ) }
														checked={ item.args?.can_export !== false }
														onChange={ ( v ) => setArg( 'can_export', v ) }
													/>
													<ToggleControl
														__nextHasNoMarginBottom
														label={ __( 'Delete Items When Author Is Deleted', 'alkamy-custom-types' ) }
														checked={ Boolean( item.args?.delete_with_user ) }
														onChange={ ( v ) => setArg( 'delete_with_user', v ) }
													/>
												</div>
											) }

											{ advTab === 'rest' && (
												<div className="alkamy-ct-form-grid">
													<div className="alkamy-ct-form-grid--full">
														<ToggleControl
															__nextHasNoMarginBottom
															label={ __( 'Show in REST API & Block Editor', 'alkamy-custom-types' ) }
															checked={ Boolean( item.show_in_rest ) }
															onChange={ ( v ) => setItem( { ...item, show_in_rest: v ? 1 : 0 } ) }
														/>
													</div>
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'REST Base Slug', 'alkamy-custom-types' ) }
														placeholder={ item.slug || 'portfolio' }
														value={ String( item.args?.rest_base ?? '' ) }
														onChange={ ( val ) => setArg( 'rest_base', val ) }
													/>
													<TextControl
														__next40pxDefaultSize
														__nextHasNoMarginBottom
														label={ __( 'REST Namespace', 'alkamy-custom-types' ) }
														value={ String( item.args?.rest_namespace ?? 'wp/v2' ) }
														onChange={ ( val ) => setArg( 'rest_namespace', val ) }
													/>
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
										<dt>{ __( 'Archive URL', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ item.has_archive ? `${ siteUrl }${ rewriteSlug }/` : __( 'Disabled', 'alkamy-custom-types' ) }</code></dd>
										<dt>{ __( 'Single URL', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ `${ siteUrl }${ rewriteSlug }/sample-post/` }</code></dd>
										<dt>{ __( 'WordPress REST', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ item.show_in_rest ? `/wp-json/${ restNs }/${ restBase }` : __( 'Disabled', 'alkamy-custom-types' ) }</code></dd>
										<dt>{ __( 'Custom Types API', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ `/wp-json/alkamy-custom-types/v1/records/post_type/${ item.slug || '...' }` }</code></dd>
									</dl>
									{ item.slug && itemId > 0 && (
										<div style={ { display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '4px' } }>
											<Button
												variant="secondary"
												size="compact"
												href={ `${ boot.recordsUrl }&kind=post_type&target=${ encodeURIComponent( item.slug ) }` }
											>
												{ __( 'View records', 'alkamy-custom-types' ) }
											</Button>
											<Button
												variant="tertiary"
												size="compact"
												href={ `${ boot.adminUrl.replace( 'admin.php', 'edit.php' ) }?post_type=${ encodeURIComponent( item.slug ) }` }
											>
												{ __( 'Classic view', 'alkamy-custom-types' ) }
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
					title={ __( 'Delete Post Type', 'alkamy-custom-types' ) }
					message={ `${ __( 'Delete', 'alkamy-custom-types' ) } “${ item.plural_label || item.slug }”? ${ __( 'This removes the post type from Custom Types. Existing posts stay in the database.', 'alkamy-custom-types' ) }` }
					busy={ deleting }
					onConfirm={ handleDelete }
					onCancel={ () => setConfirmOpen( false ) }
				/>
			) }
		</div>
	);
}
