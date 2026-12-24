# Alkamy Custom Types v1.0.0 — Architecture & Design Specification

**Date:** 2026-12-24  
**Plugin Name:** Alkamy Custom Types  
**Slug / Text Domain:** `alkamy-custom-types`  
**PHP Namespace:** `Alkamy\CustomTypes\` (`src/`), Tests `Alkamy\CustomTypes\Tests\` (`tests/phpunit/`)  
**Constants:** `ALKAMY_CUSTOM_TYPES_VERSION` (`1.0.0`), `ALKAMY_CUSTOM_TYPES_FILE`, `ALKAMY_CUSTOM_TYPES_DIR`, `ALKAMY_CUSTOM_TYPES_URL`, `ALKAMY_CUSTOM_TYPES_DB_VERSION` (`1.0.0`)  
**DB Version Option:** `alkamy_custom_types_db_version`  
**Settings Option:** `alkamy_custom_types_settings` (`autoload = false`)  
**REST Namespace:** `alkamy-custom-types/v1`  
**Abilities Category:** `alkamy-custom-types`  
**Cache Group:** `alkamy_custom_types`  
**Minimum Requirements:** WordPress `6.9+` (tested up to `7.2`), PHP `8.1+`

---

## 1. Intent & Why

WordPress sites that model structured content currently stitch together five overlapping legacy plugins (ACF PRO, ACPT, Admin Columns Pro + ACF Add-on, Advanced Forms Pro, Frontend Admin Pro), each bringing legacy PHP list tables, `wp_postmeta` EAV bottlenecks, jQuery/Select2 chrome, and zero WordPress Abilities API / MCP support.

**Alkamy Custom Types** unifies the entire structured-content lifecycle in one native **WordPress Design System (WPDS)** plugin backed by **HPOS-style custom database tables**:
- **Custom Post Types & Taxonomies** registered dynamically on `init`, with 1-click starter blueprints.
- **Custom Fields & Field Groups** (24+ field types including Repeater, Group, Flexible Content, Gallery, Bidirectional Relationships, Conditional Logic, Options Pages, and native WordPress `alkamy/field` Block Bindings).
- **Custom Database Tables (HPOS-style Custom Entities)** designed in the UI, provisioned via `dbDelta()` as real indexed InnoDB tables (`{$wpdb->prefix}alkamy_entity_<slug>`), and exposed automatically to DataViews, REST, CSV/JSON export, and Abilities/MCP.
- **Custom DataViews & Column Presets** (`@wordpress/dataviews` `DataViews` + `DataForm`) for any CPT, Custom Table, or Form Entries — with configurable columns, sorting, filtering, inline quick-edit, bulk actions, and CSV/JSON export.
- **Frontend Forms & Submissions** rendered via the `alkamy/custom-form` Gutenberg block or `[alkamy_form]` shortcode (scoped CSS, zero admin leak) with access restrictions, honeypot + nonce + rate-limit protection, merge-tag email notifications, and a Submissions DataView.
- **Migration & Portability:** 1-click **ACF / SCF JSON Importer** + full **Blueprint Export/Import** (Local JSON).

---

## 2. Database Schema (Pillars 1 & 4 — 9 HPOS-Style Custom Tables)

All tables use InnoDB, `$wpdb->get_charset_collate()`, `dbDelta()`-safe DDL (`PRIMARY KEY  (id)`), plain-English names (`<= 26` unprefixed chars), and composite indexes aligned to `DataViews` queries:

1. `{$wpdb->prefix}alkamy_types_post_types` — CPT registry (`slug` UNIQUE, labels, icon, flags, `supports_json`, `taxonomies_json`, `rewrite_json`, `args_json`, `status`, timestamps).
2. `{$wpdb->prefix}alkamy_types_taxonomies` — Taxonomy registry (`slug` UNIQUE, labels, `object_types_json`, flags, `rewrite_json`, `args_json`, `status`, timestamps).
3. `{$wpdb->prefix}alkamy_types_field_groups` — Field Groups (`slug` UNIQUE, `title`, `description`, `status`, `position`, `priority`, `location_rules_json`, `fields_json`, `settings_json`, timestamps).
4. `{$wpdb->prefix}alkamy_types_options_pages` — Options Pages (`slug` UNIQUE, `page_title`, `menu_title`, `parent_slug`, `capability`, `menu_icon`, `menu_position`, `status`, `values_json`, timestamps).
5. `{$wpdb->prefix}alkamy_types_tables` — Custom Entity Table definitions (`slug` UNIQUE, `singular_label`, `plural_label`, `table_name`, `status`, `schema_version`, `columns_json`, `indexes_json`, `settings_json`, timestamps). Provisioned tables use `{$wpdb->prefix}alkamy_entity_<slug>`.
6. `{$wpdb->prefix}alkamy_types_views` — Saved Custom DataViews / Column Presets (`slug` UNIQUE, `title`, `target_kind`, `target_slug`, `is_default`, `layout_type`, `view_config_json`, `columns_json`, `filters_json`, timestamps).
7. `{$wpdb->prefix}alkamy_types_forms` — Frontend Form definitions (`slug` UNIQUE, `title`, `status`, `action_type`, `target_slug`, `field_group_ids_json`, `restrictions_json`, `notifications_json`, `settings_json`, `submission_count`, timestamps).
8. `{$wpdb->prefix}alkamy_types_entries` — Form Submissions (`form_id`, `form_slug`, `status`, `user_id`, `object_type`, `object_id`, `payload_json`, `meta_json`, `ip_hash`, timestamps).
9. `{$wpdb->prefix}alkamy_types_relations` — Indexed bidirectional relationship join table (`field_key`, `source_type`, `source_id`, `target_type`, `target_id`, `sort_order`, `created_gmt`).

---

## 3. Capabilities, Security, REST & Abilities/MCP

- **Custom Capabilities (`Alkamy\CustomTypes\Security\Capabilities`):**
  - Primitive: `read_alkamy_custom_types`, `edit_alkamy_custom_types`, `delete_alkamy_custom_types`, `manage_alkamy_custom_types`, `manage_alkamy_custom_tables`.
  - Meta (`map_meta_cap`): `read_alkamy_custom_type_record`, `edit_alkamy_custom_type_record`, `delete_alkamy_custom_type_record`.
  - Granted to `administrator` on activation and self-healed on `SchemaManager::maybe_upgrade()`.
- **REST API (`alkamy-custom-types/v1`):**
  - Full CRUD for `/post-types`, `/taxonomies`, `/field-groups`, `/options-pages` (+ `/options-pages/{slug}/values`), `/tables` (+ `/tables/{slug}/provision`, `/tables/{slug}/records`), `/views`, `/forms` (+ `/forms/{slug}/submit`, `/entries`), `/records/{kind}/{target}` (unified DataViews backend + CSV/JSON export), `/blueprints` (starter templates, export/import, ACF/SCF JSON import), `/settings`, and `/overview`.
  - Every admin route requires authentication (`401`) and matching `alkamy_custom_types` capability (`403`). Only `/forms/{slug}/submit` honors form-configured public access with nonce, honeypot, and rate limiting.
  - Strict field allowlisting (`password` fields never exposed over REST, Block Bindings, or MCP).
- **WordPress Abilities API / MCP Adapter (`alkamy-custom-types`):**
  - Registers schema & record abilities on `wp_abilities_api_categories_init` and `wp_abilities_api_init`, routed through the exact same services and capabilities.
  - `meta.mcp.public` defaults strictly to `false` per target until explicitly enabled in *Tools & Settings*.

---

## 4. Multi-Screen WPDS Admin UI (Non-SPA)

Server-routed `wp-admin` pages under **Custom Types** (`alkamy-custom-types`):
1. `alkamy-custom-types` — Overview, Starter Blueprints & Quick Import
2. `alkamy-custom-types-post-types` — Post Types (`Page` + `DataViews` + `DataForm`)
3. `alkamy-custom-types-taxonomies` — Taxonomies (`Page` + `DataViews` + `DataForm`)
4. `alkamy-custom-types-field-groups` — Field Groups & Visual Field Builder
5. `alkamy-custom-types-tables` — Custom Tables Schema Designer & Provisioner
6. `alkamy-custom-types-views` — DataViews & Column Preset Builder
7. `alkamy-custom-types-records` — Unified Live DataViews Records Browser (for any CPT or Custom Table, with inline edit, filters, bulk actions, CSV/JSON export)
8. `alkamy-custom-types-options-pages` — Options Pages Manager + dynamically registered WPDS Options Pages
9. `alkamy-custom-types-forms` — Frontend Forms & Submissions DataView
10. `alkamy-custom-types-settings` — Tools, ACF/SCF JSON Importer, Blueprint Export/Import & MCP Opt-In

Every screen follows `admin-ui-page-grammar.md`: full-bleed `#wpcontent`, native `@wordpress/admin-ui` `Page` header (no top brand banner), compact CTA + `⋮` `DropdownMenu`, root `@wordpress/dataviews`, `CustomSelectControl` in modals, `--wpds-*` tokens, and quiet `12px` Alkamy footer above `#wpfooter`.
