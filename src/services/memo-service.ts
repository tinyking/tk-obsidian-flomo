import { App, Notice, TFile, TFolder, moment, normalizePath } from "obsidian";
import type { TKFlomoSettings } from "../settings";
import type { CreatedMemo, MemoDraft } from "../types";

interface DailyNotesOptions {
	folder: string;
	format: string;
}

interface DailyNotesPluginInstance {
	options?: Partial<DailyNotesOptions>;
}

interface DailyNotesPluginRecord {
	instance?: DailyNotesPluginInstance;
}

interface InternalPlugins {
	getPluginById?: (id: string) => DailyNotesPluginRecord | undefined;
	plugins?: Record<string, DailyNotesPluginRecord | undefined>;
}

interface AppWithInternalPlugins extends App {
	internalPlugins?: InternalPlugins;
}

export class MemoService {
	constructor(private readonly app: App) {}

	async createMemo(draft: MemoDraft, settings: TKFlomoSettings): Promise<CreatedMemo> {
		const content = draft.content.trim();
		if (!content) {
			throw new Error("Memo content cannot be empty.");
		}

		const dailyNotes = this.getDailyNotesOptions();
		await this.ensureFolder(dailyNotes.folder);

		const created = new Date();
		const path = this.dailyMemoPath(created, dailyNotes);
		const line = this.formatListItem(content, created, draft.source);
		const existing = this.app.vault.getAbstractFileByPath(path);

		if (existing instanceof TFile) {
			const current = await this.app.vault.read(existing);
			const next = current.trimEnd() ? `${current.trimEnd()}\n${line}\n` : `${line}\n`;
			await this.app.vault.modify(existing, next);
		} else {
			await this.app.vault.create(path, `${line}\n`);
		}

		return { path, content: line };
	}

	async openRandomMemo(_settings: TKFlomoSettings): Promise<void> {
		const files = this.getDailyNoteFiles();

		if (files.length === 0) {
			new Notice("No daily notes found yet.");
			return;
		}

		const file = files[Math.floor(Math.random() * files.length)];
		if (!file) {
			new Notice("No daily notes found yet.");
			return;
		}

		await this.app.workspace.getLeaf(false).openFile(file);
	}

	getDailyNoteFiles(): TFile[] {
		const dailyNotes = this.getDailyNotesOptions();
		const folderPrefix = dailyNotes.folder ? `${dailyNotes.folder}/` : "";

		return this.app.vault
			.getMarkdownFiles()
			.filter((file) => !folderPrefix || file.path.startsWith(folderPrefix))
			.filter((file) => this.dateFromDailyNotePath(file.path, dailyNotes) !== null);
	}

	dateFromDailyNotePath(path: string, dailyNotes = this.getDailyNotesOptions()): Date | null {
		const withoutExtension = path.replace(/\.md$/i, "");
		const folderPrefix = dailyNotes.folder ? `${dailyNotes.folder}/` : "";
		const relative = folderPrefix && withoutExtension.startsWith(folderPrefix)
			? withoutExtension.slice(folderPrefix.length)
			: withoutExtension;
		const parsed = moment(relative, dailyNotes.format, true);

		return parsed.isValid() ? parsed.toDate() : null;
	}

	private getDailyNotesOptions(): DailyNotesOptions {
		const internalPlugins = (this.app as AppWithInternalPlugins).internalPlugins;
		const dailyPlugin = internalPlugins?.getPluginById?.("daily-notes")
			?? internalPlugins?.plugins?.["daily-notes"];
		const options = dailyPlugin?.instance?.options;

		if (!options) {
			throw new Error("请先启用 Obsidian 的日记核心插件，并设置日记位置。");
		}

		return {
			folder: normalizePath(options.folder ?? ""),
			format: options.format?.trim() || "YYYY-MM-DD",
		};
	}

	private async ensureFolder(folderPath: string): Promise<void> {
		const parts = folderPath.split("/").filter(Boolean);
		let current = "";

		for (const part of parts) {
			current = current ? `${current}/${part}` : part;
			const existing = this.app.vault.getAbstractFileByPath(current);

			if (existing instanceof TFolder) {
				continue;
			}

			if (existing instanceof TFile) {
				throw new Error(`A file already exists at ${current}.`);
			}

			await this.app.vault.createFolder(current);
		}
	}

	private dailyMemoPath(created: Date, dailyNotes: DailyNotesOptions): string {
		const fileName = moment(created).format(dailyNotes.format);
		return normalizePath(`${dailyNotes.folder ? `${dailyNotes.folder}/` : ""}${fileName}.md`);
	}

	private formatListItem(content: string, created: Date, source?: string): string {
		const [firstLine = "", ...rest] = content.split(/\r?\n/);
		const sourceText = source ? ` （来源：${source}）` : "";
		const lines = [`- ${this.formatTime(created)} ${firstLine}${sourceText}`];

		for (const line of rest) {
			lines.push(`  ${line}`);
		}

		return lines.join("\n");
	}

	private formatTime(date: Date): string {
		return `${this.pad(date.getHours())}:${this.pad(date.getMinutes())}`;
	}

	private pad(value: number): string {
		return value.toString().padStart(2, "0");
	}
}
