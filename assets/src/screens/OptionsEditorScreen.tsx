import { useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Page } from '@wordpress/admin-ui';
import { Button, Notice, Spinner, TextControl, TextareaControl, ToggleControl } from '@wordpress/components';
import { apiGet, apiPut } from '../api';
import type { BootConfig, FieldDefinition, OptionsPageItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';
import { SelectField } from '../components/SelectField';

interface OptionsValuesPayload {
	page: OptionsPageItem;
	fields: FieldDefinition[];
	values: Record<string, unknown>;
}

export function OptionsEditorScreen( { boot }: { boot: BootConfig } ) {
	const slug = boot.optionsSlug ?? '';
	const [ payload, setPayload ] = useState<OptionsValuesPayload | null>( null );
	const [ values, setValues ] = useState<Record<string, unknown>>( {} );
	const [ dirty, setDirty ] = useState( false );
	const [ loading, setLoading ] = useState( true );
	const [ saving, setSaving ] = useState( false );
	const [ notice, setNotice ] = useState<{ status: 'success' | 'error'; message: string } | null>( null );

	useEffect( () => {
		if ( ! slug ) {
			return;
		}
		setLoading( true );
		apiGet<OptionsValuesPayload>( `/options-pages/${ slug }/values` )
			.then( ( res ) => {
				setPayload( res );
				setValues( res.values ?? {} );
				setDirty( false );
			} )
			.catch( ( err: unknown ) => {
				setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to load options.', 'alkamy-custom-types' ) } );
			} )
			.finally( () => setLoading( false ) );
	}, [ slug ] );

	const handleSave = async () => {
		setSaving( true );
		setNotice( null );
		try {
			await apiPut( `/options-pages/${ slug }/values`, { values } );
			setDirty( false );
			setNotice( { status: 'success', message: __( 'Options saved.', 'alkamy-custom-types' ) } );
		} catch ( err: unknown ) {
			setNotice( { status: 'error', message: err instanceof Error ? err.message : __( 'Failed to save options.', 'alkamy-custom-types' ) } );
		} finally {
			setSaving( false );
		}
	};

	const setFieldValue = ( name: string, val: unknown ) => {
		setValues( ( prev ) => ( { ...prev, [ name ]: val } ) );
		setDirty( true );
	};

	return (
		<div className="alkamy-ct-shell">
			<Page
				title={ payload?.page?.page_title ?? slug }
				subTitle={ __( 'Global options stored cleanly in Alkamy Custom Types and bindable via alkamy/field Block Bindings.', 'alkamy-custom-types' ) }
				actions={
					<Button
						variant="primary"
						size="compact"
						disabled={ ! dirty || saving }
						isBusy={ saving }
						onClick={ handleSave }
					>
						{ __( 'Save Options', 'alkamy-custom-types' ) }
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
				<div className="alkamy-ct-content" style={ { maxWidth: '720px' } }>
					{ loading ? (
						<Spinner />
					) : ( payload?.fields?.length ?? 0 ) === 0 ? (
						<p>
							{ __( 'No Field Groups are attached to this Options Page yet. Attach a Field Group with location rule options_page ==', 'alkamy-custom-types' ) }{ ' ' }
							<code className="alkamy-ct-code">{ slug }</code>.
						</p>
					) : (
						<div className="alkamy-ct-form-grid">
							{ ( payload?.fields ?? [] ).map( ( f ) => {
								const val = values[ f.name ] ?? f.default_value ?? '';
								if ( f.type === 'toggle' ) {
									return (
										<div key={ f.name } className="alkamy-ct-form-grid--full">
											<ToggleControl
												label={ f.label }
												help={ f.instructions }
												checked={ Boolean( val ) }
												onChange={ ( v ) => setFieldValue( f.name, v ) }
											/>
										</div>
									);
								}
								if ( f.type === 'textarea' || f.type === 'wysiwyg' || f.type === 'code' ) {
									return (
										<div key={ f.name } className="alkamy-ct-form-grid--full">
											<TextareaControl
												label={ f.label }
												help={ f.instructions }
												value={ String( val ) }
												onChange={ ( v ) => setFieldValue( f.name, v ) }
											/>
										</div>
									);
								}
								if ( ( f.type === 'select' || f.type === 'radio' ) && f.choices ) {
									return (
										<SelectField
											key={ f.name }
											label={ f.label }
											value={ String( val ) }
											options={ [
												{ key: '', name: '— Select —' },
												...Object.entries( f.choices ).map( ( [ k, v ] ) => ( { key: k, name: v } ) ),
											] }
											onChange={ ( v ) => setFieldValue( f.name, v ) }
										/>
									);
								}
								return (
									<TextControl
										key={ f.name }
										label={ f.label }
										help={ f.instructions }
										type={ f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : f.type === 'number' ? 'number' : 'text' }
										value={ String( val ) }
										onChange={ ( v ) => setFieldValue( f.name, v ) }
									/>
								);
							} ) }
						</div>
					) }
				</div>
			</Page>
			<PluginFooter version={ boot.version } />
		</div>
	);
}
