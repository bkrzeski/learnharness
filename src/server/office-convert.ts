/**
 * Fork (exam mode): course materials in Office formats become PDF through a
 * local LibreOffice (`soffice --headless`), so the existing PDF pipeline reads
 * them. Jupyter notebooks become Markdown with code and text outputs.
 */
import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";

export const OFFICE_EXTENSIONS = /\.(?:pptx?|docx?|odt|odp|rtf)$/i;
export const NOTEBOOK_EXTENSION = /\.ipynb$/i;

export type OfficeConversion = { kind: "converted"; pdf: Uint8Array } | { kind: "failed"; error: string };

/** Converts one Office file to PDF in a private temporary folder. */
export async function convertOfficeToPdf(bytes: Uint8Array, filename: string, timeoutMs = 120_000): Promise<OfficeConversion> {
	const dir = await fs.mkdtemp(path.join(os.tmpdir(), "nauka-office-"));
	try {
		const ext = path.extname(filename).toLowerCase() || ".docx";
		const input = path.join(dir, `input${ext}`);
		await fs.writeFile(input, bytes, { mode: 0o600 });
		// A private profile keeps a running LibreOffice window from blocking the conversion.
		const profile = `-env:UserInstallation=file://${path.join(dir, "profile")}`;
		const result = await new Promise<{ error: Error | null }>((resolve) => {
			execFile("soffice", [profile, "--headless", "--convert-to", "pdf", "--outdir", dir, input], { timeout: timeoutMs }, (error) => resolve({ error }));
		});
		if (result.error && (result.error as NodeJS.ErrnoException).code === "ENOENT") return { kind: "failed", error: "Do plików PPTX/DOCX potrzebny jest LibreOffice (soffice)." };
		try {
			return { kind: "converted", pdf: new Uint8Array(await fs.readFile(path.join(dir, "input.pdf"))) };
		} catch {
			return { kind: "failed", error: "LibreOffice nie przekonwertował tego pliku na PDF." };
		}
	} finally {
		await fs.rm(dir, { recursive: true, force: true });
	}
}

type Cell = { cell_type?: unknown; source?: unknown; outputs?: unknown };
const joinSource = (value: unknown): string => Array.isArray(value) ? value.filter((part) => typeof part === "string").join("") : typeof value === "string" ? value : "";

/** Notebook → Markdown: Markdown cells as-is, code in fenced blocks, text outputs after each cell. */
export function notebookToMarkdown(text: string): string | null {
	let notebook: { cells?: unknown; metadata?: { language_info?: { name?: unknown }; kernelspec?: { language?: unknown } } };
	try { notebook = JSON.parse(text); } catch { return null; }
	if (!notebook || !Array.isArray(notebook.cells)) return null;
	const language = String(notebook.metadata?.language_info?.name ?? notebook.metadata?.kernelspec?.language ?? "python");
	const parts: string[] = [];
	for (const cell of notebook.cells as Cell[]) {
		const source = joinSource(cell.source).trim();
		if (cell.cell_type === "markdown" || cell.cell_type === "raw") { if (source) parts.push(source); continue; }
		if (cell.cell_type !== "code") continue;
		if (source) parts.push(`\`\`\`${language}\n${source}\n\`\`\``);
		const outputs: string[] = [];
		for (const output of Array.isArray(cell.outputs) ? cell.outputs as Record<string, unknown>[] : []) {
			if (output.output_type === "stream") outputs.push(joinSource(output.text));
			else if (output.output_type === "error") outputs.push(`${String(output.ename ?? "Error")}: ${String(output.evalue ?? "")}`);
			else {
				const data = output.data as Record<string, unknown> | undefined;
				if (data?.["text/plain"]) outputs.push(joinSource(data["text/plain"]));
				else if (data && Object.keys(data).some((key) => key.startsWith("image/"))) outputs.push("[wykres lub obraz]");
			}
		}
		const out = outputs.join("\n").trim();
		if (out) parts.push(`Wynik:\n\`\`\`text\n${out.length > 4000 ? `${out.slice(0, 4000)}\n…` : out}\n\`\`\``);
	}
	return parts.join("\n\n");
}
