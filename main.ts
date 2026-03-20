import {
	Plugin,
	PluginSettingTab,
	Setting,
	App,
	Editor,
	Notice,
	TFile,
} from "obsidian";

interface SimpleAutocorrectSettings {
	showNotifications: boolean;
	autoSave: boolean;
}

const DEFAULT_SETTINGS: SimpleAutocorrectSettings = {
	showNotifications: true,
	autoSave: true,
};

const MODEL_ID = 'vennify/t5-base-grammar-correction';
const MODEL_SIZE = '~220MB';

export default class SimpleAutocorrectPlugin extends Plugin {
	settings: SimpleAutocorrectSettings;
	private iframe: HTMLIFrameElement | null = null;
	private modelLoaded: boolean = false;
	private modelLoading: boolean = false;
	private messageQueue: Record<number, {resolve: (value: any) => void, reject: (reason: any) => void}> = {};

	async onload() {
		await this.loadSettings();

		this.addCommand({
			id: 'correct-selection',
			name: 'Correct selected text',
			editorCallback: (editor: Editor) => {
				this.correctSelection(editor);
			}
		});

		this.addCommand({
			id: 'correct-current-file',
			name: 'Correct current file',
			callback: () => {
				this.correctCurrentFile();
			}
		});

		this.addCommand({
			id: 'cli-test',
			name: 'CLI: Run self-test',
			callback: () => {
				this.runCliTest();
			}
		});

		this.addSettingTab(new SimpleSettingTab(this.app, this));
		console.log('Simple Autocorrect: Plugin loaded');
	}

	onunload() {
		this.destroyIframe();
	}

	destroyIframe() {
		if (this.iframe) {
			this.iframe.remove();
			this.iframe = null;
		}
		this.modelLoaded = false;
	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
		this.destroyIframe();
	}

	async initIframe(): Promise<void> {
		if (this.iframe) return;

		console.log('Simple Autocorrect: Creating iframe for AI model...');

		this.iframe = document.createElement('iframe');
		this.iframe.style.display = 'none';
		this.iframe.id = 'simple-autocorrect-iframe';
		document.body.appendChild(this.iframe);

		// Listen for messages from iframe
		window.addEventListener('message', this.handleMessage.bind(this));

		// Load Transformers.js in the iframe
		this.iframe.srcdoc = `
			<html>
			<body>
				<script type="module">
					import { pipeline, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.0/+esm';
					
					env.allowLocalModels = false;
					env.allowRemoteModels = true;
					
					let pipeline_instance = null;
					
					async function loadModel(model_id) {
						console.log('Iframe: Loading model...');
						pipeline_instance = await pipeline('text2text-generation', model_id, {
							dtype: 'q8',
							progress_callback: (x) => {
								if (x.status === 'progress' && x.progress) {
									window.parent.postMessage({
										type: 'progress',
										progress: Math.round(x.progress)
									}, '*');
								}
							}
						});
						console.log('Iframe: Model loaded!');
						return true;
					}
					
					async function correctText(text) {
						if (!pipeline_instance) throw new Error('Model not loaded');
						console.log('Iframe: Correcting:', text);
						const prompt = 'grammar: ' + text;
						const result = await pipeline_instance(prompt, {
							max_new_tokens: Math.min(text.length + 10, 200),
							num_beams: 1,
							do_sample: false
						});
						console.log('Iframe: Raw result:', result);
						if (!result || result.length === 0) return text;
						let corrected = result[0].generated_text;
						corrected = corrected.replace(/^grammar:\s*/i, '').trim();
						console.log('Iframe: Cleaned:', corrected);
						return corrected || text;
					}
					
					window.addEventListener('message', async (event) => {
						const { type, id, text, model_id } = event.data;
						try {
							if (type === 'load') {
								const result = await loadModel(model_id);
								window.parent.postMessage({ type: 'result', id, result }, '*');
							} else if (type === 'correct') {
								const result = await correctText(text);
								window.parent.postMessage({ type: 'result', id, result }, '*');
							}
						} catch (error) {
							window.parent.postMessage({ type: 'error', id, error: error.message }, '*');
						}
					});
					
					window.parent.postMessage({ type: 'ready' }, '*');
				</script>
			</body>
			</html>
		`;

		// Wait for iframe to be ready
		await new Promise<void>((resolve, reject) => {
			const handler = (event: MessageEvent) => {
				if (event.data?.type === 'ready') {
					window.removeEventListener('message', handler);
					resolve();
				}
			};
			window.addEventListener('message', handler);
			setTimeout(() => reject(new Error('Iframe timeout')), 10000);
		});

		console.log('Simple Autocorrect: Iframe ready');
	}

	handleMessage(event: MessageEvent) {
		const { type, id, result, error, progress } = event.data;
		
		if (type === 'progress') {
			console.log(`Simple Autocorrect: Loading ${progress}%`);
			return;
		}

		if (type === 'result' || type === 'error') {
			const pending = this.messageQueue[id];
			if (pending) {
				delete this.messageQueue[id];
				if (type === 'error') {
					pending.reject(new Error(error));
				} else {
					pending.resolve(result);
				}
			}
		}
	}

	async sendMessage(type: string, data: any): Promise<any> {
		if (!this.iframe) {
			throw new Error('Iframe not initialized');
		}

		const id = Date.now() + Math.random();
		
		return new Promise((resolve, reject) => {
			this.messageQueue[id] = { resolve, reject };
			this.iframe!.contentWindow!.postMessage({ type, id, ...data }, '*');
			
			// Timeout after 30 seconds
			setTimeout(() => {
				if (this.messageQueue[id]) {
					delete this.messageQueue[id];
					reject(new Error('Request timeout'));
				}
			}, 30000);
		});
	}

	async loadModel(): Promise<void> {
		if (this.modelLoading || this.modelLoaded) return;

		this.modelLoading = true;
		console.log('Simple Autocorrect: Loading AI model...');

		try {
			await this.initIframe();
			await this.sendMessage('load', { model_id: MODEL_ID });
			this.modelLoaded = true;
			console.log('Simple Autocorrect: AI model loaded successfully!');
		} catch (error) {
			console.error('Simple Autocorrect: Failed to load AI model:', error);
			throw error;
		} finally {
			this.modelLoading = false;
		}
	}

	async correctText(text: string): Promise<string> {
		if (!this.modelLoaded) {
			await this.loadModel();
		}

		if (!text || text.trim().length < 3) return text;
		if (this.shouldSkipCorrection(text)) return text;

		return await this.sendMessage('correct', { text });
	}

	private shouldSkipCorrection(text: string): boolean {
		if (/^https?:\/\//.test(text)) return true;
		if (/^[\w.-]+@[\w.-]+\.\w+$/.test(text)) return true;
		if (/^\/[\w\/\.-]+$/.test(text)) return true;
		if (/^<[^>]+>$/.test(text)) return true;
		return false;
	}

	async correctSelection(editor: Editor): Promise<void> {
		const selectedText = editor.getSelection();
		if (!selectedText || selectedText.trim().length === 0) {
			new Notice('No text selected!');
			return;
		}

		const notice = this.settings.showNotifications ? new Notice('Correcting...', 0) : null;

		try {
			const corrected = await this.correctText(selectedText);
			if (corrected !== selectedText) {
				const from = editor.getCursor('from');
				const to = editor.getCursor('to');
				editor.replaceRange(corrected, from, to);
				const newTo = { line: from.line, ch: from.ch + corrected.length };
				editor.setSelection(from, newTo);
				if (this.settings.showNotifications) new Notice('Corrected!');
			} else {
				if (this.settings.showNotifications) new Notice('No changes needed.');
			}
		} catch (error) {
			console.error('Correction failed:', error);
			new Notice('Correction failed!');
		} finally {
			notice?.hide();
		}
	}

	async correctCurrentFile(): Promise<void> {
		const activeFile = this.app.workspace.getActiveFile();
		if (!activeFile) {
			new Notice('No active file');
			return;
		}
		await this.correctFile(activeFile);
	}

	async correctFile(file: TFile): Promise<void> {
		if (file.extension !== 'md') {
			new Notice('Can only correct markdown files');
			return;
		}

		const notice = this.settings.showNotifications ? new Notice(`Correcting ${file.name}...`, 0) : null;

		try {
			const content = await this.app.vault.read(file);
			const corrected = await this.correctMarkdown(content);
			if (corrected !== content) {
				await this.app.vault.modify(file, corrected);
				if (this.settings.showNotifications) new Notice(`Corrected ${file.name}!`);
			} else {
				if (this.settings.showNotifications) new Notice('No changes needed.');
			}
		} catch (error) {
			console.error('Correction failed:', error);
			new Notice('Correction failed!');
		} finally {
			notice?.hide();
		}
	}

	async correctMarkdown(content: string): Promise<string> {
		const frontmatterMatch = content.match(/^---\n[\s\S]*?\n---\n/);
		let frontmatter = '';
		let body = content;
		
		if (frontmatterMatch) {
			frontmatter = frontmatterMatch[0];
			body = content.substring(frontmatter.length);
		}

		const lines = body.split('\n');
		const correctedLines: string[] = [];
		let inCodeBlock = false;

		for (const line of lines) {
			if (line.trim().startsWith('```')) {
				inCodeBlock = !inCodeBlock;
				correctedLines.push(line);
				continue;
			}

			if (inCodeBlock || this.isMarkdownOnlyLine(line)) {
				correctedLines.push(line);
				continue;
			}

			const listMatch = line.match(/^(\s*[-*+\d.]\s+)(.*)$/);
			if (listMatch) {
				const correctedContent = await this.correctText(listMatch[2]);
				correctedLines.push(listMatch[1] + correctedContent);
				continue;
			}

			const quoteMatch = line.match(/^(\s*>\s*)(.*)$/);
			if (quoteMatch) {
				const correctedContent = await this.correctText(quoteMatch[2]);
				correctedLines.push(quoteMatch[1] + correctedContent);
				continue;
			}

			correctedLines.push(await this.correctText(line));
		}

		return frontmatter + correctedLines.join('\n');
	}

	private isMarkdownOnlyLine(line: string): boolean {
		const patterns = [
			/^#{1,6}\s*$/, /^\s*```/, /^\s*---\s*$/, /^\s*\|[-\s|]*\|/,
			/^\s*\[.*\]:\s*.*$/, /^\s*<!?--.*$/
		];
		return patterns.some(p => p.test(line));
	}

	// CLI Methods
	async runCliTest(): Promise<void> {
		console.log('========================================');
		console.log('Simple Autocorrect: Self-Test');
		console.log('========================================');
		
		const testContent = `# Autocorrect Test

This documment has speling erors.
- teh quick brown fox
- I aam going to teh store
`;
		
		const testFileName = 'Autocorrect-Self-Test.md';
		
		try {
			let file = this.app.vault.getAbstractFileByPath(testFileName);
			if (!file) {
				file = await this.app.vault.create(testFileName, testContent);
			} else if (file instanceof TFile) {
				await this.app.vault.modify(file, testContent);
			}
			
			if (!(file instanceof TFile)) {
				console.error('Failed to create test file');
				return;
			}
			
			console.log('Step 1: Loading AI model...');
			console.log('(This may take 30-60s on first run)');
			
			const startTime = Date.now();
			const content = await this.app.vault.read(file);
			const corrected = await this.correctMarkdown(content);
			const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
			
			console.log(`\nStep 2: Completed in ${elapsed}s`);
			
			if (content !== corrected) {
				await this.app.vault.modify(file, corrected);
				console.log('✓ Corrections applied');
				
				const origLines = content.split('\n');
				const corrLines = corrected.split('\n');
				console.log('\nChanges:');
				for (let i = 0; i < origLines.length; i++) {
					if (origLines[i] !== corrLines[i]) {
						console.log(`  Line ${i + 1}:`);
						console.log(`    - ${origLines[i]}`);
						console.log(`    + ${corrLines[i]}`);
					}
				}
			} else {
				console.log('No changes (AI may have failed)');
			}
			
			console.log('\n✓ Test complete!');
			const leaf = this.app.workspace.getLeaf();
			await leaf.openFile(file);
			
		} catch (error) {
			console.error('\n✗ Test failed:', error);
		}
		
		console.log('========================================');
	}

	async cliRunTest(): Promise<void> {
		console.log('========================================');
		console.log('Simple Autocorrect: CLI Self-Test');
		console.log('========================================');
		
		const testContent = `# CLI Autocorrect Test

This documment has sevaral speling erors.
- teh quick brown fox jumps
- I aam going to teh store
- recieve is often mispelled
`;
		
		const testFileName = 'Autocorrect-CLI-Test.md';
		
		try {
			let file = this.app.vault.getAbstractFileByPath(testFileName);
			if (!file) {
				file = await this.app.vault.create(testFileName, testContent);
			} else if (file instanceof TFile) {
				await this.app.vault.modify(file, testContent);
			}
			
			if (!(file instanceof TFile)) {
				console.error('Failed to create test file');
				return;
			}
			
			console.log('Loading AI model (first run may take 30-60s)...');
			
			const startTime = Date.now();
			const content = await this.app.vault.read(file);
			const corrected = await this.correctMarkdown(content);
			const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
			
			console.log(`\nTest completed in ${elapsed}s`);
			
			if (content !== corrected) {
				await this.app.vault.modify(file, corrected);
				console.log('✓ Corrections applied');
				
				const origLines = content.split('\n');
				const corrLines = corrected.split('\n');
				console.log('\nChanges:');
				for (let i = 0; i < origLines.length; i++) {
					if (origLines[i] !== corrLines[i]) {
						console.log(`  Line ${i + 1}:`);
						console.log(`    - ${origLines[i]}`);
						console.log(`    + ${corrLines[i]}`);
					}
				}
			} else {
				console.log('No changes (AI may have failed)');
			}
			
			console.log(`\nView results: ${testFileName}`);
			
		} catch (error) {
			console.error('\n✗ Test failed:', error);
		}
		
		console.log('========================================');
	}

	async cliCorrectFile(filePath: string, save: boolean = true): Promise<string> {
		console.log(`Processing: ${filePath}`);
		
		const file = this.app.vault.getAbstractFileByPath(filePath);
		if (!file || !(file instanceof TFile) || file.extension !== 'md') {
			console.error(`Invalid file: ${filePath}`);
			return '';
		}

		const originalContent = await this.app.vault.read(file);
		console.log('Loading AI model...');
		const correctedContent = await this.correctMarkdown(originalContent);

		if (originalContent === correctedContent) {
			console.log('No corrections needed.');
			return originalContent;
		}

		const origLines = originalContent.split('\n');
		const corrLines = correctedContent.split('\n');
		let changes = 0;
		
		for (let i = 0; i < origLines.length; i++) {
			if (origLines[i] !== corrLines[i]) {
				console.log(`  Line ${i + 1}:`);
				console.log(`    - ${origLines[i]}`);
				console.log(`    + ${corrLines[i]}`);
				changes++;
			}
		}
		
		console.log(`Made ${changes} corrections.`);
		
		if (save && this.settings.autoSave) {
			await this.app.vault.modify(file, correctedContent);
			console.log('Saved.');
		}

		return correctedContent;
	}

	async cliCorrectFolder(folderPath: string, recursive: boolean = false): Promise<void> {
		console.log(`Processing folder: ${folderPath}`);
		
		const files = this.app.vault.getMarkdownFiles().filter(f => {
			if (recursive) return f.path.startsWith(folderPath);
			return f.parent?.path === folderPath;
		});

		console.log(`Found ${files.length} files`);
		if (files.length > 0) console.log('Loading AI model...');

		let correctedCount = 0;
		for (const file of files) {
			const original = await this.app.vault.read(file);
			const corrected = await this.correctMarkdown(original);
			
			if (original !== corrected) {
				if (this.settings.autoSave) await this.app.vault.modify(file, corrected);
				console.log(`✓ ${file.path}`);
				correctedCount++;
			} else {
				console.log(`  ${file.path}`);
			}
		}

		console.log(`\nCorrected ${correctedCount}/${files.length} files.`);
	}
}

class SimpleSettingTab extends PluginSettingTab {
	plugin: SimpleAutocorrectPlugin;
	constructor(app: App, plugin: SimpleAutocorrectPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}
	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.createEl('h2', { text: 'Simple Local Autocorrect' });
		
		containerEl.createEl('div', { text: `Model: T5 Small (${MODEL_SIZE})` }).style.fontWeight = 'bold';
		containerEl.createEl('div', { text: 'Optimized for spelling correction. Uses hidden iframe for AI.', cls: 'setting-item-description' });

		new Setting(containerEl)
			.setName('Auto-save')
			.addToggle(t => t.setValue(this.plugin.settings.autoSave)
				.onChange(async (v) => { this.plugin.settings.autoSave = v; await this.plugin.saveSettings(); }));

		containerEl.createEl('h3', { text: 'Hotkey' });
		containerEl.createEl('div').innerHTML = `
			<p>Set in <strong>Settings → Hotkeys → "Correct selected text"</strong></p>
			<p>Recommended: <code>Ctrl+Shift+S</code> (S = Spelling)</p>
		`;

		containerEl.createEl('h3', { text: 'CLI Usage' });
		containerEl.createEl('div').innerHTML = `
			<pre><code># Run self-test
obsidian eval code="(async()=>{const p=app.plugins.plugins['simple-local-autocorrect'];await p.cliRunTest()})()" vault="YourVault"

# Correct a file
obsidian eval code="(async()=>{const p=app.plugins.plugins['simple-local-autocorrect'];await p.cliCorrectFile('Note.md')})()" vault="YourVault"

# Correct folder
obsidian eval code="(async()=>{const p=app.plugins.plugins['simple-local-autocorrect'];await p.cliCorrectFolder('Notes/')})()" vault="YourVault"</code></pre>
		`;

		containerEl.createEl('h3', { text: 'Test Command (GUI)' });
		containerEl.createEl('div').innerHTML = `
			<p>Press <code>Ctrl+Shift+P</code> and type "CLI: Run self-test"</p>
			<p>This creates a test file and runs autocorrect on it.</p>
		`;
	}
}
