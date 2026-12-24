import { Button, CustomSelectControl, Modal } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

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

const STATUS_LABELS: Record<string, string> = {
	active: __( 'Active', 'alkamy-custom-types' ),
	paused: __( 'Paused', 'alkamy-custom-types' ),
	publish: __( 'Published', 'alkamy-custom-types' ),
	draft: __( 'Draft', 'alkamy-custom-types' ),
	pending: __( 'Pending', 'alkamy-custom-types' ),
	private: __( 'Private', 'alkamy-custom-types' ),
	new: __( 'New', 'alkamy-custom-types' ),
	approved: __( 'Approved', 'alkamy-custom-types' ),
	spam: __( 'Spam', 'alkamy-custom-types' ),
	archived: __( 'Archived', 'alkamy-custom-types' ),
};

export function StatusBadge( { status, label }: { status: string; label?: string } ) {
	const key = status.toLowerCase();
	const variant =
		key === 'active' || key === 'publish' || key === 'approved'
			? 'success'
			: key === 'spam' || key === 'paused' || key === 'draft'
			? 'warning'
			: 'neutral';

	const displayLabel =
		label ??
		STATUS_LABELS[ key ] ??
		( status ? status.charAt( 0 ).toUpperCase() + status.slice( 1 ) : '' );

	return (
		<span className={ `alkamy-ct-badge alkamy-ct-badge--${ variant }` }>
			{ displayLabel }
		</span>
	);
}

export function ConfirmDeleteModal( {
	title,
	message,
	confirmLabel,
	busy = false,
	onConfirm,
	onCancel,
}: {
	title: string;
	message: string;
	confirmLabel?: string;
	busy?: boolean;
	onConfirm: () => void;
	onCancel: () => void;
} ) {
	return (
		<Modal title={ title } onRequestClose={ onCancel } className="alkamy-ct-modal" size="small">
			<p style={ { margin: '0 0 16px', fontSize: '13px', lineHeight: 1.5 } }>{ message }</p>
			<div className="alkamy-ct-modal-footer">
				<Button variant="tertiary" size="compact" onClick={ onCancel } disabled={ busy }>
					{ __( 'Cancel', 'alkamy-custom-types' ) }
				</Button>
				<Button variant="primary" isDestructive size="compact" isBusy={ busy } onClick={ onConfirm }>
					{ confirmLabel ?? __( 'Delete', 'alkamy-custom-types' ) }
				</Button>
			</div>
		</Modal>
	);
}
