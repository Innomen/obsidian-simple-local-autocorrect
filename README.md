# Simple Local Autocorrect - FAILED PROJECT

> **⚠️ This project does not work and is abandoned.**
> 
> See "Why This Failed" below for technical details.

## What Was Attempted

A fully local, AI-powered autocorrect plugin for Obsidian using Transformers.js and tiny LLMs (T5 models ~60-220MB).

## Why This Failed

### The Technical Problem

Transformers.js v3 (which provides the T5 models) uses **ONNX Runtime Web** for model inference. ONNX Runtime requires **WebAssembly (WASM)** with **Web Workers** for the AI model to run.

**Obsidian's Electron environment blocks this:**

1. **Web Workers in WASM**: ONNX Runtime creates workers dynamically to run the model
2. **Electron Security**: Obsidian's Electron blocks `new Worker()` for dynamically created workers from CDN-loaded scripts
3. **Error**: `Failed to resolve module specifier 'worker_threads'`
4. **Result**: The AI model downloads successfully but cannot initialize

### Attempted Solutions That Failed

| Solution | Why It Failed |
|----------|---------------|
| Direct Transformers.js import | WASM workers blocked by Electron |
| Hidden iframe trick (like Smart Connections) | Same worker restriction applies in iframe |
| `numThreads: 1, proxy: false` | ONNX still tries to load worker code |
| CPU-only backend | Not supported by Transformers.js v3 |
| Different T5 models | All use same ONNX backend |

### The German Output Bug

When we bypassed the worker issue using iframes, the T5 models consistently output **German translations** instead of English corrections. This is likely because:
- T5-base was trained on multilingual data
- Without proper task prefixes, it defaults to translation
- The "grammar:" prefix doesn't work as expected for base T5

### Why Smart Connections Works

Smart Connections uses Transformers.js for **embeddings** (vector representations), not text generation. Embeddings use a different ONNX model path that doesn't require the same worker setup.

### What Would Work

| Approach | Why It Would Work |
|----------|-------------------|
| **Ollama** (local API) | Runs model in separate process, HTTP API |
| **LM Studio** | Same as Ollama, GUI + API |
| **Python backend** | Separate Python process, no browser restrictions |
| **GGML/GGUF models** | Different runtime (llama.cpp), no ONNX |
| **External spell checker** | Native binary (aspell/hunspell) via Node child_process |

## Project Structure (For Reference)

```
├── main.ts              # Main plugin code
├── manifest.json        # Plugin metadata
├── package.json         # Dependencies (empty - no npm deps)
├── tsconfig.json        # TypeScript config
├── esbuild.config.mjs   # Build config
└── README.md            # This file
```

## What Was Implemented

Despite the failure, the codebase includes:

- ✅ Obsidian plugin architecture
- ✅ Settings UI
- ✅ Hotkey support (Ctrl+Shift+S for spelling)
- ✅ CLI commands for automation
- ✅ Iframe-based AI isolation
- ✅ Self-test commands
- ✅ Markdown-aware correction (preserves code blocks, YAML)

All of this works **except the AI model execution**.

## How to Use This Codebase

If you want to revive this project with a different approach:

1. **Ollama route** (recommended):
   ```bash
   # Install Ollama
   curl -fsSL https://ollama.com/install.sh | sh
   # Run a tiny model
   ollama run phi3:mini
   # Plugin calls localhost:11434
   ```

2. **Native spell checker route**:
   ```typescript
   // Use Node child_process to call aspell
   import { exec } from 'child_process';
   exec(`echo "${text}" | aspell -a`);
   ```

3. **GGML route**:
   - Use `llama-node` or similar
   - Requires native Node addon compilation

## License

MIT - Feel free to use this code as a starting point for a working solution.

## Final Notes

This was an educational failure. The web AI ecosystem (Transformers.js, ONNX Runtime) is designed for standard browsers, not Electron apps with security restrictions. Local LLMs in Obsidian require either:
- External API (Ollama/LM Studio)
- Native binaries (not WASM)
- Obsidian plugin API changes (unlikely)

Good luck to anyone who picks this up.
