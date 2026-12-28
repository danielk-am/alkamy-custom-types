export type ScreenId =
	| 'overview'
	| 'post_types'
	| 'post_type_editor'
	| 'taxonomies'
	| 'taxonomy_editor'
	| 'field_groups'
	| 'field_group_editor'
	| 'tables'
	| 'table_editor'
	| 'views'
	| 'view_editor'
	| 'options_pages'
	| 'options_page_editor'
	| 'options_editor'
	| 'records'
	| 'settings';

export interface BootConfig {
	screen: ScreenId;
	targetKind?: 'post_type' | 'custom_table';
	targetSlug?: string;
	optionsSlug?: string;
	entityId?: number;
	version: string;
	restRoot: string;
	nonce: string;
	ajaxUrl?: string;
	classicColsNonce?: string;
	adminUrl: string;
	recordsUrl: string;
	urls: {
		overview: string;
		postTypes: string;
		postTypeEditor: string;
		taxonomies: string;
		taxonomyEditor: string;
		fieldGroups: string;
		fieldGroupEditor: string;
		tables: string;
		tableEditor: string;
		views: string;
		viewEditor: string;
		optionsPages: string;
		optionsPageEditor: string;
		settings: string;
	};
	canManage: boolean;
	canEdit: boolean;
	canDelete: boolean;
}

export interface EditorContextPayload {
	field_groups: FieldGroupItem[];
	post_types: PostTypeItem[];
	wp_post_types: Array<{ slug: string; label: string }>;
	taxonomies: TaxonomyItem[];
	wp_taxonomies: Array<{ slug: string; label: string }>;
	options_pages: OptionsPageItem[];
	tables: CustomTableItem[];
	table_prefix?: string;
	site_url?: string;
}

export interface PostTypeItem {
	id: number;
	slug: string;
	singular_label: string;
	plural_label: string;
	description: string;
	status: 'active' | 'paused';
	menu_icon: string;
	menu_position: number;
	is_public: number;
	show_in_rest: number;
	has_archive: number;
	hierarchical: number;
	supports: string[];
	taxonomies: string[];
	labels?: Record<string, string>;
	rewrite: { slug?: string; with_front?: boolean };
	args?: Record<string, unknown>;
	updated_gmt: string;
}

export interface TaxonomyItem {
	id: number;
	slug: string;
	singular_label: string;
	plural_label: string;
	description: string;
	status: 'active' | 'paused';
	object_types: string[];
	is_public: number;
	show_in_rest: number;
	hierarchical: number;
	show_admin_column: number;
	labels?: Record<string, string>;
	rewrite: { slug?: string; with_front?: boolean; hierarchical?: boolean };
	args?: Record<string, unknown>;
	updated_gmt: string;
}

export interface FieldDefinition {
	key?: string;
	name: string;
	label: string;
	type: string;
	instructions?: string;
	placeholder?: string;
	default_value?: string;
	required?: boolean;
	message?: string;
	list_url?: string;
	multiple?: boolean;
	compact_date?: boolean;
	return_format?: string;
	show_in_rest?: boolean;
	allow_in_bindings?: boolean;
	show_in_dataview?: boolean;
	bidirectional?: boolean;
	target_post_type?: string;
	target_taxonomy?: string;
	min?: number | null;
	max?: number | null;
	maxlength?: number | null;
	choices?: Record<string, string>;
	sub_fields?: FieldDefinition[];
	conditional_logic?: Array<{ field: string; operator: string; value: string }>;
}

export interface LocationRule {
	param: 'post_type' | 'taxonomy' | 'options_page' | 'custom_table' | 'user';
	operator: '==' | '!=';
	value: string;
}

export interface FieldGroupItem {
	id: number;
	slug: string;
	title: string;
	description: string;
	status: 'active' | 'paused';
	position: string;
	priority: string;
	location_rules: LocationRule[];
	fields: FieldDefinition[];
	updated_gmt: string;
}

export interface TableColumnDef {
	name: string;
	label: string;
	type: 'string' | 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime' | 'enum' | 'json';
	required?: boolean;
	indexed?: boolean;
	unique?: boolean;
	show_in_view?: boolean;
	default_value?: string;
	choices?: string[];
}

export interface CustomTableItem {
	id: number;
	slug: string;
	singular_label: string;
	plural_label: string;
	description: string;
	table_name: string;
	status: 'active' | 'paused';
	schema_version: number;
	columns: TableColumnDef[];
	row_count?: number;
	provisioned?: boolean;
	ddl?: string;
	updated_gmt: string;
}

export interface ColumnConfig {
	key: string;
	label?: string;
	width?: string;
	sortable?: boolean;
	filterable?: boolean;
	primary_filter?: boolean;
	editable?: boolean;
}

export interface TaxonomyTermItem {
	id: number;
	slug: string;
	name: string;
}

export interface TaxonomySchemaDef {
	slug: string;
	label: string;
	hierarchical: boolean;
	terms: TaxonomyTermItem[];
}

export interface ClassicColumnDef {
	key: string;
	label: string;
}

export interface SavedViewItem {
	id: number;
	slug: string;
	title: string;
	target_kind: 'post_type' | 'custom_table';
	target_slug: string;
	is_default: number;
	layout_type: 'table' | 'grid' | 'list';
	columns: string[];
	filters: Array<Record<string, unknown>>;
	view_config: {
		per_page?: number;
		sort_field?: string;
		sort_direction?: 'asc' | 'desc';
		inline_edit_default?: boolean;
		column_configs?: Record<string, ColumnConfig>;
		[key: string]: unknown;
	};
	updated_gmt: string;
}

export interface OptionsPageItem {
	id: number;
	slug: string;
	page_title: string;
	menu_title: string;
	parent_slug: string;
	capability: string;
	menu_icon: string;
	menu_position: number;
	status: 'active' | 'paused';
	values: Record<string, unknown>;
	updated_gmt: string;
}

export interface RecordItem {
	id: number;
	title?: string;
	status: string;
	post_type?: string;
	native_edit_url?: string;
	permalink?: string;
	created_gmt: string;
	updated_gmt: string;
	fields: Record<string, unknown>;
	taxonomies?: Record<string, TaxonomyTermItem[]>;
	classic_columns?: Record<string, { text: string; html: string }>;
}

export interface PluginSettings {
	enable_block_bindings: boolean;
	enable_editor_sidebar: boolean;
	enable_local_json_sync: boolean;
	local_json_path: string;
	default_per_page: number;
	replace_classic_lists: string[];
	enable_classic_column_bridge: boolean;
	mcp_public_schema: boolean;
	mcp_public_post_types: string[];
	mcp_public_tables: string[];
	delete_data_on_uninstall: boolean;
}

declare global {
	interface Window {
		alkamyCustomTypesBoot?: BootConfig;
		alkamyCustomTypesEditorBoot?: {
			postType: string;
			groups: FieldGroupItem[];
			version: string;
		};
	}
}
