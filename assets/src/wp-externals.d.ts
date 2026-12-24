declare module '@wordpress/plugins' {
	export function registerPlugin(
		name: string,
		settings: { render: () => JSX.Element | null; icon?: unknown }
	): void;
}

declare module '@wordpress/editor' {
	import type { ReactNode } from 'react';
	export function PluginDocumentSettingPanel( props: {
		name: string;
		title: string;
		children?: ReactNode;
	} ): JSX.Element;
}

declare module '@wordpress/blocks' {
	export function registerBlockType<T extends Record<string, unknown> = Record<string, unknown>>(
		name: string,
		settings: {
			edit: ( props: {
				attributes: T;
				setAttributes: ( patch: Partial<T> ) => void;
			} ) => JSX.Element;
			save: () => null;
		}
	): void;
}

declare module '@wordpress/block-editor' {
	import type { ReactNode } from 'react';
	export function InspectorControls( props: { children?: ReactNode } ): JSX.Element;
	export function useBlockProps( extra?: Record<string, unknown> ): Record<string, unknown>;
}
