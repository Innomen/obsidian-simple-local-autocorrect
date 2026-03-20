#!/bin/bash
# Simple Local Autocorrect CLI
# Usage: ./autocorrect-cli.sh <vault> <file-or-folder>

VAULT="${1:-ObsidianAI}"
TARGET="${2:-Test Autocorrect.md}"

if [ -z "$TARGET" ]; then
    echo "Usage: ./autocorrect-cli.sh <vault> <file.md>"
    echo "   or: ./autocorrect-cli.sh <vault> <folder/>"
    exit 1
fi

# Determine if it's a file or folder
# Files usually have .md extension
if [[ "$TARGET" == *.md ]]; then
    echo "Correcting file: $TARGET"
    obsidian eval code="
        (async () => {
            const plugin = app.plugins.plugins['simple-local-autocorrect'];
            if (!plugin) {
                console.log('Plugin not found. Is it enabled?');
                return;
            }
            await plugin.cliCorrectFile('$TARGET', true);
        })();
    " vault="$VAULT"
else
    echo "Correcting folder: $TARGET"
    obsidian eval code="
        (async () => {
            const plugin = app.plugins.plugins['simple-local-autocorrect'];
            if (!plugin) {
                console.log('Plugin not found. Is it enabled?');
                return;
            }
            await plugin.cliCorrectFolder('$TARGET', false);
        })();
    " vault="$VAULT"
fi
