import { registerPlugin } from '@wordpress/plugins';
import { PluginDocumentSettingPanel } from '@wordpress/editor';
import { useSelect, useDispatch } from '@wordpress/data';
import { TextControl, TextareaControl, ToggleControl, SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import type { FieldGroupItem } from '../types';
import { PluginFooter } from '../components/PluginFooter';

function CustomFieldsPanel() {
	const boot = window.alkamyCustomTypesEditorBoot;
	const meta = useSelect( ( select ) => {
		const editor = select( 'core/editor' ) as { getEditedPostAttribute?: ( key: string ) => Record<string, unknown> } | undefined;
		return editor?.getEditedPostAttribute?.( 'meta' ) ?? {};
	}, [] );

	const { editPost } = useDispatch( 'core/editor' ) as { editPost: ( patch: Record<string, unknown> ) => void };

	if ( ! boot || ! boot.groups?.length ) {
		return null;
	}

	const setMeta = ( key: string, value: unknown ) => {
		editPost( { meta: { ...meta, [ key ]: value } } );
	};

	return (
		<>
			{ boot.groups.map( ( group: FieldGroupItem ) => (
				<PluginDocumentSettingPanel
					key={ group.slug }
					name={ `alkamy-ct-group-${ group.slug }` }
					title={ group.title }
				>
					<div style={ { display: 'grid', gap: '12px' } }>
						{ ( group.fields ?? [] ).map( ( field ) => {
							if ( field.show_in_rest === false || [ 'google_map', 'tab', 'message' ].includes( field.type ) ) {
								return null;
							}
							const val = meta?.[ field.name ] ?? field.default_value ?? '';
							if ( field.type === 'toggle' ) {
								return (
									<ToggleControl
										key={ field.name }
										__nextHasNoMarginBottom
										label={ field.label }
										help={ field.instructions }
										checked={ Boolean( val ) }
										onChange={ ( v ) => setMeta( field.name, v ) }
									/>
								);
							}
							if ( field.type === 'textarea' || field.type === 'wysiwyg' || field.type === 'code' ) {
								return (
									<TextareaControl
										key={ field.name }
										__nextHasNoMarginBottom
										label={ field.label }
										help={ field.instructions }
										value={ String( val ) }
										onChange={ ( v ) => setMeta( field.name, v ) }
									/>
								);
							}
							if ( ( field.type === 'select' || field.type === 'radio' ) && field.choices ) {
								return (
									<SelectControl
										key={ field.name }
										__next40pxDefaultSize
										__nextHasNoMarginBottom
										label={ field.label }
										value={ String( val ) }
										options={ [
											{ label: __( '— Select —', 'alkamy-custom-types' ), value: '' },
											...Object.entries( field.choices ).map( ( [ k, label ] ) => ( { label, value: k } ) ),
										] }
										onChange={ ( v ) => setMeta( field.name, v ) }
									/>
								);
							}
							return (
								<TextControl
									key={ field.name }
									__next40pxDefaultSize
									__nextHasNoMarginBottom
									label={ field.label }
									help={ field.instructions }
									type={ field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'email' ? 'email' : field.type === 'url' ? 'url' : 'text' }
									value={ typeof val === 'object' ? JSON.stringify( val ) : String( val ) }
									onChange={ ( v ) => setMeta( field.name, field.type === 'number' ? Number( v ) : v ) }
								/>
							);
						} ) }
					</div>
					<PluginFooter version={ boot.version } compact />
				</PluginDocumentSettingPanel>
			) ) }
		</>
	);
}

registerPlugin( 'alkamy-custom-types-fields', {
	render: CustomFieldsPanel,
} );
