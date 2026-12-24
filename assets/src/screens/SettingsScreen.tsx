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
	tables: CustomTableItem[];
}

export function SettingsScreen( { boot }: { boot: BootConfig } ) {
	const [ settings, setSettings ] = useState<PluginSettings | null>( null );
	const [ postTypes, setPostTypes ] = useState<PostTypeItem[]>( [] );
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
				setTables( res.tables );
			} )
			.catch( ( err: unknown ) => {
				setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load settings.', 'alkamy-custom-types' ) } );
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
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to save settings.', 'alkamy-custom-types' ) } );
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
				.map( ( [ k, count ] ) => `${ k }: ${ count }` )
				.join( ', ' );
			setNotice( { status: 'success', message: `${ __( 'Imported successfully:', 'alkamy-custom-types' ) } ${ summary || '0 items' }` } );
			setImportJson( '' );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Invalid JSON payload.', 'alkamy-custom-types' ) } );
		} finally {
			setImporting( false );
		}
	};

	const handleExport = async () => {
		const res = await apiGet<{ export: Record<string, unknown> }>( '/blueprints' );
		downloadTextFile( 'alkamy-custom-types-blueprint.json', JSON.stringify( res.export, null, 2 ), 'application/json' );
		setNotice( { status: 'success', message: __( 'Downloaded blueprint JSON.', 'alkamy-custom-types' ) } );
	};

	const toggleSlug = ( key: 'mcp_public_post_types' | 'mcp_public_tables', slug: string, checked: boolean ) => {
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
				subTitle={ __( 'Import ACF/SCF JSON, export portable blueprints, and configure Block Bindings and safe-by-default MCP exposure.', 'alkamy-custom-types' ) }
				actions={
					<Button variant="primary" size="compact" isBusy={ saving } onClick={ handleSave }>
						{ __( 'Save Settings', 'alkamy-custom-types' ) }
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
						<Spinner />
					) : (
						<>
							<h2 className="alkamy-ct-section-title">{ __( 'WordPress Editor & Block Bindings', 'alkamy-custom-types' ) }</h2>
							<ToggleControl
								label={ __( 'Enable native Block Bindings source (alkamy/field)', 'alkamy-custom-types' ) }
								help={ __( 'Allows core blocks to bind directly to fields explicitly marked allow_in_bindings.', 'alkamy-custom-types' ) }
								checked={ settings.enable_block_bindings }
								onChange={ ( v ) => setSettings( { ...settings, enable_block_bindings: v } ) }
							/>
							<ToggleControl
								label={ __( 'Enable Block Editor Custom Fields sidebar', 'alkamy-custom-types' ) }
								checked={ settings.enable_editor_sidebar }
								onChange={ ( v ) => setSettings( { ...settings, enable_editor_sidebar: v } ) }
							/>

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'WordPress Abilities API & MCP Public Opt-In', 'alkamy-custom-types' ) }</h2>
							<p style={ { fontSize: '13px', color: '#646970', marginTop: 0 } }>
								{ __( 'All abilities are private by default (meta.mcp.public = false). Opt in only the schemas or targets you want external AI agents to call through the MCP Adapter.', 'alkamy-custom-types' ) }
							</p>
							<ToggleControl
								label={ __( 'Expose read-only schema blueprint tools to MCP', 'alkamy-custom-types' ) }
								checked={ settings.mcp_public_schema }
								onChange={ ( v ) => setSettings( { ...settings, mcp_public_schema: v } ) }
							/>

							{ postTypes.length > 0 && (
								<div style={ { marginTop: '12px' } }>
									<strong style={ { fontSize: '12px', display: 'block', marginBottom: '6px' } }>
										{ __( 'MCP-Enabled Post Types', 'alkamy-custom-types' ) }
									</strong>
									{ postTypes.map( ( pt ) => (
										<CheckboxControl
											key={ pt.slug }
											label={ `${ pt.plural_label } (${ pt.slug })` }
											checked={ settings.mcp_public_post_types.includes( pt.slug ) }
											onChange={ ( v ) => toggleSlug( 'mcp_public_post_types', pt.slug, v ) }
										/>
									) ) }
								</div>
							) }

							{ tables.length > 0 && (
								<div style={ { marginTop: '12px' } }>
									<strong style={ { fontSize: '12px', display: 'block', marginBottom: '6px' } }>
										{ __( 'MCP-Enabled HPOS Custom Tables', 'alkamy-custom-types' ) }
									</strong>
									{ tables.map( ( t ) => (
										<CheckboxControl
											key={ t.slug }
											label={ `${ t.plural_label } (${ t.table_name })` }
											checked={ settings.mcp_public_tables.includes( t.slug ) }
											onChange={ ( v ) => toggleSlug( 'mcp_public_tables', t.slug, v ) }
										/>
									) ) }
								</div>
							) }

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'Import & Export (ACF / SCF JSON & Alkamy Blueprints)', 'alkamy-custom-types' ) }</h2>
							<TextareaControl
								label={ __( 'Paste ACF/SCF Export JSON or Alkamy Blueprint JSON', 'alkamy-custom-types' ) }
								rows={ 6 }
								value={ importJson }
								onChange={ setImportJson }
							/>
							<div style={ { display: 'flex', gap: '8px', flexWrap: 'wrap' } }>
								<Button variant="secondary" size="compact" isBusy={ importing } onClick={ () => handleImport( 'acf' ) }>
									{ __( 'Import ACF / SCF JSON', 'alkamy-custom-types' ) }
								</Button>
								<Button variant="secondary" size="compact" isBusy={ importing } onClick={ () => handleImport( 'blueprint' ) }>
									{ __( 'Import Alkamy Blueprint', 'alkamy-custom-types' ) }
								</Button>
								<Button variant="secondary" size="compact" onClick={ handleExport }>
									{ __( 'Download Full Blueprint JSON', 'alkamy-custom-types' ) }
								</Button>
							</div>

							<hr className="alkamy-ct-section-divider" />
							<h2 className="alkamy-ct-section-title">{ __( 'Uninstall Behaviour', 'alkamy-custom-types' ) }</h2>
							<ToggleControl
								label={ __( 'Delete all Alkamy Custom Types tables and options on plugin uninstall', 'alkamy-custom-types' ) }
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
