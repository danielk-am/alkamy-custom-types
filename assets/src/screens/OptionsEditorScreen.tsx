import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import {
	Button,
	Notice,
	Spinner,
	TextControl,
	TextareaControl,
	ToggleControl,
} from '@wordpress/components';
import { apiGet, apiPut } from '../api';
import type { BootConfig, FieldDefinition, OptionsPageItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField } from '../components/SelectField';

interface OptionsValuesPayload {
	page: OptionsPageItem;
	fields: FieldDefinition[];
	values: Record< string, unknown >;
}

export function OptionsEditorScreen( { boot }: { boot: BootConfig } ) {
	const slug = boot.optionsSlug ?? '';
	const [ payload, setPayload ] = useState< OptionsValuesPayload | null >(
		null
	);
	const [ values, setValues ] = useState< Record< string, unknown > >( {} );
	const [ changes, setChanges ] = useState< Record< string, unknown > >( {} );
	const [ dirty, setDirty ] = useState( false );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ notice, setNotice ] = useState< {
		status: 'success' | 'error';
		message: string;
	} | null >( null );

	useEffect( () => {
		if ( ! slug ) {
			return;
		}
		setLoading( true );
		apiGet< OptionsValuesPayload >( `/options-pages/${ slug }/values` )
			.then( ( res ) => {
				setPayload( res );
				setValues( res.values ?? {} );
				setDirty( false );
			} )
			.catch( ( err: unknown ) => {
				setNotice( {
					status: 'error',
					message:
						err instanceof Error
							? err.message
							: __(
									'Could not load options.',
									'alkamy-custom-types'
								),
				} );
			} )
			.finally( () => setLoading( false ) );
	}, [ slug ] );

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			await apiPut( `/options-pages/${ slug }/values`, {
				values: changes,
			} );
			setChanges( {} );
			setDirty( false );
			setNotice( {
				status: 'success',
				message: __( 'Changes saved.', 'alkamy-custom-types' ),
			} );
		} catch ( err: unknown ) {
			setNotice( {
				status: 'error',
				message:
					err instanceof Error
						? err.message
						: __(
								'Could not save options.',
								'alkamy-custom-types'
							),
			} );
		} finally {
			setSaving( false );
		}
	};

	const setFieldValue = ( name: string, val: unknown ) => {
		setChanges( ( prev ) => ( { ...prev, [ name ]: val } ) );
		setValues( ( prev ) => ( { ...prev, [ name ]: val } ) );
		setDirty( true );
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ payload?.page?.page_title ?? slug }
				subTitle={ __(
					'Update these site-wide settings and save your changes.',
					'alkamy-custom-types'
				) }
				actions={
					<Button
						variant="primary"
						size="compact"
						disabled={ ! dirty || saving }
						isBusy={ saving }
						onClick={ handleSave }
					>
						{ __( 'Save Changes', 'alkamy-custom-types' ) }
					</Button>
				}
			>
				{ notice && (
					<div className="alkamy-ct-notice-wrap">
						<Notice
							status={ notice.status }
							onRemove={ () => setNotice( null ) }
						>
							{ notice.message }
						</Notice>
					</div>
				) }
				<div
					className="alkamy-ct-content"
					style={ { maxWidth: '720px' } }
				>
					{ loading ? (
						<div className="alkamy-ct-spinner-wrap" role="status">
							<Spinner />
							<span>
								{ __(
									'Loading options…',
									'alkamy-custom-types'
								) }
							</span>
						</div>
					) : ( payload?.fields?.length ?? 0 ) === 0 ? (
						<div className="alkamy-ct-empty-box">
							<p style={ { margin: 0 } }>
								{ __(
									'No fields are assigned to this page yet. Open Field Groups and add a location rule for this Options Page.',
									'alkamy-custom-types'
								) }
							</p>
							<Button
								variant="secondary"
								size="compact"
								href={ boot.urls.fieldGroups }
							>
								{ __(
									'Open field groups',
									'alkamy-custom-types'
								) }
							</Button>
						</div>
					) : (
						<div className="alkamy-ct-form-grid">
							<SettingFields
								fields={ payload?.fields ?? [] }
								values={ values }
								setFieldValue={ setFieldValue }
							/>
						</div>
					) }
				</div>
			</Page>
			<PluginFooter version={ boot.version } />
		</div>
	);
}

function SettingFields( {
	fields,
	values,
	setFieldValue,
}: {
	fields: FieldDefinition[];
	values: Record< string, unknown >;
	setFieldValue: ( name: string, value: unknown ) => void;
} ) {
	return (
		<>
			{ fields.map( ( f ) => {
				if ( f.type === 'tab' || f.type === 'message' ) {
					return (
						<div
							key={ f.name }
							className="alkamy-ct-form-grid--full"
						>
							<h3>{ f.label }</h3>
							{ f.list_url ? (
								<Button
									variant="secondary"
									size="compact"
									href={ f.list_url }
								>
									{ f.message }
								</Button>
							) : (
								f.message && <p>{ f.message }</p>
							) }
						</div>
					);
				}
				if (
					! ( f.conditional_logic ?? [] ).every( ( rule ) => {
						const raw = values[ rule.field ] ?? '';
						const actual =
							typeof raw === 'boolean'
								? String( Number( raw ) )
								: String( raw );
						switch ( rule.operator ) {
							case 'not_equals':
								return actual !== rule.value;
							case 'gt':
								return (
									actual !== '' &&
									Number( actual ) > Number( rule.value )
								);
							case 'lt':
								return (
									actual !== '' &&
									Number( actual ) < Number( rule.value )
								);
							case 'empty':
								return ! actual || actual === '0';
							case 'not_empty':
								return !! actual && actual !== '0';
							case 'contains':
								return (
									!! rule.value &&
									actual
										.toLowerCase()
										.includes( rule.value.toLowerCase() )
								);
							default:
								return actual === rule.value;
						}
					} )
				) {
					return null;
				}
				const val = values[ f.name ] ?? f.default_value ?? '';
				if ( f.type === 'group' || f.type === 'repeater' ) {
					const repeated = f.type === 'repeater';
					const rows = repeated
						? Array.isArray( val )
							? val
							: []
						: [ val ];
					return (
						<fieldset
							key={ f.name }
							className="alkamy-ct-form-grid--full"
						>
							<legend>{ f.label }</legend>
							{ rows.map( ( row, index ) => {
								const current =
									row && typeof row === 'object' ? row : {};
								return (
									<div
										key={ index }
										className="alkamy-ct-form-grid"
									>
										<SettingFields
											fields={ f.sub_fields ?? [] }
											values={ current }
											setFieldValue={ ( name, value ) => {
												const next = {
													...current,
													[ name ]: value,
												};
												setFieldValue(
													f.name,
													repeated
														? rows.map(
																( item, i ) =>
																	i === index
																		? next
																		: item
															)
														: next
												);
											} }
										/>
										{ repeated && (
											<Button
												size="small"
												isDestructive
												aria-label={
													f.label +
													' ' +
													( index + 1 ) +
													' ' +
													__(
														'Remove row',
														'alkamy-custom-types'
													)
												}
												onClick={ () =>
													setFieldValue(
														f.name,
														rows.filter(
															( _, i ) =>
																i !== index
														)
													)
												}
											>
												{ __(
													'Remove row',
													'alkamy-custom-types'
												) }
											</Button>
										) }
									</div>
								);
							} ) }
							{ repeated && (
								<Button
									size="compact"
									variant="secondary"
									onClick={ () =>
										setFieldValue( f.name, [ ...rows, {} ] )
									}
								>
									{ __( 'Add row', 'alkamy-custom-types' ) }
								</Button>
							) }
						</fieldset>
					);
				}
				if ( f.type === 'post_object' && f.multiple ) {
					return (
						<TextControl
							key={ f.name }
							label={ f.label }
							help={ __(
								'Post IDs, separated by commas.',
								'alkamy-custom-types'
							) }
							value={
								Array.isArray( val )
									? val.join( ',' )
									: String( val )
							}
							onChange={ ( v ) =>
								setFieldValue(
									f.name,
									v.trim()
										? v
												.split( ',' )
												.map( ( id ) => id.trim() )
										: []
								)
							}
						/>
					);
				}
				if ( f.type === 'date' && f.compact_date ) {
					return (
						<TextControl
							key={ f.name }
							label={ f.label }
							type="date"
							value={ String( val ).replace(
								/^(\d{4})(\d{2})(\d{2})$/,
								'$1-$2-$3'
							) }
							onChange={ ( v ) => setFieldValue( f.name, v ) }
						/>
					);
				}
				if ( f.type === 'toggle' ) {
					return (
						<div
							key={ f.name }
							className="alkamy-ct-form-grid--full"
						>
							<ToggleControl
								__nextHasNoMarginBottom
								label={ f.label }
								help={ f.instructions }
								checked={ !! val && val !== '0' }
								onChange={ ( v ) => setFieldValue( f.name, v ) }
							/>
						</div>
					);
				}
				if (
					f.type === 'textarea' ||
					f.type === 'wysiwyg' ||
					f.type === 'code'
				) {
					return (
						<div
							key={ f.name }
							className="alkamy-ct-form-grid--full"
						>
							<TextareaControl
								__nextHasNoMarginBottom
								label={ f.label }
								help={ f.instructions }
								value={ String( val ) }
								onChange={ ( v ) => setFieldValue( f.name, v ) }
							/>
						</div>
					);
				}
				if (
					( f.type === 'select' || f.type === 'radio' ) &&
					f.choices
				) {
					return (
						<SelectField
							key={ f.name }
							label={ f.label }
							value={ String( val ) }
							options={ [
								{
									key: '',
									name: __(
										'— Select —',
										'alkamy-custom-types'
									),
								},
								...Object.entries( f.choices ).map(
									( [ k, v ] ) => ( {
										key: k,
										name: v,
									} )
								),
							] }
							onChange={ ( v ) => setFieldValue( f.name, v ) }
						/>
					);
				}
				return (
					<TextControl
						key={ f.name }
						__next40pxDefaultSize
						__nextHasNoMarginBottom
						label={ f.label }
						help={ f.instructions }
						type={
							f.type === 'email'
								? 'email'
								: f.type === 'url'
									? 'url'
									: f.type === 'number'
										? 'number'
										: 'text'
						}
						value={ String( val ) }
						onChange={ ( v ) => setFieldValue( f.name, v ) }
					/>
				);
			} ) }
		</>
	);
}
