# Changelog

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
