import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { Button, DropdownMenu, MenuGroup, MenuItem, Notice, Spinner } from '@wordpress/components';
import { moreVertical } from '@wordpress/icons';
import { apiGet, apiPost, downloadTextFile } from '../api';
import type { BootConfig, CustomTableItem, PostTypeItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';

interface OverviewPayload {
	counts: Record<string, number>;
	starters: Array<{ id: string; title: string; description: string; includes: string[] }>;
	post_types: PostTypeItem[];
	tables: CustomTableItem[];
}

export function OverviewScreen( { boot }: { boot: BootConfig } ) {
	const [ data, setData ] = useState<OverviewPayload | null>( null );
	const [ loading, setLoading ] = useState( true );
	const [ busyId, setBusyId ] = useState<string | null>( null );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	const load = async () => {
		setLoading( true );
		try {
			const res = await apiGet<OverviewPayload>( '/overview' );
			setData( res );
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message: err instanceof Error ? err.message : __( 'Failed to load overview.', 'alkamy-custom-types' ),
			} );
		} finally {
			setLoading( false );
		}
	};

	useEffect( () => {
		load();
	}, [] );

	const handleInstallStarter = async ( id: string, title: string ) => {
		setBusyId( id );
		setNotice( null );
		try {
			await apiPost( '/blueprints/install', { id } );
			setNotice( {
				status: 'success',
				message: `${ __( 'Installed starter blueprint:', 'alkamy-custom-types' ) } ${ title }`,
			} );
			await load();
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message: err instanceof Error ? err.message : __( 'Could not install blueprint.', 'alkamy-custom-types' ),
			} );
		} finally {
			setBusyId( null );
		}
	};

	const handleExportBlueprint = async () => {
		try {
			const res = await apiGet<{ export: Record<string, unknown> }>( '/blueprints' );
			downloadTextFile(
				'alkamy-custom-types-blueprint.json',
				JSON.stringify( res.export, null, 2 ),
				'application/json'
			);
			setNotice( {
				status: 'success',
				message: __( 'Exported full blueprint JSON.', 'alkamy-custom-types' ),
			} );
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message: err instanceof Error ? err.message : __( 'Export failed.', 'alkamy-custom-types' ),
			} );
		}
	};

	const counts = data?.counts ?? {};
	const cards = [
		{ label: __( 'Post Types', 'alkamy-custom-types' ), value: counts.post_types ?? 0, href: boot.urls.postTypes },
		{ label: __( 'Taxonomies', 'alkamy-custom-types' ), value: counts.taxonomies ?? 0, href: boot.urls.taxonomies },
		{ label: __( 'Field Groups', 'alkamy-custom-types' ), value: counts.field_groups ?? 0, href: boot.urls.fieldGroups },
		{ label: __( 'Custom Tables', 'alkamy-custom-types' ), value: counts.tables ?? 0, href: boot.urls.tables },
		{ label: __( 'Saved DataViews', 'alkamy-custom-types' ), value: counts.views ?? 0, href: boot.urls.views },
		{ label: __( 'Options Pages', 'alkamy-custom-types' ), value: counts.options_pages ?? 0, href: boot.urls.optionsPages },
		{ label: __( 'Frontend Forms', 'alkamy-custom-types' ), value: counts.forms ?? 0, href: boot.urls.forms },
		{ label: __( 'Form Entries', 'alkamy-custom-types' ), value: counts.entries ?? 0, href: boot.urls.forms },
	];

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Custom Types', 'alkamy-custom-types' ) }
				subTitle={ __( 'Design Custom Post Types, Taxonomies, Custom Fields, HPOS Custom Tables, DataViews, Options Pages, and Frontend Forms in one WPDS studio.', 'alkamy-custom-types' ) }
				actions={
					<div className="alkamy-ct-header-actions">
						<Button
							variant="primary"
							size="compact"
							href={ boot.urls.postTypeEditor }
						>
							{ __( 'New Post Type', 'alkamy-custom-types' ) }
						</Button>
						<DropdownMenu
							icon={ moreVertical }
							label={ __( 'More actions', 'alkamy-custom-types' ) }
							toggleProps={ { size: 'compact' } }
						>
							{ ( { onClose } ) => (
								<>
									<MenuGroup label={ __( 'Create', 'alkamy-custom-types' ) }>
										<MenuItem href={ boot.urls.fieldGroupEditor }>{ __( 'New Field Group', 'alkamy-custom-types' ) }</MenuItem>
										<MenuItem href={ boot.urls.tableEditor }>{ __( 'New Custom Table', 'alkamy-custom-types' ) }</MenuItem>
										<MenuItem href={ boot.urls.viewEditor }>{ __( 'New DataView Preset', 'alkamy-custom-types' ) }</MenuItem>
										<MenuItem href={ boot.urls.formEditor }>{ __( 'New Frontend Form', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									<MenuGroup label={ __( 'Portability', 'alkamy-custom-types' ) }>
										<MenuItem
											onClick={ () => {
												onClose();
												handleExportBlueprint();
											} }
										>
											{ __( 'Export Blueprint JSON', 'alkamy-custom-types' ) }
										</MenuItem>
										<MenuItem href={ boot.urls.settings }>
											{ __( 'Import ACF / SCF JSON', 'alkamy-custom-types' ) }
										</MenuItem>
									</MenuGroup>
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

				<div className="alkamy-ct-content">
					{ loading ? (
						<Spinner />
					) : (
						<>
							<div className="alkamy-ct-stats-grid">
								{ cards.map( ( c ) => (
									<a key={ c.label } className="alkamy-ct-stat-card" href={ c.href }>
										<span className="alkamy-ct-stat-card__label">{ c.label }</span>
										<span className="alkamy-ct-stat-card__value">{ c.value }</span>
									</a>
								) ) }
							</div>

							{ ( ( data?.post_types?.length ?? 0 ) > 0 || ( data?.tables?.length ?? 0 ) > 0 ) && (
								<>
									<h2 className="alkamy-ct-section-title">
										{ __( 'Open Live DataViews', 'alkamy-custom-types' ) }
									</h2>
									<div className="alkamy-ct-pill-list" style={ { marginBottom: '20px' } }>
										{ ( data?.post_types ?? [] ).map( ( pt ) => (
											<Button
												key={ `pt-${ pt.slug }` }
												variant="secondary"
												size="compact"
												href={ `${ boot.recordsUrl }&kind=post_type&target=${ encodeURIComponent( pt.slug ) }` }
											>
												{ `${ pt.plural_label } (CPT)` }
											</Button>
										) ) }
										{ ( data?.tables ?? [] ).map( ( tbl ) => (
											<Button
												key={ `tbl-${ tbl.slug }` }
												variant="secondary"
												size="compact"
												href={ `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( tbl.slug ) }` }
											>
												{ `${ tbl.plural_label } (${ tbl.row_count ?? 0 } rows)` }
											</Button>
										) ) }
									</div>
									<hr className="alkamy-ct-section-divider" />
								</>
							) }

							<h2 className="alkamy-ct-section-title">
								{ __( 'Starter Blueprints', 'alkamy-custom-types' ) }
							</h2>
							<div className="alkamy-ct-blueprint-grid">
								{ ( data?.starters ?? [] ).map( ( starter ) => (
									<div key={ starter.id } className="alkamy-ct-blueprint-card">
										<div>
											<h3>{ starter.title }</h3>
											<p>{ starter.description }</p>
											<div className="alkamy-ct-pill-list">
												{ starter.includes.map( ( tag ) => (
													<span key={ tag } className="alkamy-ct-pill">
														{ tag }
													</span>
												) ) }
											</div>
										</div>
										<div>
											<Button
												variant="secondary"
												size="compact"
												isBusy={ busyId === starter.id }
												disabled={ busyId !== null }
												onClick={ () => handleInstallStarter( starter.id, starter.title ) }
											>
												{ __( 'Install blueprint', 'alkamy-custom-types' ) }
											</Button>
										</div>
									</div>
								) ) }
							</div>
						</>
					) }
				</div>
			</Page>
			<PluginFooter version={ boot.version } />
		</div>
	);
}
