import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { DataViews, type Field, type View } from '@wordpress/dataviews';
import {
	Button,
	CheckboxControl,
	Modal,
	Notice,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { apiDelete, apiGet, apiPost, apiPut, buildQuery, type ListResponse } from '../api';
import type { BootConfig, PostTypeItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField, StatusBadge } from '../components/SelectField';

const SUPPORTS_LIST = [
	'title',
	'editor',
	'thumbnail',
	'excerpt',
	'custom-fields',
	'revisions',
	'author',
	'page-attributes',
];

const EMPTY_CPT = {
	slug: '',
	singular_label: '',
	plural_label: '',
	description: '',
	status: 'active' as 'active' | 'paused',
	menu_icon: 'dashicons-admin-post',
	menu_position: 25,
	is_public: 1,
	show_in_rest: 1,
	has_archive: 1,
	hierarchical: 0,
	supports: [ 'title', 'editor', 'thumbnail', 'custom-fields' ],
	rewrite: { slug: '' },
};

export function PostTypesScreen( { boot }: { boot: BootConfig } ) {
	const [ items, setItems ] = useState<PostTypeItem[]>( [] );
	const [ total, setTotal ] = useState( 0 );
	const [ totalPages, setTotalPages ] = useState( 1 );
	const [ loading, setLoading ] = useState( true );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );
	const [ editing, setEditing ] = useState<Partial<PostTypeItem> | null>( null );
	const [ saving, setSaving ] = useState( false );

	const [ view, setView ] = useState<View>( {
		type: 'table',
		page: 1,
		perPage: 20,
		search: '',
		fields: [ 'slug', 'status', 'is_public', 'show_in_rest', 'has_archive' ],
		titleField: 'plural_label',
	} );

	const load = useCallback( async () => {
		setLoading( true );
		try {
			const qs = buildQuery( {
				page: view.page ?? 1,
				per_page: view.perPage ?? 20,
				search: view.search ?? '',
				orderby: view.sort?.field ?? 'updated_gmt',
				order: view.sort?.direction?.toUpperCase() ?? 'DESC',
			} );
			const res = await apiGet<ListResponse<PostTypeItem>>( `/post-types${ qs }` );
			setItems( res.items );
			setTotal( res.total );
			setTotalPages( Math.max( 1, res.total_pages ) );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load post types.', 'alkamy-custom-types' ) } );
		} finally {
			setLoading( false );
		}
	}, [ view ] );

	useEffect( () => {
		load();
	}, [ load ] );

	const fields = useMemo<Field<PostTypeItem>[]>(
		() => [
			{ id: 'plural_label', label: __( 'Post Type', 'alkamy-custom-types' ), enableHiding: false },
			{
				id: 'slug',
				label: __( 'Slug', 'alkamy-custom-types' ),
				render: ( { item } ) => <code className="alkamy-ct-code">{ item.slug }</code>,
			},
			{
				id: 'status',
				label: __( 'Status', 'alkamy-custom-types' ),
				render: ( { item } ) => <StatusBadge status={ item.status } />,
			},
			{
				id: 'is_public',
				label: __( 'Public', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.is_public ? __( 'Yes', 'alkamy-custom-types' ) : __( 'Private', 'alkamy-custom-types' ) ),
			},
			{
				id: 'show_in_rest',
				label: __( 'REST API', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.show_in_rest ? __( 'Enabled', 'alkamy-custom-types' ) : __( 'Off', 'alkamy-custom-types' ) ),
			},
			{
				id: 'has_archive',
				label: __( 'Archive', 'alkamy-custom-types' ),
				render: ( { item } ) => ( item.has_archive ? __( 'Yes', 'alkamy-custom-types' ) : __( 'No', 'alkamy-custom-types' ) ),
			},
		],
		[]
	);

	const actions = useMemo(
		() => [
			{
				id: 'open-dataview',
				label: __( 'Open DataView', 'alkamy-custom-types' ),
				isPrimary: true,
				callback: ( rows: PostTypeItem[] ) => {
					const row = rows[ 0 ];
					if ( row ) {
						window.location.href = `${ boot.recordsUrl }&kind=post_type&target=${ encodeURIComponent( row.slug ) }`;
					}
				},
			},
			{
				id: 'edit',
				label: __( 'Edit', 'alkamy-custom-types' ),
				callback: ( rows: PostTypeItem[] ) => {
					if ( rows[ 0 ] ) {
						setEditing( { ...rows[ 0 ] } );
					}
				},
			},
			{
				id: 'toggle',
				label: __( 'Toggle Status', 'alkamy-custom-types' ),
				callback: async ( rows: PostTypeItem[] ) => {
					const row = rows[ 0 ];
					if ( ! row ) {
						return;
					}
					await apiPut( `/post-types/${ row.id }`, {
						status: row.status === 'active' ? 'paused' : 'active',
					} );
					load();
				},
			},
			{
				id: 'delete',
				label: __( 'Delete', 'alkamy-custom-types' ),
				isDestructive: true,
				callback: async ( rows: PostTypeItem[] ) => {
					for ( const row of rows ) {
						await apiDelete( `/post-types/${ row.id }` );
					}
					setNotice( { status: 'success', message: __( 'Deleted selected post type(s).', 'alkamy-custom-types' ) } );
					load();
				},
			},
		],
		[ boot.recordsUrl, load ]
	);

	const handleSave = async () => {
		if ( ! editing ) {
			return;
		}
		setSaving( true );
		setNotice( null );
		try {
			if ( editing.id ) {
				await apiPut( `/post-types/${ editing.id }`, editing as Record<string, unknown> );
			} else {
				await apiPost( '/post-types', editing as Record<string, unknown> );
			}
			setEditing( null );
			setNotice( { status: 'success', message: __( 'Post type saved.', 'alkamy-custom-types' ) } );
			await load();
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Could not save post type.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ __( 'Post Types', 'alkamy-custom-types' ) }
				subTitle={ __( 'Register dynamic Custom Post Types with REST support, rewrite slugs, and instant WPDS DataViews.', 'alkamy-custom-types' ) }
				badges={ <span className="alkamy-ct-badge alkamy-ct-badge--neutral">{ `${ total } ${ __( 'total', 'alkamy-custom-types' ) }` }</span> }
				actions={
					<Button
						variant="primary"
						size="compact"
						onClick={ () => setEditing( { ...EMPTY_CPT } ) }
					>
						{ __( 'New Post Type', 'alkamy-custom-types' ) }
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

				<DataViews
					data={ items }
					fields={ fields }
					view={ view }
					onChangeView={ setView }
					actions={ actions }
					paginationInfo={ { totalItems: total, totalPages } }
					defaultLayouts={ { table: {}, list: {} } }
					isLoading={ loading }
					getItemId={ ( item ) => String( item.id ) }
				/>
			</Page>

			{ editing && (
				<Modal
					title={ editing.id ? __( 'Edit Post Type', 'alkamy-custom-types' ) : __( 'New Post Type', 'alkamy-custom-types' ) }
					onRequestClose={ () => setEditing( null ) }
					className="alkamy-ct-modal"
					size="large"
				>
					<div className="alkamy-ct-form-grid">
						<TextControl
							label={ __( 'Plural Label', 'alkamy-custom-types' ) }
							value={ editing.plural_label ?? '' }
							onChange={ ( val ) => {
								const autoSlug = ! editing.id && ! editing.slug
									? val.toLowerCase().replace( /[^a-z0-9]+/g, '_' ).replace( /^_|_$/g, '' ).slice( 0, 20 )
									: editing.slug ?? '';
								setEditing( { ...editing, plural_label: val, slug: autoSlug } );
							} }
						/>
						<TextControl
							label={ __( 'Singular Label', 'alkamy-custom-types' ) }
							value={ editing.singular_label ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, singular_label: val } ) }
						/>
						<TextControl
							label={ __( 'Slug (max 20 chars)', 'alkamy-custom-types' ) }
							value={ editing.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, slug: val.toLowerCase().replace( /[^a-z0-9_-]/g, '' ).slice( 0, 20 ) } ) }
						/>
						<SelectField
							label={ __( 'Status', 'alkamy-custom-types' ) }
							value={ editing.status ?? 'active' }
							options={ [
								{ key: 'active', name: __( 'Active', 'alkamy-custom-types' ) },
								{ key: 'paused', name: __( 'Paused', 'alkamy-custom-types' ) },
							] }
							onChange={ ( val ) => setEditing( { ...editing, status: val as 'active' | 'paused' } ) }
						/>
						<TextControl
							label={ __( 'Dashicon Class', 'alkamy-custom-types' ) }
							value={ editing.menu_icon ?? 'dashicons-admin-post' }
							onChange={ ( val ) => setEditing( { ...editing, menu_icon: val } ) }
						/>
						<TextControl
							label={ __( 'Rewrite Slug (optional)', 'alkamy-custom-types' ) }
							value={ editing.rewrite?.slug ?? '' }
							onChange={ ( val ) => setEditing( { ...editing, rewrite: { slug: val } } ) }
						/>
						<div className="alkamy-ct-form-grid--full">
							<TextareaControl
								label={ __( 'Description', 'alkamy-custom-types' ) }
								value={ editing.description ?? '' }
								onChange={ ( val ) => setEditing( { ...editing, description: val } ) }
							/>
						</div>
						<ToggleControl
							label={ __( 'Publicly queryable', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.is_public ) }
							onChange={ ( v ) => setEditing( { ...editing, is_public: v ? 1 : 0 } ) }
						/>
						<ToggleControl
							label={ __( 'Expose in REST API & Block Editor', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.show_in_rest ) }
							onChange={ ( v ) => setEditing( { ...editing, show_in_rest: v ? 1 : 0 } ) }
						/>
						<ToggleControl
							label={ __( 'Has archive page', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.has_archive ) }
							onChange={ ( v ) => setEditing( { ...editing, has_archive: v ? 1 : 0 } ) }
						/>
						<ToggleControl
							label={ __( 'Hierarchical (like Pages)', 'alkamy-custom-types' ) }
							checked={ Boolean( editing.hierarchical ) }
							onChange={ ( v ) => setEditing( { ...editing, hierarchical: v ? 1 : 0 } ) }
						/>
						<div className="alkamy-ct-form-grid--full">
							<strong style={ { display: 'block', marginBottom: '8px', fontSize: '12px' } }>
								{ __( 'Editor Supports', 'alkamy-custom-types' ) }
							</strong>
							<div className="alkamy-ct-pill-list">
								{ SUPPORTS_LIST.map( ( sup ) => {
									const list = editing.supports ?? [];
									const checked = list.includes( sup );
									return (
										<CheckboxControl
											key={ sup }
											label={ sup }
											checked={ checked }
											onChange={ ( next ) => {
												const updated = next
													? [ ...list, sup ]
													: list.filter( ( x ) => x !== sup );
												setEditing( { ...editing, supports: updated } );
											} }
										/>
									);
								} ) }
							</div>
						</div>
					</div>
					<div className="alkamy-ct-modal-footer">
						<Button variant="tertiary" onClick={ () => setEditing( null ) }>
							{ __( 'Cancel', 'alkamy-custom-types' ) }
						</Button>
						<Button variant="primary" isBusy={ saving } onClick={ handleSave }>
							{ __( 'Save Post Type', 'alkamy-custom-types' ) }
						</Button>
					</div>
				</Modal>
			) }

			<PluginFooter version={ boot.version } />
		</div>
	);
}
