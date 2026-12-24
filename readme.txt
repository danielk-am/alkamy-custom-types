=== Alkamy Custom Types ===
Contributors: danielkam
Tags: custom-post-types, custom-fields, dataviews, custom-tables, design-system
Requires at least: 6.9
Tested up to: 7.2
Requires PHP: 8.1
Stable tag: 1.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

WordPress Design System studio for Custom Post Types, Taxonomies, Custom Fields, HPOS Custom Tables, DataViews, Options Pages, and Frontend Forms.

== Description ==

Alkamy Custom Types replaces fragmented custom post type, custom field, admin column, and frontend form plugins with one cohesive, high-performance WordPress Design System (`@wordpress/admin-ui`, `@wordpress/dataviews`, `@wordpress/components`, `@wordpress/theme`) plugin backed by HPOS-style custom database tables, a namespaced REST API (`alkamy-custom-types/v1`), native WordPress Block Bindings (`alkamy/field`), and opt-in WordPress Abilities API / MCP Adapter tools.

= Key Capabilities =

* **Custom Post Types & Taxonomies:** Create, edit, clone, and toggle CPTs and taxonomies with 1-click starter blueprints and automatic rewrite management.
* **Custom Fields & Field Groups:** 24+ field types including Repeaters, Groups, Flexible Content, Gallery, Bidirectional Relationships (indexed join table), Conditional Logic, and Options Pages.
* **HPOS Custom Database Tables:** Design typed custom entity tables with composite indexes, provision real InnoDB tables via `dbDelta()`, and manage records in native WPDS DataViews.
* **Custom DataViews & Column Presets:** Configure columns, sorting, filters, layouts (Table, Grid, List), inline DataForm quick-edit, bulk actions, and CSV/JSON export for any CPT or Custom Table.
* **Block Bindings & Block Editor Panel:** Bind allowlisted fields directly to core blocks via `alkamy/field` and edit fields cleanly inside the Block Editor sidebar.
* **Frontend Forms & Submissions:** Render accessible forms via the `alkamy/custom-form` block or `[alkamy_form]` shortcode to collect entries, create/edit posts, or insert custom table rows.
* **ACF / SCF JSON Importer & Blueprints:** Import existing ACF/SCF JSON exports directly and export/import full site content models as portable JSON.
* **Safe-by-Default Abilities API & MCP:** Expose schema and per-target CRUD tools to AI agents only when explicitly opted in.

== Installation ==

1. Upload the `alkamy-custom-types` folder to `/wp-content/plugins/`.
2. Activate the plugin through the Plugins menu in WordPress.
3. Open **Custom Types** in `wp-admin` to install a starter blueprint, import ACF/SCF JSON, or design your own post types, fields, custom tables, DataViews, and frontend forms.

== Changelog ==

= 1.2.0 =
* Replaced all schema configuration modals with dedicated server-routed 2-column WPDS editor pages across Post Types, Taxonomies, Field Groups, Custom Tables, DataViews, and Options Pages.
* Added ACF Pro-style Basic Settings + tabbed Advanced Configuration (General, Labels, Visibility, URLs, Permissions, REST API) for Post Types, Taxonomies, and Options Pages, and 4-tab field accordions (General, Validation, Presentation & Block Bindings, Conditional Logic + Sub-Fields) for Field Groups.
* Added live SQL DDL preview on the Custom Table Editor and live column layout preview with real field pickers on the DataView Editor.

= 1.1.0 =
* Added dedicated server-routed 2-column WPDS Visual Form Editor with real Field Group and Post Type / Custom Table pickers, inline field composer (add, reorder, half/full width, required/visibility/placeholder overrides), and sticky Live Frontend Preview.
* Updated `[alkamy_form]` and `alkamy/custom-form` frontend rendering to support responsive 2-column half/full-width grids, custom placeholders, and inline help text.

= 1.0.0 =
* Initial release: Custom Post Types, Taxonomies, Field Groups, Options Pages, HPOS Custom Database Tables, Custom DataViews & Column Presets, Bidirectional Relationships, Block Bindings (`alkamy/field`), Frontend Forms (`alkamy/custom-form` block & shortcode), ACF/SCF JSON importer, REST API (`alkamy-custom-types/v1`), and safe-by-default WordPress Abilities API / MCP tools.
