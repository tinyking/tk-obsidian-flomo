import { Editor, MarkdownView, Notice } from "obsidian";
import type TKObsidianFlomoPlugin from "../main";
import { CaptureMemoModal } from "../ui/capture-modal";

export function registerCommands(plugin: TKObsidianFlomoPlugin): void {
	plugin.addCommand({
		id: "open-memo-page",
		name: "打开 memo 页面",
		callback: async () => {
			await plugin.openMemoView();
		},
	});

	plugin.addCommand({
		id: "capture-memo",
		name: "快速记录 memo",
		callback: () => {
			new CaptureMemoModal(plugin.app, plugin).open();
		},
	});

	plugin.addCommand({
		id: "capture-selection-as-memo",
		name: "把选中文字保存为 memo",
		editorCallback: async (editor: Editor, view: MarkdownView) => {
			const selectedText = editor.getSelection().trim();
			if (!selectedText) {
				new Notice("Select text before capturing a memo.");
				return;
			}

			const fileName = view.file?.path;
			const source = fileName ? `[[${fileName}]]` : undefined;
			const created = await plugin.captureMemo({ content: selectedText, source });
			new Notice(`Memo saved: ${created.path}`);
		},
	});

	plugin.addCommand({
		id: "review-random-memo",
		name: "随机回顾一条 memo",
		callback: async () => {
			await plugin.memoService.openRandomMemo(plugin.settings);
		},
	});
}
