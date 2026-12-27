=== Alkamy Custom Types ===
Contributors: danielkam
Tags: custom-post-types, custom-fields, custom-tables, options-pages, forms
Requires at least: 6.9
Tested up to: 7.2
Requires PHP: 8.1
Stable tag: 1.3.2
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Create and manage custom post types, taxonomies, custom fields, custom tables, admin views, options pages, and forms in WordPress.

== Description ==

Alkamy Custom Types brings custom post types, taxonomies, custom fields, custom database tables, admin views, options pages, and forms together in one clean, native WordPress admin experience.

= Key Capabilities =

* **Custom Post Types & Taxonomies:** Create, organize, and toggle custom post types and taxonomies with 1-click starter blueprints and automatic permalink updates.
* **Custom Fields & Field Groups:** 24+ field types including Repeaters, Groups, Flexible Content, Gallery, Bidirectional Relationships, Conditional Logic, and Options Pages.
* **Custom Database Tables:** Store structured records in dedicated database tables with indexed columns, live SQL preview, and clean admin browsing.
* **Admin Views & Column Layouts:** Customize columns, sorting, filters, layouts (Table, Grid, List), quick editing, and CSV/JSON export for any post type or custom table.
* **Block Bindings & Block Editor Sidebar:** Connect custom fields directly to core blocks (`alkamy/field`) and edit fields right in the Block Editor sidebar.
* **Forms & Submissions:** Publish accessible forms with the **Alkamy Form** block or `[alkamy_form]` shortcode to collect submissions, create posts, or add custom table records.
* **ACF / SCF JSON Importer & Blueprints:** Import existing ACF or SCF JSON exports and export or import your full site setup as portable JSON.
* **Developer & AI Integrations:** Built on WordPress Design System components, a namespaced REST API (`alkamy-custom-types/v1`), and safe-by-default WordPress Abilities API / MCP tools.

== Installation ==

1. Upload the `alkamy-custom-types` folder to `/wp-content/plugins/`.
2. Activate the plugin through the Plugins menu in WordPress.
3. Open **Custom Types** in WordPress admin to install a starter blueprint, import ACF or SCF JSON, or create your own post types, fields, custom tables, admin views, and forms.

== Changelog ==

= 1.3.2 - 2026-12-27 =
* Docked the plugin footer flush (0px vertical gap) directly above WordPress's #wpfooter across short and tall screens in both Alkamy Admin Shell and stock wp-admin.

= 1.3.1 =
* Fixed horizontal and vertical layout shift when inline-editing DataViews cells by rendering scalar and select editors in an anchored WPDS `Popover` while keeping the cell trigger anchored in place.

= 1.3.0 =
* Added classic `edit.php?post_type=*` list screen replacement (per-post-type toggle and site-wide picker in Tools & Settings for core and third-party post types) with native sidebar menu highlighting and a `?classic=1` escape hatch.
* Added a read-only Classic Column Bridge so third-party plugin columns (such as SEO scores) carry over automatically into WPDS Admin Views alongside native Taxonomy columns.
* Upgraded the Admin View Editor into a full Custom Columns Manager (custom column headings, widths, sorting, toolbar filters, pinned primary filters, inline edit toggles, default sort, and per-page settings).
* Added server-side custom field sorting (`meta_value` / `meta_value_num` and custom table columns), multi-operator server-side filtering (`meta_query`, `tax_query`, status, and custom tables), View Set switching, and click-to-edit inline cells across all Records screens.

= 1.2.1 =
* Rewrote admin microcopy, subtitles, menu labels, starter blueprints, empty states, and notices into calm, plain WordPress English with zero internal engineering jargon.
* Fixed `@wordpress/admin-ui` header stickiness below `#wpadminbar`, `wp-admin` `h1`/subtitle cascade overrides, inverted WPDS surface tokens on pills and cards, paired input alignment, and WCAG AA muted-text contrast.
* Refined the Overview into a deterministic 4-column stat grid, hairline Browse Records list, and balanced 2×2 Starter Blueprints grid, eliminated DataViews column clipping on Post Types and Custom Tables, and added plain-English delete confirmation dialogs across all screens.

= 1.2.0 =
* Replaced all configuration modals with dedicated 2-column editor pages across Post Types, Taxonomies, Field Groups, Custom Tables, Admin Views, and Options Pages.
* Added progressive-disclosure Basic Settings + tabbed Advanced Settings (General, Labels, Visibility, URLs, Permissions, REST API) and 4-tab field accordions for Field Groups.
* Added live SQL preview on the Custom Table Editor and live column layout preview on the Admin View Editor.

= 1.1.0 =
* Added dedicated 2-column Visual Form Editor with real Field Group and Post Type / Custom Table pickers, field composer, and sticky Live Preview.
* Updated `[alkamy_form]` and `alkamy/custom-form` frontend rendering to support responsive 2-column half/full-width grids, custom placeholders, and inline help text.

= 1.0.0 =
* Initial release: Custom Post Types, Taxonomies, Field Groups, Options Pages, Custom Tables, Admin Views, Bidirectional Relationships, Block Bindings (`alkamy/field`), Forms (`alkamy/custom-form` block & shortcode), ACF/SCF JSON importer, REST API (`alkamy-custom-types/v1`), and safe-by-default WordPress Abilities API / MCP tools.
