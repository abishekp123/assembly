# Assembly development theme shell

This shell belongs to the authenticated Assembly development preview. It contains the header, footer, cart palette and local font files. The merchant-installable extension remains in `extensions/assembly-configurator`.

Use the designated store `assembly-demo-ees1knuh.myshopify.com` and the development theme ID in the editor link printed by `shopify app dev`. Shopify can replace a development theme when a preview is recreated. Confirm its role before preparing or uploading any files. The script retains the installed app block, disables the stock demo sections on the home page, and keeps Shopify’s native cart section and checkout controls. It disables the stock cart recommendation grid and replaces the header and footer groups. Downloaded theme configuration stays under the ignored `.shopify` directory.

## Apply the shell

From `apps/shopify`, with an authenticated Shopify CLI session and the configurator added to the theme:

```sh
set -e
umask 077
work=$(mktemp -d .shopify/assembly-shell.XXXXXX)
mkdir "$work/backup"
store=assembly-demo-ees1knuh.myshopify.com
theme=YOUR_DEVELOPMENT_THEME_ID
shopify=./node_modules/.bin/shopify

"$shopify" theme list --store "$store" --json --no-input \
  | jq -e --arg theme "$theme" '.themes | any(.id == $theme and .role == "development")'
"$shopify" theme pull --store "$store" --theme "$theme" --path "$work/backup" \
  --only 'templates/{index,cart}.json' --only 'sections/{header,footer}-group.json' \
  --force --no-input
node demo-theme/prepare.mjs "$work/backup" "$work/upload"
"$shopify" theme push --store "$store" --theme "$theme" --path "$work/upload" \
  --only 'assets/assembly-*' --only 'sections/assembly-demo-shell.liquid' \
  --only 'sections/{header,footer}-group.json' --only 'templates/{index,cart}.json' \
  --force --nodelete --no-input
```

The CLI force flag allows a partial theme folder. Verify the theme identifier and development role in the result. Reload the CLI preview and run the storefront acceptance suite. To restore the original composition, upload only the four original template and group files from `$work/backup` to the same development theme with `--force --nodelete`.

## Asset provenance

The two Latin font binaries are from Fontsource packages `@fontsource-variable/inter@5.3.0` and `@fontsource/ibm-plex-mono@5.3.0`, with IBM Plex Mono at weight 500. Their licenses are included in the project. The ordinary theme CDN serves them. The extension uses platform font fallbacks unless the host supplies font tokens. Shopify’s extension validator rejects standalone WOFF2 files in the app bundle. [Inter license](../../../docs/licenses/inter-OFL.txt) · [IBM Plex Mono license](../../../docs/licenses/ibm-plex-mono-OFL.txt)
