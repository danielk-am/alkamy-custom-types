import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { Button, CheckboxControl, Notice, Spinner, TextareaControl, ToggleControl } from '@wordpress/components';
import { apiGet, apiPost, apiPut, downloadTextFile } from '../api';
import type { BootConfig, CustomTableItem, PluginSettings, PostTypeItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';

interface SettingsPayload {
	settings: PluginSettings;
	post_types: PostTypeItem[];
	wp_post_types?: Array<{ slug: string; label: string }>;
	tables: CustomTableItem[];
}

const IMPORT_KEY_LABELS: Record<string, string> = {
	post_types: __( 'Post Types', 'alkamy-custom-types' ),
	taxonomies: __( 'Taxonomies', 'alkamy-custom-types' ),
	field_groups: __( 'Field Groups', 'alkamy-custom-types' ),
	tables: __( 'Custom Tables', 'alkamy-custom-types' ),
	views: __( 'Admin Views', 'alkamy-custom-types' ),
	options_pages: __( 'Options Pages', 'alkamy-custom-types' ),
	forms: __( 'Forms', 'alkamy-custom-types' ),
};

export function SettingsScreen( { boot }: { boot: BootConfig } ) {
	const [ settings, setSettings ] = useState<PluginSettings | null>( null );
	const [ postTypes, setPostTypes ] = useState<PostTypeItem[]>( [] );
	const [ wpPostTypes, setWpPostTypes ] = useState<Array<{ slug: string; label: string }>>( [] );
	const [ tables, setTables ] = useState<CustomTableItem[]>( [] );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ importJson, setImportJson ] = useState( '' );
	const [ importing, setImporting ] = useState( false );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	useEffect( () => {
		apiGet<SettingsPayload>( '/settings' )
			.then( ( res ) => {
				setSettings( res.settings );
				setPostTypes( res.post_types );
				setWpPostTypes( res.wp_post_types ?? [] );
				setTables( res.tables );
			} )
			.catch( ( err: unknown ) => {
				setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not load settings.', 'alkamy-custom-types' ) } );
			} )
			.finally( () => setLoading( false ) );
	}, [] );

	const handleSave = async () => {
		if ( ! settings ) {
			return;
		}
		setSaving( true );
		setNotice( null );
		try {
			const res = await apiPut<{ settings: PluginSettings }>( '/settings', settings as unknown as Record<string, unknown> );
			setSettings( res.settings );
			setNotice( { status: 'success', message: __( 'Settings saved.', 'alkamy-custom-types' ) } );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save settings.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const handleImport = async ( mode: 'acf' | 'blueprint' ) => {
		if ( ! importJson.trim() ) {
			return;
		}
		setImporting( true );
		setNotice( null );
		try {
			const parsed = JSON.parse( importJson );
			const endpoint = mode === 'acf' ? '/blueprints/import-acf' : '/blueprints/import';
			const body = mode === 'acf' ? { acf_json: parsed } : { blueprint: parsed };
			const res = await apiPost<{ imported: Record<string, number> }>( endpoint, body );
			const summary = Object.entries( res.imported )
				.filter( ( [ , count ] ) => count > 0 )
				.map( ( [ k, count ] ) => `${ IMPORT_KEY_LABELS[ k ] ?? k }: ${ count }` )
				.join( ', ' );
			setNotice( { status: 'success', message: `${ __( 'Import complete:', 'alkamy-custom-types' ) } ${ summary || __( '0 items', 'alkamy-custom-types' ) }` } );
			setImportJson( '' );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not read the JSON. Check the format and try again.', 'alkamy-custom-types' ) } );
		} finally {
			setImporting( false );
		}
	};

	const handleExport = async () => {
		try {
			const res = await apiGet<{ export: Record<string, unknown> }>( '/blueprints' );
			downloadTextFile( 'alkamy-custom-types-blueprint.json', JSON.stringify( res.export, null, 2 ), 'application/json' );
			setNotice( { status: 'success', message: __( 'Blueprint exported.', 'alkamy-custom-types' ) } );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not export blueprint.', 'alkamy-custom-types' ) } );
		}
	};

	const toggleSlug = (
		key: 'mcp_public_post_types' | 'mcp_public_tables' | 'replace_classic_lists',
		slug: string,
		checked: boolean
	) => {
		if ( ! settings ) {
			return;
		}
		const current = settings[ key ] ?? [];
		const next = checked ? Array.from( new Set( [ ...current, slug ] ) ) : current.filter( ( s ) => s !== slug );
		setSettings( { ...settings, [ key ]: next } );
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Tools & Settings', 'alkamy-custom-types' ) }
				subTitle={ __( 'Configure editor integrations, AI tool access, and import or export your site setup.', 'alkamy-custom-types' ) }
				actions={
					<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
						{ __( 'Save Changes', 'alkamy-custom-types' ) }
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

				<div className="alkamy-ct-content" style={ { maxWidth: '780px' } }>
					{ loading || ! settings ? (
						<div className="alkamy-ct-spinner-wrap" role="status">
							<Spinner />
							<span>{ __( 'Loading settings…', 'alkamy-custom-types' ) }</span>
						</div>
					) : (
						<>
							<h2 className="alkamy-ct-section-title">{ __( 'WordPress Editor & Block Bindings', 'alkamy-custom-types' ) }</h2>
							<div style={ { display: 'grid', gap: '12px' } }>
								<ToggleControl
									__nextHasNoMarginBottom
									label={ __( 'Enable Block Bindings', 'alkamy-custom-types' ) }
									help={ __( 'Allow core blocks to display fields that have Block Bindings enabled (alkamy/field).', 'alkamy-custom-types' ) }
									checked={ settings.enable_block_bindings }
									onChange={ ( v ) => setSettings( { ...settings, enable_block_bindings: v } ) }
								/>
								<ToggleControl
									__nextHasNoMarginBottom
									label={ __( 'Show Custom Fields panel in Block Editor', 'alkamy-custom-types' ) }
									help={ __( 'Display matching field groups in the post inspector sidebar.', 'alkamy-custom-types' ) }
									checked={ settings.enable_editor_sidebar }
									onChange={ ( v ) => setSettings( { ...settings, enable_editor_sidebar: v } ) }
								/>
							</div>

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'Classic List Screens (edit.php)', 'alkamy-custom-types' ) }</h2>
							<p className="alkamy-ct-muted" style={ { marginTop: 0, marginBottom: '12px', fontSize: '13px' } }>
								{ __( 'Open selected post types in modern Admin Views with custom columns, filters, sorting, and inline editing. You can always switch back via the menu.', 'alkamy-custom-types' ) }
							</p>
							{ wpPostTypes.length > 0 && (
								<fieldset className="alkamy-ct-fieldset" style={ { marginBottom: '14px' } }>
									<legend>{ __( 'Replace classic list screen for', 'alkamy-custom-types' ) }</legend>
									<div className="alkamy-ct-checkbox-grid">
										{ wpPostTypes.map( ( pt ) => (
											<CheckboxControl
												key={ pt.slug }
												__nextHasNoMarginBottom
												label={ `${ pt.label } (${ pt.slug })` }
												checked={ ( settings.replace_classic_lists ?? [] ).includes( pt.slug ) }
												onChange={ ( v ) => toggleSlug( 'replace_classic_lists', pt.slug, v ) }
											/>
										) ) }
									</div>
								</fieldset>
							) }
							<ToggleControl
								__nextHasNoMarginBottom
								label={ __( 'Bridge third-party plugin columns', 'alkamy-custom-types' ) }
								help={ __( 'Carry over read-only columns registered by other plugins (such as SEO scores) into Admin Views.', 'alkamy-custom-types' ) }
								checked={ settings.enable_classic_column_bridge !== false }
								onChange={ ( v ) => setSettings( { ...settings, enable_classic_column_bridge: v } ) }
							/>

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'AI & Abilities API Access', 'alkamy-custom-types' ) }</h2>
							<p className="alkamy-ct-muted" style={ { marginTop: 0, marginBottom: '12px', fontSize: '13px' } }>
								{ __( 'All tools are private by default. Enable only the post types and custom tables you want AI assistants to access via the WordPress Abilities API and MCP.', 'alkamy-custom-types' ) }
							</p>
							<ToggleControl
								__nextHasNoMarginBottom
								label={ __( 'Allow read-only access to site structure (blueprint tools)', 'alkamy-custom-types' ) }
								checked={ settings.mcp_public_schema }
								onChange={ ( v ) => setSettings( { ...settings, mcp_public_schema: v } ) }
							/>

							{ postTypes.length > 0 && (
								<fieldset className="alkamy-ct-fieldset" style={ { marginTop: '14px' } }>
									<legend>{ __( 'Post Types Accessible to AI Tools', 'alkamy-custom-types' ) }</legend>
									<div className="alkamy-ct-checkbox-grid">
										{ postTypes.map( ( pt ) => (
											<CheckboxControl
												key={ pt.slug }
												__nextHasNoMarginBottom
												label={ `${ pt.plural_label } (${ pt.slug })` }
												checked={ settings.mcp_public_post_types.includes( pt.slug ) }
												onChange={ ( v ) => toggleSlug( 'mcp_public_post_types', pt.slug, v ) }
											/>
										) ) }
									</div>
								</fieldset>
							) }

							{ tables.length > 0 && (
								<fieldset className="alkamy-ct-fieldset" style={ { marginTop: '14px' } }>
									<legend>{ __( 'Custom Tables Accessible to AI Tools', 'alkamy-custom-types' ) }</legend>
									<div className="alkamy-ct-checkbox-grid">
										{ tables.map( ( t ) => (
											<CheckboxControl
												key={ t.slug }
												__nextHasNoMarginBottom
												label={ `${ t.plural_label } (${ t.table_name })` }
												checked={ settings.mcp_public_tables.includes( t.slug ) }
												onChange={ ( v ) => toggleSlug( 'mcp_public_tables', t.slug, v ) }
											/>
										) ) }
									</div>
								</fieldset>
							) }

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'Import & Export', 'alkamy-custom-types' ) }</h2>
							<TextareaControl
								__nextHasNoMarginBottom
								label={ __( 'JSON to import', 'alkamy-custom-types' ) }
								help={ __( 'Paste an ACF, SCF, or Alkamy Custom Types JSON export.', 'alkamy-custom-types' ) }
								rows={ 6 }
								value={ importJson }
								onChange={ setImportJson }
							/>
							<div style={ { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '12px' } }>
								<Button variant="secondary" size="compact" isBusy={ importing } disabled={ ! importJson.trim() } onClick={ () => handleImport( 'acf' ) }>
									{ __( 'Import ACF or SCF JSON', 'alkamy-custom-types' ) }
								</Button>
								<Button variant="secondary" size="compact" isBusy={ importing } disabled={ ! importJson.trim() } onClick={ () => handleImport( 'blueprint' ) }>
									{ __( 'Import blueprint', 'alkamy-custom-types' ) }
								</Button>
								<Button variant="secondary" size="compact" onClick={ handleExport }>
									{ __( 'Export blueprint', 'alkamy-custom-types' ) }
								</Button>
							</div>

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'Uninstall Data', 'alkamy-custom-types' ) }</h2>
							<ToggleControl
								__nextHasNoMarginBottom
								label={ __( 'Remove all plugin data when uninstalled', 'alkamy-custom-types' ) }
								help={ __( 'Permanently deletes custom tables, fields, forms, and settings when the plugin is deleted.', 'alkamy-custom-types' ) }
								checked={ settings.delete_data_on_uninstall }
								onChange={ ( v ) => setSettings( { ...settings, delete_data_on_uninstall: v } ) }
							/>
						</>
					) }
				</div>
			</Page>
			<PluginFooter version={ boot.version } />
		</div>
	);
}
