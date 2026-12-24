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
				border: '1px dashed #c3c4c7',
				borderRadius: '6px',
				background: '#f9f9f9',
			},
		} );

		return (
			<>
				<InspectorControls>
					<PanelBody title={ __( 'Form Settings', 'alkamy-custom-types' ) }>
						<TextControl
							label={ __( 'Form Slug', 'alkamy-custom-types' ) }
							help={ __( 'Enter the slug of an active form from Custom Types -> Frontend Forms.', 'alkamy-custom-types' ) }
							value={ attributes.slug }
							onChange={ ( slug ) => setAttributes( { slug } ) }
						/>
					</PanelBody>
				</InspectorControls>
				<div { ...blockProps }>
					<strong>{ __( 'Alkamy Custom Form', 'alkamy-custom-types' ) }</strong>
					<p style={ { margin: '6px 0 0', fontSize: '13px', color: '#50575e' } }>
						{ attributes.slug
							? `${ __( 'Rendering form:', 'alkamy-custom-types' ) } ${ attributes.slug }`
							: __( 'Set a Form Slug in the block inspector to display a frontend form.', 'alkamy-custom-types' ) }
					</p>
				</div>
			</>
		);
	},
	save() {
		return null;
	},
} );
