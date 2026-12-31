# Alkamy Custom Types

Create and manage **Custom Post Types**, **Taxonomies**, **Custom Fields**, **Custom Tables**, **Admin Views**, **Options Pages**, and **Block Bindings** in one clean WordPress admin interface — backed by indexed InnoDB tables, a namespaced REST API (`alkamy-custom-types/v1`), custom capabilities, safe-by-default WordPress Abilities API / MCP tools, and loose integration hooks for standalone **Alkamy Forms**.

## Requirements

- WordPress 6.9+ (tested up to 7.2)
- PHP 8.1+

## Development

```bash
npm install
npm run build
npm test
composer install
composer test
composer phpcs
composer phpstan
```

### Historical field migration

Use `Alkamy\CustomTypes\Service\HistoricalFieldReader` in trusted PHP after authorising the caller and selecting an original field definition server-side. The reader leaves all source data intact. It never installs a global provider, registers routes or executes shortcodes. Never pass a request-supplied definition, name, post ID or storage prefix directly to this service.

```php
$reader = new \Alkamy\CustomTypes\Service\HistoricalFieldReader(
    static function ( string $html ): string {
        $body = wp_filter_content_tags( shortcode_unautop( wpautop( wptexturize( $html ) ) ) );
        return str_replace( ']]>', ']]&gt;', convert_smilies( capital_P_dangit( $body ) ) );
    }
);
$subtitle = $reader->post( $authorised_post_id, $trusted_subtitle_definition );
$rows = $reader->option( 'options', $trusted_repeater_definition );
```

Omit the constructor callback for unformatted rich text. Escape every output for its rendering context. For custom storage, use the registered namespace in place of the default options prefix. Array-format media uses WordPress attachment data with an additional ID key. Verify any additional metadata your templates require. Readers of repeaters larger than 10,000 rows must handle LengthException. Confirm return formats and access controls before replacing a source provider.
