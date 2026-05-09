import { Plugin, TFile } from "obsidian";
import { registerCommands } from "./commands";
import { MemoService } from "./services/memo-service";
import { MEMO_VIEW_TYPE, MemoView } from "./views/memo-view";
import { DEFAULT_SETTINGS, TKFlomoSettingTab, TKFlomoSettings } from "./settings";
import type { CreatedMemo, MemoDraft } from "./types";

export default class TKObsidianFlomoPlugin extends Plugin {
	settings: TKFlomoSettings;
	memoService: MemoService;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.memoService = new MemoService(this.app);

		this.registerView(MEMO_VIEW_TYPE, (leaf) => new MemoView(leaf, this));

		this.addRibbonIcon("pencil", "打开 memo 页面", () => {
			void this.openMemoView();
		});

		registerCommands(this);
		this.addSettingTab(new TKFlomoSettingTab(this.app, this));
	}

	onunload(): void {
	}

	async openMemoView(): Promise<void> {
		const leaves = this.app.workspace.getLeavesOfType(MEMO_VIEW_TYPE);
		if (leaves.length > 0) {
			const existingLeaf = leaves[0];
			if (existingLeaf) {
				await this.app.workspace.revealLeaf(existingLeaf);
			}
			return;
		}

		const leaf = this.app.workspace.getLeaf(true);
		await leaf.setViewState({ type: MEMO_VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	async captureMemo(draft: MemoDraft): Promise<CreatedMemo> {
		const created = await this.memoService.createMemo(draft, this.settings);

		if (this.settings.openAfterCapture) {
			const file = this.app.vault.getAbstractFileByPath(created.path);
			if (file instanceof TFile) {
				await this.app.workspace.getLeaf(false).openFile(file);
			}
		}

		return created;
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData() as Partial<TKFlomoSettings>);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
