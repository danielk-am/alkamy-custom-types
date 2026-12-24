import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { Button, CheckboxControl, Popover } from '@wordpress/components';
import { pencil } from '@wordpress/icons';
import type { ReactNode } from 'react';

export interface InlineEditOption {
	value: string;
	label: string;
}

export function InlineEditCell( {
	enabled,
	kind,
	label,
	value,
	options,
	display,
	onSave,
}: {
	enabled: boolean;
	kind: 'text' | 'number' | 'date' | 'email' | 'url' | 'select' | 'boolean' | 'taxonomy';
	label: string;
	value: unknown;
	options?: InlineEditOption[];
	display: ReactNode;
	onSave: ( nextValue: unknown ) => Promise<void>;
} ) {
	const [ editing, setEditing ] = useState( false );
	const [ draft, setDraft ] = useState<unknown>( value );
	const [ saving, setSaving ] = useState( false );
	const [ anchorEl, setAnchorEl ] = useState<HTMLElement | null>( null );

	if ( ! enabled ) {
		return <>{ display }</>;
	}

	const commit = async ( nextVal: unknown ) => {
		setSaving( true );
		try {
			await onSave( nextVal );
			setEditing( false );
		} finally {
			setSaving( false );
		}
	};

	if ( kind === 'boolean' ) {
		const checked = Boolean( value );
		return (
			<button
				type="button"
				className="alkamy-ct-inline-cell alkamy-ct-inline-cell--toggle"
				disabled={ saving }
				aria-label={ `${ __( 'Toggle', 'alkamy-custom-types' ) } ${ label }` }
				onClick={ () => commit( ! checked ) }
			>
				<span>{ saving ? '…' : checked ? __( 'Yes', 'alkamy-custom-types' ) : __( 'No', 'alkamy-custom-types' ) }</span>
			</button>
		);
	}

	const openEditor = () => {
		if ( kind === 'taxonomy' ) {
			setDraft( Array.isArray( value ) ? value.map( Number ) : [] );
		} else {
			setDraft( value ?? '' );
		}
		setEditing( true );
	};

	const draftIds = Array.isArray( draft ) ? draft.map( Number ) : [];

	const commitScalar = () => {
		const nextVal = kind === 'number' && draft !== '' ? Number( draft ) : draft;
		void commit( nextVal );
	};

	return (
		<div className="alkamy-ct-inline-cell-wrap">
			<button
				type="button"
				ref={ setAnchorEl }
				className={ `alkamy-ct-inline-cell ${ editing ? 'is-editing' : '' }` }
				aria-expanded={ editing }
				aria-haspopup="dialog"
				aria-label={ `${ __( 'Edit', 'alkamy-custom-types' ) } ${ label }` }
				onClick={ openEditor }
			>
				<span className="alkamy-ct-inline-cell__value">{ display }</span>
				<span className="alkamy-ct-inline-cell__icon" aria-hidden="true">✎</span>
			</button>

			{ editing && anchorEl && (
				<Popover
					anchor={ anchorEl }
					placement="bottom-start"
					offset={ 6 }
					focusOnMount="firstElement"
					onClose={ () => {
						if ( ! saving ) {
							setEditing( false );
						}
					} }
					className="alkamy-ct-inline-popover"
				>
					<div className="alkamy-ct-inline-popover__body">
						<span className="alkamy-ct-inline-popover__label">
							{ label }
						</span>

						{ kind === 'taxonomy' ? (
							( options ?? [] ).length === 0 ? (
								<p className="alkamy-ct-muted" style={ { margin: '0 0 8px' } }>
									{ __( 'No terms available.', 'alkamy-custom-types' ) }
								</p>
							) : (
								<div className="alkamy-ct-inline-popover__list">
									{ ( options ?? [] ).map( ( opt ) => {
										const id = Number( opt.value );
										const checked = draftIds.includes( id );
										return (
											<CheckboxControl
												key={ opt.value }
												__nextHasNoMarginBottom
												label={ opt.label }
												checked={ checked }
												onChange={ ( next ) =>
													setDraft(
														next
															? [ ...draftIds, id ]
															: draftIds.filter( ( x ) => x !== id )
													)
												}
											/>
										);
									} ) }
								</div>
							)
						) : kind === 'select' ? (
							<select
								className="alkamy-ct-inline-input alkamy-ct-inline-input--popover"
								aria-label={ label }
								value={ String( draft ?? '' ) }
								disabled={ saving }
								onChange={ ( e ) => {
									setDraft( e.target.value );
									void commit( e.target.value );
								} }
								onKeyDown={ ( e ) => {
									if ( e.key === 'Escape' ) {
										setEditing( false );
									}
								} }
							>
								{ ( options ?? [] ).map( ( opt ) => (
									<option key={ opt.value } value={ opt.value }>
										{ opt.label }
									</option>
								) ) }
							</select>
						) : (
							<input
								className="alkamy-ct-inline-input alkamy-ct-inline-input--popover"
								aria-label={ label }
								type={
									kind === 'number'
										? 'number'
										: kind === 'date'
											? 'date'
											: kind === 'email'
												? 'email'
												: kind === 'url'
													? 'url'
													: 'text'
								}
								value={ String( draft ?? '' ) }
								disabled={ saving }
								onChange={ ( e ) => setDraft( e.target.value ) }
								onKeyDown={ ( e ) => {
									if ( e.key === 'Enter' ) {
										e.preventDefault();
										commitScalar();
									} else if ( e.key === 'Escape' ) {
										setEditing( false );
									}
								} }
							/>
						) }

						<div className="alkamy-ct-inline-popover__actions">
							<Button
								variant="tertiary"
								size="small"
								disabled={ saving }
								onClick={ () => setEditing( false ) }
							>
								{ __( 'Cancel', 'alkamy-custom-types' ) }
							</Button>
							{ kind !== 'select' && (
								<Button
									variant="primary"
									size="small"
									isBusy={ saving }
									onClick={ () =>
										kind === 'taxonomy'
											? void commit( draftIds )
											: commitScalar()
									}
								>
									{ __( 'Save', 'alkamy-custom-types' ) }
								</Button>
							) }
						</div>
					</div>
				</Popover>
			) }
		</div>
	);
}

export const inlineEditIcon = pencil;
