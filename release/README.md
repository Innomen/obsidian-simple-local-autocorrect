# Simple Local Autocorrect for Obsidian

A minimal, privacy-focused Obsidian plugin that corrects spelling in selected text using a **local** AI model. No API keys, no cloud services, no data leaving your device.

## Features

- 🔒 **100% Private** - Everything runs locally in your browser
- ⚡ **Fast** - Uses tiny quantized models (~60MB)
- 🎯 **Simple** - Select text, press hotkey, get corrections
- 🔧 **Works Offline** - Model downloads once, then works anywhere

## How to Use

1. **Select** text in your note (click and drag to highlight)
2. **Press the hotkey** (configure in Settings → Hotkeys → "Correct selected text")
3. **Done!** Text is corrected in place

## Setup

### 1. Install the Plugin

Copy this folder to your Obsidian vault's `.obsidian/plugins/` directory.

### 2. Install Dependencies

```bash
cd /path/to/your/vault/.obsidian/plugins/simple-local-autocorrect
npm install
npm run build
```

### 3. Enable & Configure

1. Open Obsidian Settings → Community Plugins
2. Enable "Simple Local Autocorrect"
3. Go to Settings → Hotkeys
4. Search for "Correct selected text"
5. Assign a hotkey (recommended: `Ctrl+Shift+C` or `Cmd+Shift+C`)

### 4. First Use

The first time you correct text, the AI model will download (~60MB). This takes 30-60 seconds depending on your connection. The model is then cached for future use.

## Model Options

| Model | Size | Speed | Quality |
|-------|------|-------|---------|
| T5 Small (default) | ~60MB | Fast | Good |
| FLAN-T5 Small | ~80MB | Fast | Better |

All models are quantized to Q8 for optimal size/speed/quality balance.

## What It Corrects

- **Spelling mistakes** - "teh" → "the"
- **Capitalization** - "i think" → "I think", "london" → "London"

It does **NOT**:
- Change grammar or word order
- Rephrase sentences
- Fix punctuation (mostly)

## Privacy

This plugin uses [Transformers.js](https://github.com/xenova/transformers.js) to run models directly in your browser. Your text never leaves your device - no API calls, no servers, no tracking.

## Requirements

- Obsidian v1.5.3 or later
- Internet connection for first model download
- Works on Desktop and Mobile

## Development

```bash
# Install dependencies
npm install

# Development build with watch
npm run dev

# Production build
npm run build
```

## Credits

- Built with [Transformers.js](https://github.com/xenova/transformers.js) by Xenova
- Uses Google's T5 models via Hugging Face
- Inspired by existing autocorrect plugins but reimagined for privacy and simplicity

## License

MIT
