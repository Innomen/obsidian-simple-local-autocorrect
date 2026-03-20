#!/bin/bash
# Simple Local Autocorrect CLI Wrapper for Obsidian
# Usage: ./cli-autocorrect.sh <vault> <file-or-folder>

VAULT_NAME="${1:-ObsidianAI}"
TARGET_PATH="${2:-.}"

echo "Simple Local Autocorrect via Obsidian CLI"
echo "========================================="
echo "Vault: $VAULT_NAME"
echo "Target: $TARGET_PATH"
echo ""

# Check if obsidian CLI is available
if ! command -v obsidian &> /dev/null; then
    echo "Error: obsidian CLI not found in PATH"
    echo "Make sure Obsidian CLI is enabled: Settings → General → Command line interface"
    exit 1
fi

# Check if vault exists
VAULT_CHECK=$(obsidian vaults list 2>/dev/null | grep "$VAULT_NAME" || echo "")
if [ -z "$VAULT_CHECK" ]; then
    echo "Error: Vault '$VAULT_NAME' not found"
    echo "Available vaults:"
    obsidian vaults list 2>/dev/null
    exit 1
fi

# Check if Obsidian is running
if ! obsidian version &> /dev/null; then
    echo "Error: Obsidian is not running. Please start Obsidian first."
    exit 1
fi

# Check if plugin is enabled
echo "Checking plugin status..."
PLUGINS=$(obsidian plugins vault="$VAULT_NAME" 2>/dev/null | grep "simple-local-autocorrect" || echo "")
if [ -z "$PLUGINS" ]; then
    echo "Error: Plugin 'simple-local-autocorrect' is not enabled in vault '$VAULT_NAME'"
    echo "Please enable it in Obsidian: Settings → Community Plugins"
    exit 1
fi

echo "Plugin is enabled."
echo ""

# Determine if target is a file or folder
# We'll use obsidian's file listing to check
IS_FILE=$(obsidian files vault="$VAULT_NAME" 2>/dev/null | grep "$TARGET_PATH$" || echo "")

if [ -n "$IS_FILE" ]; then
    echo "Target is a file. Correcting..."
    obsidian eval code="
        const plugin = app.plugins.plugins['simple-local-autocorrect'];
        if (!plugin) {
            console.log('Plugin not loaded');
            return;
        }
        await plugin.cliCorrectFile('$TARGET_PATH', true);
    " vault="$VAULT_NAME"
else
    echo "Target is a folder. Correcting all markdown files..."
    obsidian eval code="
        const plugin = app.plugins.plugins['simple-local-autocorrect'];
        if (!plugin) {
            console.log('Plugin not loaded');
            return;
        }
        await plugin.cliCorrectFolder('$TARGET_PATH', true);
    " vault="$VAULT_NAME"
fi

echo ""
echo "Done!"
