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
				message: err instanceof Error ? err.message : __( 'Could not load overview.', 'alkamy-custom-types' ),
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
				message: `${ __( 'Installed blueprint:', 'alkamy-custom-types' ) } ${ title }`,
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
				message: __( 'Blueprint exported.', 'alkamy-custom-types' ),
			} );
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message: err instanceof Error ? err.message : __( 'Could not export blueprint.', 'alkamy-custom-types' ),
			} );
		}
	};

	const counts = data?.counts ?? {};
	const cards = [
		{ label: __( 'Post Types', 'alkamy-custom-types' ), value: counts.post_types ?? 0, href: boot.urls.postTypes },
		{ label: __( 'Taxonomies', 'alkamy-custom-types' ), value: counts.taxonomies ?? 0, href: boot.urls.taxonomies },
		{ label: __( 'Field Groups', 'alkamy-custom-types' ), value: counts.field_groups ?? 0, href: boot.urls.fieldGroups },
		{ label: __( 'Custom Tables', 'alkamy-custom-types' ), value: counts.tables ?? 0, href: boot.urls.tables },
		{ label: __( 'Admin Views', 'alkamy-custom-types' ), value: counts.views ?? 0, href: boot.urls.views },
		{ label: __( 'Options Pages', 'alkamy-custom-types' ), value: counts.options_pages ?? 0, href: boot.urls.optionsPages },
		{ label: __( 'Forms', 'alkamy-custom-types' ), value: counts.forms ?? 0, href: boot.urls.forms },
		{ label: __( 'Submissions', 'alkamy-custom-types' ), value: counts.entries ?? 0, href: `${ boot.urls.forms }&tab=submissions` },
	];

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Custom Types', 'alkamy-custom-types' ) }
				subTitle={ __( 'Create and manage custom post types, fields, tables, admin views, and forms in one place.', 'alkamy-custom-types' ) }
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
										<MenuItem href={ boot.urls.viewEditor }>{ __( 'New Admin View', 'alkamy-custom-types' ) }</MenuItem>
										<MenuItem href={ boot.urls.formEditor }>{ __( 'New Form', 'alkamy-custom-types' ) }</MenuItem>
									</MenuGroup>
									<MenuGroup label={ __( 'Import & Export', 'alkamy-custom-types' ) }>
										<MenuItem
											onClick={ () => {
												onClose();
												handleExportBlueprint();
											} }
										>
											{ __( 'Export blueprint', 'alkamy-custom-types' ) }
										</MenuItem>
										<MenuItem href={ boot.urls.settings }>
											{ __( 'Import ACF or SCF JSON', 'alkamy-custom-types' ) }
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
						<div className="alkamy-ct-spinner-wrap" role="status">
							<Spinner />
							<span>{ __( 'Loading overview…', 'alkamy-custom-types' ) }</span>
						</div>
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
										{ __( 'Browse Records', 'alkamy-custom-types' ) }
									</h2>
									<div className="alkamy-ct-browse-list">
										{ ( data?.post_types ?? [] ).map( ( pt ) => (
											<div key={ `pt-${ pt.slug }` } className="alkamy-ct-browse-row">
												<div className="alkamy-ct-browse-row__info">
													<span className="alkamy-ct-browse-row__title">{ pt.plural_label }</span>
													<span className="alkamy-ct-pill">{ __( 'Post Type', 'alkamy-custom-types' ) }</span>
												</div>
												<Button
													variant="tertiary"
													size="compact"
													href={ `${ boot.recordsUrl }&kind=post_type&target=${ encodeURIComponent( pt.slug ) }` }
												>
													{ __( 'View records', 'alkamy-custom-types' ) }
												</Button>
											</div>
										) ) }
										{ ( data?.tables ?? [] ).map( ( tbl ) => (
											<div key={ `tbl-${ tbl.slug }` } className="alkamy-ct-browse-row">
												<div className="alkamy-ct-browse-row__info">
													<span className="alkamy-ct-browse-row__title">{ tbl.plural_label }</span>
													<span className="alkamy-ct-pill">{ __( 'Custom Table', 'alkamy-custom-types' ) }</span>
													<span className="alkamy-ct-muted">
														{ `${ tbl.row_count ?? 0 } ${ ( tbl.row_count ?? 0 ) === 1 ? __( 'record', 'alkamy-custom-types' ) : __( 'records', 'alkamy-custom-types' ) }` }
													</span>
												</div>
												<Button
													variant="tertiary"
													size="compact"
													href={ `${ boot.recordsUrl }&kind=custom_table&target=${ encodeURIComponent( tbl.slug ) }` }
												>
													{ __( 'View records', 'alkamy-custom-types' ) }
												</Button>
											</div>
										) ) }
									</div>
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
										<div className="alkamy-ct-blueprint-card__actions">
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
