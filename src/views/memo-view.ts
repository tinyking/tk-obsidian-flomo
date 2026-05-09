import { ItemView, MarkdownRenderer, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type TKObsidianFlomoPlugin from "../main";

export const MEMO_VIEW_TYPE = "tk-obsidian-flomo-view";

type MemoFilter = "all" | "today" | "week" | "untagged" | "linked";
type TagFilter = string | null;
type DateFilter = string | null;

interface MemoItem {
	file: TFile;
	body: string;
	created: Date;
	tags: string[];
	hasLink: boolean;
	line: number;
}

export class MemoView extends ItemView {
	private filter: MemoFilter = "all";
	private query = "";
	private tagFilter: TagFilter = null;
	private dateFilter: DateFilter = null;
	private composeValue = "";

	constructor(leaf: WorkspaceLeaf, private readonly plugin: TKObsidianFlomoPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return MEMO_VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Memo";
	}

	getIcon(): string {
		return "pencil";
	}

	async onOpen(): Promise<void> {
		this.registerEvent(this.app.vault.on("create", () => { void this.render(); }));
		this.registerEvent(this.app.vault.on("modify", () => { void this.render(); }));
		this.registerEvent(this.app.vault.on("delete", () => { void this.render(); }));
		await this.render();
	}

	async onClose(): Promise<void> {
		this.contentEl.empty();
	}

	private async render(): Promise<void> {
		const memos = await this.loadMemos();
		const filtered = this.filterMemos(memos);
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass("tk-flomo-page");

		const shell = containerEl.createDiv({ cls: "tk-flomo-shell" });
		this.renderSidebar(shell, memos);

		const main = shell.createDiv({ cls: "tk-flomo-main" });
		const content = main.createDiv({ cls: "tk-flomo-content" });
		this.renderHeader(content);
		this.renderComposer(content);
		await this.renderTimeline(content, filtered, memos.length);
	}

	private renderSidebar(parent: HTMLElement, memos: MemoItem[]): void {
		const sidebar = parent.createDiv({ cls: "tk-flomo-sidebar" });
		const tagCounts = this.getTagCounts(memos);
		const dayCounts = this.getDayCounts(memos);

		const brand = sidebar.createDiv({ cls: "tk-flomo-brand" });
		brand.createSpan({ text: "语霖", cls: "tk-flomo-brand-name" });
		brand.createSpan({ text: "PRO", cls: "tk-flomo-pro" });

		const stats = sidebar.createDiv({ cls: "tk-flomo-stats" });
		this.renderStat(stats, memos.length.toString(), "笔记");
		this.renderStat(stats, tagCounts.size.toString(), "标签");
		this.renderStat(stats, dayCounts.size.toString(), "天");

		this.renderHeatmap(sidebar, dayCounts);

		const nav = sidebar.createDiv({ cls: "tk-flomo-nav" });
		this.renderFilterButton(nav, "all", "▦", "全部笔记", memos.length);
		this.renderActionButton(nav, "▣", "微信输入", () => this.focusComposer());
		this.renderFilterButton(nav, "today", "✦", "每日回顾", memos.filter((memo) => this.isToday(memo.created)).length);
		this.renderFilterButton(nav, "linked", "◉", "AI 洞察", memos.filter((memo) => memo.hasLink).length);
		this.renderActionButton(nav, "👣", "随机漫步", () => { void this.plugin.memoService.openRandomMemo(this.plugin.settings); });

		if (tagCounts.size > 0) {
			sidebar.createDiv({ text: "全部标签", cls: "tk-flomo-section-title" });
			const tagList = sidebar.createDiv({ cls: "tk-flomo-tag-list" });
			for (const [tag, count] of Array.from(tagCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 18)) {
				this.renderTagButton(tagList, tag, count);
			}
		}
	}

	private renderHeader(parent: HTMLElement): void {
		const header = parent.createDiv({ cls: "tk-flomo-header" });
		const left = header.createDiv({ cls: "tk-flomo-header-left" });
		left.createSpan({ text: "全部笔记", cls: "tk-flomo-view-title" });
		left.createSpan({ text: "⌄", cls: "tk-flomo-view-caret" });

		const actions = header.createDiv({ cls: "tk-flomo-header-actions" });
		for (const icon of ["▥", "↻", "☰"]) {
			actions.createSpan({ text: icon, cls: "tk-flomo-header-icon" });
		}

		const searchWrap = header.createDiv({ cls: "tk-flomo-search-wrap" });
		searchWrap.createSpan({ text: "⌕", cls: "tk-flomo-search-icon" });
		const search = searchWrap.createEl("input", {
			cls: "tk-flomo-search",
			attr: {
				placeholder: "⌘ + K",
				type: "search",
			},
		});
		search.value = this.query;
		search.addEventListener("input", () => {
			this.query = search.value;
			void this.render();
		});
	}

	private renderComposer(parent: HTMLElement): void {
		const card = parent.createDiv({ cls: "tk-flomo-composer" });
		const textarea = card.createEl("textarea", {
			cls: "tk-flomo-page-textarea",
			attr: { placeholder: "现在的想法是..." },
		});
		textarea.value = this.composeValue;
		textarea.addEventListener("input", () => {
			this.composeValue = textarea.value;
		});
		textarea.addEventListener("focus", () => {
			card.addClass("is-focused");
		});
		textarea.addEventListener("blur", () => {
			card.removeClass("is-focused");
		});

		const footer = card.createDiv({ cls: "tk-flomo-composer-footer" });
		const tools = footer.createDiv({ cls: "tk-flomo-tools" });
		for (const label of ["#", "▧", "Aa", "☷", "@"]) {
			tools.createSpan({ text: label, cls: "tk-flomo-tool" });
		}

		const send = footer.createEl("button", { text: "➤", cls: "tk-flomo-send", attr: { "aria-label": "发送" } });
		send.addEventListener("click", () => {
			void this.saveComposedMemo();
		});
	}

	private async saveComposedMemo(): Promise<void> {
		const content = this.composeValue.trim();
		if (!content) {
			new Notice("先写点内容再发送。");
			return;
		}

		await this.plugin.captureMemo({ content });
		this.composeValue = "";
		new Notice("Memo 已保存。");
		await this.render();
	}

	private async renderTimeline(parent: HTMLElement, memos: MemoItem[], total: number): Promise<void> {
		const summary = parent.createDiv({ cls: "tk-flomo-summary" });
		const summaryText = memos.length === total ? `${total} 条笔记` : `显示 ${memos.length} / ${total} 条笔记`;
		summary.createSpan({ text: summaryText });
		if (this.tagFilter) {
			summary.createSpan({ text: ` #${this.tagFilter}`, cls: "tk-flomo-summary-tag" });
		}
		if (this.dateFilter) {
			summary.createSpan({ text: ` ${this.dateFilter}`, cls: "tk-flomo-summary-tag" });
		}

		const timeline = parent.createDiv({ cls: "tk-flomo-timeline" });
		if (memos.length === 0) {
			timeline.createDiv({ text: "还没有匹配的 memo。", cls: "tk-flomo-empty" });
			return;
		}

		let currentGroup = "";
		for (const memo of memos) {
			const group = this.groupLabel(memo.created);
			if (group !== currentGroup) {
				currentGroup = group;
				timeline.createDiv({ text: group, cls: "tk-flomo-group-label" });
			}

			const card = timeline.createDiv({ cls: "tk-flomo-card" });
			const meta = card.createDiv({ cls: "tk-flomo-card-meta" });
			const metaLeft = meta.createSpan({ cls: "tk-flomo-card-meta-left" });
			metaLeft.createSpan({ text: this.displayDate(memo.created) });
			metaLeft.createSpan({ text: " | " });
			metaLeft.createSpan({ text: `${memo.file.basename} · 第 ${memo.line} 行` });
			meta.createSpan({ text: "•••", cls: "tk-flomo-more" });

			if (memo.tags.length > 0) {
				const tags = card.createDiv({ cls: "tk-flomo-tags" });
				for (const tag of memo.tags) {
					tags.createSpan({ text: `#${tag}`, cls: "tk-flomo-tag" });
				}
			}

			const body = card.createDiv({ cls: "tk-flomo-card-body" });
			await MarkdownRenderer.render(this.app, memo.body, body, memo.file.path, this);

			card.addEventListener("dblclick", () => {
				void this.app.workspace.getLeaf(false).openFile(memo.file);
			});
		}
	}

	private renderStat(parent: HTMLElement, value: string, label: string): void {
		const item = parent.createDiv({ cls: "tk-flomo-stat" });
		item.createDiv({ text: value, cls: "tk-flomo-stat-value" });
		item.createDiv({ text: label, cls: "tk-flomo-stat-label" });
	}

	private renderHeatmap(parent: HTMLElement, dayCounts: Map<string, number>): void {
		const heatmap = parent.createDiv({ cls: "tk-flomo-heatmap" });
		const today = new Date();
		const maxCount = Math.max(1, ...Array.from(dayCounts.values()));
		for (let offset = 69; offset >= 0; offset -= 1) {
			const day = new Date(today);
			day.setDate(today.getDate() - offset);
			const key = this.dateKey(day);
			const count = dayCounts.get(key) ?? 0;
			const level = count === 0 ? 0 : Math.max(1, Math.ceil((count / maxCount) * 4));
			const cell = heatmap.createEl("button", {
				cls: `tk-flomo-heatmap-cell level-${level}${this.dateFilter === key ? " is-selected" : ""}`,
				attr: {
					type: "button",
					title: `${key} · ${count} 条笔记`,
					"aria-label": `${key} · ${count} 条笔记`,
				},
			});
			cell.addEventListener("click", () => {
				this.dateFilter = this.dateFilter === key ? null : key;
				this.filter = "all";
				this.tagFilter = null;
				void this.render();
			});
		}

		const months = parent.createDiv({ cls: "tk-flomo-heatmap-months" });
		months.createSpan({ text: this.monthLabel(new Date(today.getFullYear(), today.getMonth() - 2, 1)) });
		months.createSpan({ text: this.monthLabel(new Date(today.getFullYear(), today.getMonth() - 1, 1)) });
		months.createSpan({ text: this.monthLabel(today) });
	}

	private renderFilterButton(parent: HTMLElement, filter: MemoFilter, icon: string, label: string, count: number): void {
		const button = parent.createEl("button", {
			cls: `tk-flomo-filter${this.filter === filter ? " is-active" : ""}`,
		});
		const labelEl = button.createSpan({ cls: "tk-flomo-filter-label" });
		labelEl.createSpan({ text: icon, cls: "tk-flomo-filter-icon" });
		labelEl.createSpan({ text: label });
		button.createSpan({ text: count.toString(), cls: "tk-flomo-muted-count" });
		button.addEventListener("click", () => {
			this.filter = filter;
			this.tagFilter = null;
			this.dateFilter = null;
			void this.render();
		});
	}

	private renderActionButton(parent: HTMLElement, icon: string, label: string, onClick: () => void): void {
		const button = parent.createEl("button", { cls: "tk-flomo-filter" });
		const labelEl = button.createSpan({ cls: "tk-flomo-filter-label" });
		labelEl.createSpan({ text: icon, cls: "tk-flomo-filter-icon" });
		labelEl.createSpan({ text: label });
		button.addEventListener("click", onClick);
	}

	private focusComposer(): void {
		const textarea = this.containerEl.querySelector<HTMLTextAreaElement>(".tk-flomo-page-textarea");
		textarea?.focus();
	}

	private renderTagButton(parent: HTMLElement, tag: string, count: number): void {
		const button = parent.createEl("button", {
			cls: `tk-flomo-tag-row${this.tagFilter === tag ? " is-active" : ""}`,
		});
		const label = button.createSpan({ cls: "tk-flomo-filter-label" });
		label.createSpan({ text: "#", cls: "tk-flomo-filter-icon" });
		label.createSpan({ text: tag });
		button.createSpan({ text: count.toString(), cls: "tk-flomo-muted-count" });
		button.addEventListener("click", () => {
			this.tagFilter = this.tagFilter === tag ? null : tag;
			this.filter = "all";
			this.dateFilter = null;
			void this.render();
		});
	}

	private getTagCounts(memos: MemoItem[]): Map<string, number> {
		const counts = new Map<string, number>();
		for (const memo of memos) {
			for (const tag of memo.tags) {
				counts.set(tag, (counts.get(tag) ?? 0) + 1);
			}
		}
		return counts;
	}

	private getDayCounts(memos: MemoItem[]): Map<string, number> {
		const counts = new Map<string, number>();
		for (const memo of memos) {
			const key = this.dateKey(memo.created);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		return counts;
	}

	private async loadMemos(): Promise<MemoItem[]> {
		const files = this.plugin.memoService.getDailyNoteFiles();
		const memos: MemoItem[] = [];

		for (const file of files) {
			const raw = await this.app.vault.cachedRead(file);
			const date = this.plugin.memoService.dateFromDailyNotePath(file.path) ?? new Date(file.stat.ctime);
			memos.push(...this.parseListMemos(raw, file, date));
		}

		return memos.sort((a, b) => b.created.getTime() - a.created.getTime());
	}

	private parseListMemos(raw: string, file: TFile, fileDate: Date): MemoItem[] {
		const lines = this.stripFrontmatter(raw).split(/\r?\n/);
		const memos: MemoItem[] = [];
		let current: { line: number; text: string } | null = null;

		const pushCurrent = (): void => {
			if (!current) return;

			const parsed = this.parseMemoText(current.text, fileDate);
			if (!parsed.body) return;

			const tags = this.extractTags(parsed.body);
			const body = this.removeLeadingTags(parsed.body);
			memos.push({
				file,
				body,
				created: parsed.created,
				tags,
				hasLink: /https?:\/\/|\[\[.+?\]\]/.test(body),
				line: current.line,
			});
		};

		lines.forEach((line, index) => {
			const listMatch = line.match(/^-\s+(.*)$/);
			if (listMatch) {
				pushCurrent();
				current = { line: index + 1, text: listMatch[1] ?? "" };
				return;
			}

			if (current && /^\s+\S/.test(line)) {
				current.text += `\n${line.trim()}`;
			}
		});

		pushCurrent();
		return memos;
	}

	private parseMemoText(text: string, fileDate: Date): { body: string; created: Date } {
		const match = text.match(/^(\d{1,2}):(\d{2})\s+([\s\S]*)$/);
		if (!match) {
			return { body: text.trim(), created: fileDate };
		}

		const created = new Date(fileDate);
		created.setHours(Number(match[1]), Number(match[2]), 0, 0);
		return { body: (match[3] ?? "").trim(), created };
	}

	private filterMemos(memos: MemoItem[]): MemoItem[] {
		const query = this.query.trim().toLowerCase();
		return memos.filter((memo) => {
			if (this.dateFilter && this.dateKey(memo.created) !== this.dateFilter) return false;
			if (this.tagFilter && !memo.tags.includes(this.tagFilter)) return false;
			if (this.filter === "today" && !this.isToday(memo.created)) return false;
			if (this.filter === "week" && !this.isThisWeek(memo.created)) return false;
			if (this.filter === "untagged" && memo.tags.length > 0) return false;
			if (this.filter === "linked" && !memo.hasLink) return false;
			if (!query) return true;
			return `${memo.body} ${memo.tags.join(" ")} ${memo.file.basename}`.toLowerCase().includes(query);
		});
	}

	private stripFrontmatter(raw: string): string {
		return raw.replace(/^---\n[\s\S]*?\n---\n?/, "");
	}

	private removeLeadingTags(raw: string): string {
		return raw.replace(/^(?:\s*#[\p{L}\p{N}_/-]+)+\s*/u, "").trim();
	}

	private extractTags(raw: string): string[] {
		const tags = new Set<string>();
		const tagPattern = /(^|\s)#([\p{L}\p{N}_/-]+)/gu;
		let match: RegExpExecArray | null;
		while ((match = tagPattern.exec(raw)) !== null) {
			if (match[2]) tags.add(match[2].replace(/^\/+|\/+$/g, ""));
		}
		return Array.from(tags).filter(Boolean).sort();
	}

	private groupYears(memos: MemoItem[]): [string, number][] {
		const years = new Map<string, number>();
		for (const memo of memos) {
			const year = memo.created.getFullYear().toString();
			years.set(year, (years.get(year) ?? 0) + 1);
		}
		return Array.from(years.entries()).sort((a, b) => Number(b[0]) - Number(a[0]));
	}

	private groupLabel(date: Date): string {
		if (this.isToday(date)) return "今天";
		const yesterday = new Date();
		yesterday.setDate(yesterday.getDate() - 1);
		if (this.dateKey(date) === this.dateKey(yesterday)) return "昨天";
		return `${date.getFullYear()}-${this.pad(date.getMonth() + 1)}-${this.pad(date.getDate())}`;
	}

	private displayDate(date: Date): string {
		return `${date.getFullYear()}-${this.pad(date.getMonth() + 1)}-${this.pad(date.getDate())} ${this.pad(date.getHours())}:${this.pad(date.getMinutes())}`;
	}

	private dateKey(date: Date): string {
		return `${date.getFullYear()}-${this.pad(date.getMonth() + 1)}-${this.pad(date.getDate())}`;
	}

	private isToday(date: Date): boolean {
		return this.dateKey(date) === this.dateKey(new Date());
	}

	private isThisWeek(date: Date): boolean {
		const now = new Date();
		const start = new Date(now);
		start.setDate(now.getDate() - now.getDay());
		start.setHours(0, 0, 0, 0);
		return date >= start;
	}

	private monthLabel(date: Date): string {
		return `${date.getMonth() + 1}月`;
	}

	private pad(value: number): string {
		return value.toString().padStart(2, "0");
	}
}
