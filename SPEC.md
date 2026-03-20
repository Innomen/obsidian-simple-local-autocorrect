# Simple Local Autocorrect - Technical Specification

**Status:** FAILED / ABANDONED  
**Date:** 2026-03-20  
**Reason:** Technical impossibility with current stack

---

## 1. Project Goal

Create an Obsidian plugin that provides AI-powered autocorrect using local LLMs (no cloud, no API keys, fully private).

## 2. Architecture

### 2.1 Design Decisions

| Decision | Rationale |
|----------|-----------|
| Transformers.js | Run models in browser, no backend needed |
| T5-small (60MB) | Tiny, fast, designed for text-to-text |
| Hidden iframe | Isolate AI model from Obsidian main thread |
| Q8 quantization | Balance speed and quality |
| CLI + GUI | Support both interactive and automation use cases |

### 2.2 Component Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    Obsidian Electron                        │
│  ┌─────────────────┐    ┌───────────────────────────────┐  │
│  │   Main Plugin   │    │      Hidden Iframe            │  │
│  │   (main.ts)     │◄──►│  ┌─────────────────────────┐  │  │
│  │                 │    │  │  Transformers.js v3     │  │  │
│  │  - Commands     │    │  │  - ONNX Runtime Web     │  │  │
│  │  - Settings     │    │  │  - T5 Model (WASM)      │  │  │
│  │  - File I/O     │    │  └─────────────────────────┘  │  │
│  └─────────────────┘    └───────────────────────────────┘  │
│                                                             │
│  ❌ WASM Workers BLOCKED by Electron security               │
└─────────────────────────────────────────────────────────────┘
```

## 3. Implementation Details

### 3.1 Plugin Commands

| Command | ID | Description |
|---------|-----|-------------|
| Correct Selection | `correct-selection` | Hotkey-triggered text correction |
| Correct Current File | `correct-current-file` | Correct entire active file |
| CLI Test | `cli-test` | Self-test with sample text |

### 3.2 CLI Methods

```typescript
cliCorrectFile(filePath: string, save: boolean): Promise<string>
cliCorrectFolder(folderPath: string, recursive: boolean): Promise<void>
cliRunTest(): Promise<void>
```

### 3.3 Message Passing (Iframe Communication)

```
Main Thread ←→ Iframe
    │              │
    ├─ load ───────►│
    │              ├─ loadModel()
    │◄─ result ────┤
    │              │
    ├─ correct ────►│
    │              ├─ pipeline()
    │◄─ result ────┤
```

## 4. Technical Failure Analysis

### 4.1 Root Cause

**ONNX Runtime Web** requires Web Workers for model execution. Workers are created dynamically via `new Worker(blobURL)`. Obsidian's Electron blocks this for security.

### 4.2 Error Chain

```
1. Transformers.js pipeline() called
2. ONNX Runtime Web initialized
3. WASM backend attempts to load
4. worker_threads module requested
5. Electron blocks: "Failed to resolve module specifier 'worker_threads'"
6. Backend initialization fails
7. Model cannot run
```

### 4.3 Attempted Mitigations

| Attempt | Code | Result |
|---------|------|--------|
| Disable workers | `env.backends.onnx.wasm.numThreads = 1` | Failed - ONNX still loads worker code |
| Disable proxy | `env.backends.onnx.wasm.proxy = false` | Failed - same issue |
| Iframe isolation | Hidden iframe with module script | Failed - same restrictions apply |
| WebGL backend | Check `WebGLRenderingContext` | Failed - not available for T5 |
| Direct CPU | `device: 'cpu'` | Failed - still uses WASM workers |

### 4.4 Why Smart Connections Works

Smart Connections uses **embeddings** (sentence-transformers), which:
- Use different ONNX model architecture
- Don't require the same worker threading
- Can run in main thread

Text generation (T5) requires autoregressive inference, which needs workers for performance.

## 5. Alternative Approaches

### 5.1 Ollama (Recommended)

```
┌─────────────────────────────────────┐
│           Obsidian Plugin           │
│         (HTTP client only)          │
└──────────────┬──────────────────────┘
               │ HTTP localhost:11434
               ▼
┌─────────────────────────────────────┐
│              Ollama                 │
│    (Separate process, native code)  │
│         - phi3:mini (2GB)           │
│         - llama3.2:1b (1.3GB)       │
│         - qwen2.5:0.5b (400MB)      │
└─────────────────────────────────────┘
```

**Pros:** Works, fast, many models  
**Cons:** External dependency, larger models

### 5.2 Native Spell Checker

```typescript
import { exec } from 'child_process';
const correct = (text) => {
  return new Promise((resolve) => {
    exec(`echo "${text}" | aspell -a`, (err, stdout) => {
      // Parse aspell output
      resolve(corrected);
    });
  });
};
```

**Pros:** Fast, deterministic, tiny  
**Cons:** Not AI, limited correction capability

### 5.3 GGML/GGUF with llama-node

```typescript
import { LlamaModel } from 'llama-node';
const model = new LlamaModel({
  modelPath: 'tinyllama-1.1b-q4.gguf'
});
```

**Pros:** Native speed, no workers needed  
**Cons:** Requires native compilation, platform-specific

## 6. Lessons Learned

1. **Web AI ≠ Electron AI** - Browser-based AI libraries assume standard browser environment
2. **WASM workers are restricted** - Electron security model blocks dynamic worker creation
3. **Test early on target platform** - What works in Chrome doesn't work in Obsidian
4. **Embedding ≠ Generation** - Different ONNX code paths, different restrictions
5. **Fallback is essential** - Always have a non-WASM backup plan

## 7. Code Quality

Despite failure, the codebase demonstrates:

- ✅ Clean TypeScript architecture
- ✅ Proper Obsidian plugin patterns
- ✅ Async/await throughout
- ✅ Error handling
- ✅ User-friendly settings UI
- ✅ CLI integration
- ✅ Self-testing capability

## 8. Conclusion

This project failed because of a **platform mismatch**: Transformers.js is designed for standard browsers, not Electron apps with security restrictions.

**To make this work:**
- Use external API (Ollama)
- Use native binary (not WASM)
- Wait for Obsidian plugin API changes (unlikely)
- Use rule-based correction (not AI)

---

*End of Specification*
