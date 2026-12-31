# Changelog

## 2.3.3

* Move WooCommerce product-scoped field groups into Product data -> tabs when WooCommerce is active, keeping standalone classic metaboxes on non-product post types with full save parity.

## 2.3.2

* Update WPDS and classic metabox footers to show the Alkamy wordmark and plugin name on the left with right-aligned Help and Changelog GitHub links beside the version number.

## 2.3.1

* Allow dedicated classic editors to own selected fields on both display and save.

## 2.3.0

* Preserve multi-post selections, dates, map attributes and internal list links. Support reviewed settings routes without modifying the original options.

## 2.2.1

* Preserve flattened group and repeater metadata when editing nested post fields.

## 2.2.0

* Add a read-only PHP reader for historical field values and nested options.

## 2.1.0

* Import SCF settings pages, layout controls, map coordinates and sibling conditions with review safeguards.

## 2.0.0 — 2026-12-28

- **Breaking architectural change:** Decoupled the embedded Forms module (`FormService`, `FormRenderer`, `FormsScreen`, `FormEditorScreen`, `blocks/custom-form`, frontend form bundle, and `/forms` & `/entries` REST routes) into the standalone **Alkamy Forms** plugin so `[alkamy_form]`, `alkamy/form`, and `alkamy/custom-form` have zero collisions.
- **Non-destructive database preservation:** Stopped registering `alkamy_types_forms` and `alkamy_types_entries` for fresh installs while preserving existing legacy tables intact during upgrades and uninstalls for 1-click migration in Alkamy Forms.
- Added `FormsBridge` (`alkamy_forms_external_targets` filter and `alkamy_forms_dispatch_custom_table` action) so standalone Alkamy Forms can discover active Custom Tables and Field Groups and insert sanitized rows into Custom Tables.
- Updated `BlueprintService` to omit `forms` from new exports while gracefully ignoring legacy `forms` keys in pre-2.0 blueprint JSON imports.

## 1.3.2 — 2026-12-27

- Docked the plugin footer flush (0px vertical gap) directly above WordPress's `#wpfooter` across short and tall screens in both Alkamy Admin Shell and stock `wp-admin`.

## 1.3.1 — 2026-12-25

- Fixed horizontal and vertical layout shift when inline-editing DataViews cells in `RecordsScreen` by rendering text, number, date, email, URL, and select editors inside an anchored WPDS `Popover` while keeping the cell trigger anchored in place.

## 1.3.0 — 2026-12-25

- Added classic `edit.php?post_type=*` list screen replacement (per-post-type toggle in Post Type Editor Visibility tab and site-wide picker in Tools & Settings for any core or third-party post type) with native sidebar menu highlighting (`parent_file` / `submenu_file`) and a `?classic=1` escape hatch.
- Added `ClassicColumnsBridge` to discover and safely bridge read-only third-party `manage_{post_type}_posts_columns` columns (such as Alkamy SEO scores) into WPDS Admin Views, plus first-class native Taxonomy columns with term pills, filtering, and inline editing.
- Upgraded `ViewEditorScreen` into a full Custom Columns Manager (custom heading, width, sortable, filterable, pinned primary filter, inline editable, default sort column/direction, items per page, and inline-edit default).
- Added server-side custom column sorting and rich multi-operator filtering across `RecordsService` (`WP_Query` `meta_query` + `tax_query`) and `DynamicTableManager` (parameterized SQL operators), plus View Set switching and click-to-edit inline cells (`InlineEditCell`) in `RecordsScreen`.

## 1.2.1 — 2026-12-25

- Rewrote admin microcopy, subtitles, menu labels, starter blueprints, empty states, and notices into plain WordPress English (removing internal developer jargon and fixing 3 factual mismatches in starter blueprint descriptions).
- Fixed `@wordpress/admin-ui@3.4.1` hashed CSS Module selectors so page headers stay static below `#wpadminbar` and 2-column workspaces stretch cleanly to the footer.
- Fixed `wp-admin` `common.css` cascade-layer overrides on `<Page>` `h1` and subtitles, corrected inverted WPDS surface tokens (fixing invisible pills), aligned paired form controls (`__next40pxDefaultSize` / `__nextHasNoMarginBottom`), and raised muted-text contrast to WCAG AA.
- Upgraded Overview layout (4-column stat grid, hairline Browse Records list, balanced 2×2 Starter Blueprints grid), prevented DataViews column clipping on Post Types and Custom Tables, removed non-entity header count badges, upgraded embedded Block Editor / classic metabox footers, and added delete confirmation modals across all screens.

## 1.2.0 — 2026-12-25

- Replaced all schema configuration modals with dedicated server-routed 2-column WPDS editor pages for Post Types, Taxonomies, Field Groups, Custom Tables, DataViews, and Options Pages.
- Added ACF Pro-style progressive disclosure (Basic Settings + tabbed Advanced Configuration for Labels, Visibility, URLs, Permissions, and REST API) and 4-tab Field Group accordions (General + Sub-Fields, Validation, Presentation & Block Bindings, Conditional Logic).
- Added real-time `CREATE TABLE` DDL preview in Custom Table Editor, real field/column pickers + live layout preview in DataView Editor, and unified `GET /alkamy-custom-types/v1/editor-context`.

## 1.1.0 — 2026-12-24

- Added dedicated server-routed 2-column WPDS Visual Form Editor (`?page=alkamy-custom-types-form-editor`) with real Field Group, Post Type, and Custom Table pickers, visual field composer (inline fields, drag-free up/down ordering, half/full width, required/visibility/placeholder/help overrides), and sticky Live Frontend Preview.
- Upgraded `FormService::resolve_form_fields()` and `FormRenderer` with inline custom fields, field ordering, per-field overrides, and responsive 2-column grid layout.

## 1.0.0 — 2026-12-24

- Initial release of Alkamy Custom Types.
- 9 HPOS-style custom database tables (`alkamy_types_*`) plus dynamic user-defined entity table provisioning (`alkamy_entity_*`).
- Multi-screen server-routed WPDS Admin UI (`@wordpress/admin-ui` `Page`, root `@wordpress/dataviews`, `@wordpress/components`, `@wordpress/theme` tokens, quiet Alkamy footer).
- Custom Post Types, Taxonomies, Field Groups (24+ field types, Repeater, Group, Flexible Content, Conditional Logic, Bidirectional Relations), Options Pages, Custom DataViews/Column Presets, and Frontend Forms + Submissions.
- Native WordPress Block Bindings (`alkamy/field`), Block Editor Document Sidebar, `alkamy/custom-form` Gutenberg block, and `[alkamy_form]` shortcode.
- ACF/SCF JSON importer, Blueprint Export/Import, REST API (`alkamy-custom-types/v1`), and safe-by-default WordPress Abilities API / MCP integration.
