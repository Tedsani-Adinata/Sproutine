import { downloadTextFile as downloadBrowserTextFile } from "@/infrastructure/browser/download";

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType = "application/json",
): void {
  downloadBrowserTextFile(filename, content, mimeType);
}
