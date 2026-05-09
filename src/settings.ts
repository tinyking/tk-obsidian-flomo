import { App, PluginSettingTab, Setting } from "obsidian";
import type TKObsidianFlomoPlugin from "./main";

export interface TKFlomoSettings {
	openAfterCapture: boolean;
}

export const DEFAULT_SETTINGS: TKFlomoSettings = {
	openAfterCapture: false,
};

export class TKFlomoSettingTab extends PluginSettingTab {
	plugin: TKObsidianFlomoPlugin;

	constructor(app: App, plugin: TKObsidianFlomoPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName("Memo capture")
			.setHeading();

		new Setting(containerEl)
			.setName("Daily notes storage")
			.setDesc("Memos are saved to the daily note file configured by Obsidian's daily notes core plugin.");

		new Setting(containerEl)
			.setName("Open daily note after capture")
			.setDesc("Open the daily note immediately after saving a memo.")
			.addToggle((toggle) => toggle
				.setValue(this.plugin.settings.openAfterCapture)
				.onChange(async (value) => {
					this.plugin.settings.openAfterCapture = value;
					await this.plugin.saveSettings();
				}));
	}
}
