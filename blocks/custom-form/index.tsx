import { registerBlockType } from '@wordpress/blocks';
import { InspectorControls, useBlockProps } from '@wordpress/block-editor';
import { PanelBody, TextControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import metadata from './block.json';

interface BlockAttrs extends Record<string, unknown> {
	slug: string;
}

registerBlockType<BlockAttrs>( metadata.name, {
	edit( { attributes, setAttributes } ) {
		const blockProps = useBlockProps( {
			style: {
				padding: '16px',
				border: '1px dashed #dbdbdb',
				borderRadius: '4px',
				background: '#fcfcfc',
			},
		} );

		return (
			<>
				<InspectorControls>
					<PanelBody title={ __( 'Form Settings', 'alkamy-custom-types' ) }>
						<TextControl
							__next40pxDefaultSize
							__nextHasNoMarginBottom
							label={ __( 'Form Key', 'alkamy-custom-types' ) }
							help={ __( 'Enter the key of an active form from Custom Types → Forms.', 'alkamy-custom-types' ) }
							value={ attributes.slug }
							onChange={ ( slug ) => setAttributes( { slug } ) }
						/>
					</PanelBody>
				</InspectorControls>
				<div { ...blockProps }>
					<strong>{ __( 'Alkamy Form', 'alkamy-custom-types' ) }</strong>
					<p style={ { margin: '6px 0 0', fontSize: '13px', color: '#6e6e6e' } }>
						{ attributes.slug
							? `${ __( 'Form:', 'alkamy-custom-types' ) } ${ attributes.slug }`
							: __( 'Enter a form key in the block settings to display a form.', 'alkamy-custom-types' ) }
					</p>
				</div>
			</>
		);
	},
	save() {
		return null;
	},
} );
