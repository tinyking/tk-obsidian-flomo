import { App, Modal, Notice, Setting } from "obsidian";
import type TKObsidianFlomoPlugin from "../main";
import type { MemoDraft } from "../types";

export class CaptureMemoModal extends Modal {
	private content = "";

	constructor(
		app: App,
		private readonly plugin: TKObsidianFlomoPlugin,
		draft?: MemoDraft,
	) {
		super(app);
		this.content = draft?.content ?? "";
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass("tk-flomo-modal");

		contentEl.createEl("h2", { text: "Capture memo" });
		contentEl.createEl("p", {
			text: "Write a quick thought. Use #tags when helpful.",
			cls: "tk-flomo-help",
		});

		const textarea = contentEl.createEl("textarea", {
			cls: "tk-flomo-textarea",
			attr: {
				placeholder: "What is on your mind?",
			},
		});
		textarea.value = this.content;
		textarea.focus();
		textarea.addEventListener("input", () => {
			this.content = textarea.value;
		});

		new Setting(contentEl)
			.addButton((button) => button
				.setButtonText("Cancel")
				.onClick(() => this.close()))
			.addButton((button) => button
				.setCta()
				.setButtonText("Save memo")
				.onClick(async () => {
					await this.saveMemo();
				}));
	}

	onClose(): void {
		this.contentEl.empty();
	}

	private async saveMemo(): Promise<void> {
		try {
			const created = await this.plugin.captureMemo({ content: this.content });
			new Notice(`Memo saved: ${created.path}`);
			this.close();
		} catch (error) {
			const message = error instanceof Error ? error.message : "Failed to save memo.";
			new Notice(message);
		}
	}
}
