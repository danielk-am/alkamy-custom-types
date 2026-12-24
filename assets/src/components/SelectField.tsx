import { CustomSelectControl } from '@wordpress/components';

export interface SelectOption {
	key: string;
	name: string;
}

export function SelectField( {
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: string;
	options: SelectOption[];
	onChange: ( next: string ) => void;
} ) {
	const selected =
		options.find( ( o ) => o.key === value ) ?? options[ 0 ] ?? { key: '', name: '' };

	return (
		<CustomSelectControl
			__next40pxDefaultSize
			label={ label }
			options={ options }
			value={ selected }
			onChange={ ( { selectedItem } ) => {
				if ( selectedItem ) {
					onChange( selectedItem.key );
				}
			} }
		/>
	);
}

export function StatusBadge( { status }: { status: string } ) {
	const variant =
		status === 'active' || status === 'publish' || status === 'approved'
			? 'success'
			: status === 'spam' || status === 'paused' || status === 'draft'
			? 'warning'
			: 'neutral';

	return (
		<span className={ `alkamy-ct-badge alkamy-ct-badge--${ variant }` }>
			{ status }
		</span>
	);
}
