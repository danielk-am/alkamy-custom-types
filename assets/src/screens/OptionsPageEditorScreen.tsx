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
	ToggleControl,
} from '@wordpress/components';
import { moreVertical } from '@wordpress/icons';
import { apiDelete, apiGet, apiPost, apiPut } from '../api';
import type { BootConfig, EditorContextPayload, OptionsPageItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge, type SelectOption } from '../components/SelectField';

const PARENT_OPTIONS: SelectOption[] = [
	{ key: 'alkamy-custom-types', name: 'Custom Types (Submenu)' },
	{ key: '', name: 'No Parent (Top-Level Menu)' },
	{ key: 'options-general.php', name: 'Settings' },
	{ key: 'themes.php', name: 'Appearance' },
	{ key: 'tools.php', name: 'Tools' },
	{ key: 'edit.php', name: 'Posts' },
	{ key: 'woocommerce', name: 'WooCommerce' },
];

const CAP_OPTIONS: SelectOption[] = [
	{ key: 'manage_options', name: 'Administrator (manage_options)' },
	{ key: 'edit_pages', name: 'Editor (edit_pages)' },
	{ key: 'edit_posts', name: 'Author / Contributor (edit_posts)' },
	{ key: 'manage_alkamy_custom_types', name: 'Custom Types Manager (manage_alkamy_custom_types)' },
];

type OptTab = 'visibility' | 'permissions';

const EMPTY_OPT: Partial<OptionsPageItem> = {
	slug: '',
	page_title: '',
	menu_title: '',
	parent_slug: 'alkamy-custom-types',
	capability: 'manage_options',
	menu_icon: 'dashicons-admin-generic',
	menu_position: 80,
	status: 'active',
};

export function OptionsPageEditorScreen( { boot }: { boot: BootConfig } ) {
	const initialId = boot.entityId ?? 0;
	const [ itemId, setItemId ] = useState<number>( initialId );
	const [ item, setItem ] = useState<Partial<OptionsPageItem>>( { ...EMPTY_OPT } );
	const [ context, setContext ] = useState<EditorContextPayload | null>( null );
	const [ showAdvanced, setShowAdvanced ] = useState( false );
	const [ advTab, setAdvTab ] = useState<OptTab>( 'visibility' );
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
					const existing = await apiGet<OptionsPageItem>( `/options-pages/${ initialId }` );
					if ( ! cancelled ) {
						setItem( { ...EMPTY_OPT, ...existing } );
					}
				}
			} catch ( err: unknown ) {
				if ( ! cancelled ) {
					setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load options page.', 'alkamy-custom-types' ) } );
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

	const attachedGroups = useMemo( () => {
		if ( ! item.slug ) {
			return [];
		}
		return ( context?.field_groups ?? [] ).filter( ( fg ) =>
			( fg.location_rules ?? [] ).some(
				( r ) => r.param === 'options_page' && ( r.value === item.slug || r.value === 'all' )
			)
		);
	}, [ context, item.slug ] );

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			if ( itemId > 0 ) {
				const updated = await apiPut<OptionsPageItem>( `/options-pages/${ itemId }`, item as Record<string, unknown> );
				setItem( updated );
				setNotice( { status: 'success', message: __( 'Options page saved.', 'alkamy-custom-types' ) } );
			} else {
				const created = await apiPost<OptionsPageItem>( '/options-pages', item as Record<string, unknown> );
				setItemId( created.id );
				setItem( created );
				window.history.replaceState( null, '', `${ boot.urls.optionsPageEditor }&id=${ created.id }` );
				setNotice( { status: 'success', message: __( 'Options page created.', 'alkamy-custom-types' ) } );
			}
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save options page.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const handleDelete = async () => {
		if ( itemId <= 0 ) {
			return;
		}
		await apiDelete( `/options-pages/${ itemId }` );
		window.location.href = boot.urls.optionsPages;
	};

	return (
		<div className="alkamy-ct-shell alkamy-ct-shell--two-col">
			<Page
				breadcrumbs={
					<nav className="alkamy-ct-breadcrumbs" aria-label={ __( 'Breadcrumb', 'alkamy-custom-types' ) }>
						<a href={ boot.urls.optionsPages }>{ __( 'Options Pages', 'alkamy-custom-types' ) }</a>
						<span aria-hidden="true">/</span>
						<h1>{ item.page_title || ( itemId > 0 ? __( 'Edit Options Page', 'alkamy-custom-types' ) : __( 'Add New Options Page', 'alkamy-custom-types' ) ) }</h1>
					</nav>
				}
				badges={ <StatusBadge status={ item.status ?? 'active' } /> }
				subTitle={ __( 'Register a native WPDS settings page anywhere in wp-admin and bind its values via Field Groups and Block Bindings.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Changes', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu icon={ moreVertical } label={ __( 'Options page actions', 'alkamy-custom-types' ) } toggleProps={ { size: 'compact' } }>
							{ ( { onClose } ) => (
								<>
									<MenuGroup>
										{ item.slug && itemId > 0 && (
											<MenuItem href={ `${ boot.adminUrl }?page=alkamy-options-${ encodeURIComponent( item.slug ) }` }>
												{ __( 'Open Settings Screen', 'alkamy-custom-types' ) }
											</MenuItem>
										) }
										<MenuItem href={ boot.urls.optionsPages }>{ __( 'All Options Pages', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									{ itemId > 0 && (
										<MenuGroup>
											<MenuItem isDestructive onClick={ () => { onClose(); handleDelete(); } }>
												{ __( 'Delete Options Page', 'alkamy-custom-types' ) }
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
								<h2 className="alkamy-ct-section-title">{ __( 'Basic Settings', 'alkamy-custom-types' ) }</h2>
								<div className="alkamy-ct-form-grid">
									<TextControl
										label={ __( 'Page Title', 'alkamy-custom-types' ) }
										placeholder="Brand & Contact Settings"
										value={ item.page_title ?? '' }
										onChange={ ( val ) => {
											const autoSlug =
												itemId === 0 && ! item.slug
													? val.toLowerCase().replace( /[^a-z0-9]+/g, '-' ).replace( /^-|-$/g, '' )
													: item.slug ?? '';
											setItem( { ...item, page_title: val, menu_title: item.menu_title || val, slug: autoSlug } );
										} }
									/>
									<TextControl
										label={ __( 'Menu Slug', 'alkamy-custom-types' ) }
										value={ item.slug ?? '' }
										onChange={ ( val ) => setItem( { ...item, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ) } ) }
									/>
									<SelectField
										label={ __( 'Parent Page', 'alkamy-custom-types' ) }
										value={ item.parent_slug ?? 'alkamy-custom-types' }
										options={ PARENT_OPTIONS }
										onChange={ ( val ) => setItem( { ...item, parent_slug: val } ) }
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
								</div>
							</section>

							<hr className="alkamy-ct-section-divider" />

							<section className="alkamy-ct-editor-section">
								<ToggleControl
									label={ __( 'Advanced Configuration', 'alkamy-custom-types' ) }
									help={ __( 'Customize menu title, icon, position, and required WordPress capability.', 'alkamy-custom-types' ) }
									checked={ showAdvanced }
									onChange={ setShowAdvanced }
								/>
								{ showAdvanced && (
									<div className="alkamy-ct-adv-panel">
										<div className="alkamy-ct-tabs-bar alkamy-ct-tabs-bar--inline" role="tablist">
											<button type="button" role="tab" aria-selected={ advTab === 'visibility' } className={ `alkamy-ct-tab-btn ${ advTab === 'visibility' ? 'is-active' : '' }` } onClick={ () => setAdvTab( 'visibility' ) }>
												{ __( 'Visibility', 'alkamy-custom-types' ) }
											</button>
											<button type="button" role="tab" aria-selected={ advTab === 'permissions' } className={ `alkamy-ct-tab-btn ${ advTab === 'permissions' ? 'is-active' : '' }` } onClick={ () => setAdvTab( 'permissions' ) }>
												{ __( 'Permissions', 'alkamy-custom-types' ) }
											</button>
										</div>
										<div className="alkamy-ct-adv-body">
											{ advTab === 'visibility' ? (
												<div className="alkamy-ct-form-grid">
													<TextControl label={ __( 'Menu Title', 'alkamy-custom-types' ) } value={ item.menu_title ?? '' } onChange={ ( v ) => setItem( { ...item, menu_title: v } ) } />
													<TextControl label={ __( 'Menu Icon (Dashicon)', 'alkamy-custom-types' ) } value={ item.menu_icon ?? 'dashicons-admin-generic' } onChange={ ( v ) => setItem( { ...item, menu_icon: v } ) } />
													<TextControl label={ __( 'Menu Position', 'alkamy-custom-types' ) } type="number" value={ String( item.menu_position ?? 80 ) } onChange={ ( v ) => setItem( { ...item, menu_position: Number( v ) || 80 } ) } />
												</div>
											) : (
												<div className="alkamy-ct-form-grid">
													<SelectField
														label={ __( 'Required Capability', 'alkamy-custom-types' ) }
														value={ item.capability ?? 'manage_options' }
														options={ CAP_OPTIONS }
														onChange={ ( v ) => setItem( { ...item, capability: v } ) }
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
								<div className="alkamy-ct-preview-card">
									<div className="alkamy-ct-preview-card__header">
										<span className="alkamy-ct-preview-card__eyebrow">{ __( 'Options Page Summary', 'alkamy-custom-types' ) }</span>
										<StatusBadge status={ item.status ?? 'active' } />
									</div>
									<dl className="alkamy-ct-summary-dl">
										<dt>{ __( 'Admin URL', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ `admin.php?page=alkamy-options-${ item.slug || '...' }` }</code></dd>
										<dt>{ __( 'REST Endpoint', 'alkamy-custom-types' ) }</dt>
										<dd><code className="alkamy-ct-code">{ `/wp-json/alkamy-custom-types/v1/options-pages/${ item.slug || '...' }/values` }</code></dd>
										<dt>{ __( 'Attached Field Groups', 'alkamy-custom-types' ) }</dt>
										<dd>
											{ attachedGroups.length === 0 ? (
												<span>{ __( 'None attached yet', 'alkamy-custom-types' ) }</span>
											) : (
												attachedGroups.map( ( g ) => (
													<div key={ g.slug }>
														<a href={ `${ boot.urls.fieldGroupEditor }&id=${ g.id }` }>{ `${ g.title } (${ g.fields?.length ?? 0 } fields)` }</a>
													</div>
												) )
											) }
										</dd>
									</dl>
									{ item.slug && itemId > 0 && (
										<div style={ { marginTop: '14px' } }>
											<Button
												variant="secondary"
												size="compact"
												href={ `${ boot.adminUrl }?page=alkamy-options-${ encodeURIComponent( item.slug ) }` }
											>
												{ __( 'Open Settings Screen', 'alkamy-custom-types' ) }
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
