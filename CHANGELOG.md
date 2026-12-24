# Changelog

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
