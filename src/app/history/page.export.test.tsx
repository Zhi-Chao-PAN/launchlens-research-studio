// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import HistoryPage from "./page";
import { ToastProvider } from "@/components/toast/ToastContext";
import { LocaleProvider } from "@/lib/i18n/LocaleProvider";
import { generateMockAgentOutput } from "@/lib/providers/mock-provider";
import { agentIdsByOrder } from "@/lib/schema/research-schema";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function selectReports(ids: string[]) {
  const index = ids.map((id, i) => ({
    id, query: `Index entry ${id}`, keywords: id === "missing" ? ["offline pilot"] : [],
    createdAt: new Date(Date.UTC(2026, 0, 10 - i)).toISOString(),
  }));
  localStorage.setItem("launchlens:research-history", JSON.stringify(index));
  render(<LocaleProvider><ToastProvider><HistoryPage /></ToastProvider></LocaleProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Select reports" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Select reports on this page" }));
  return screen.getByRole<HTMLButtonElement>("button", { name: "Export Markdown" });
}

function captureDownload() {
  const createObjectURL = vi.fn<(blob: Blob) => string>(() => "blob:batch");
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL() {}
  });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  return createObjectURL;
}

const legacy = {
  id: "legacy", query: "Archived survey", keywords: [],
  result: "Only the original survey notes remain.", status: "completed",
  createdAt: Date.UTC(2026, 0, 1), durationMs: 1000, provider: "mock", model: "mock",
};

it("exports dossier and legacy reports in one file and identifies unreadable entries", async () => {
  const capture = captureDownload();
  const market = generateMockAgentOutput("market-sizer", "Offline studio", []);
  const dossier = {
    ...legacy, id: "dossier", query: "Studio sizing", result: "",
    dossier: {
      version: 1, degraded: false,
      agents: Object.fromEntries(agentIdsByOrder().map(id => [id, {
        degraded: false,
        ...(id === market.agent ? { output: { ...market, summary: "Retained market analysis." } } : {}),
      }])),
    },
  };
  const fetchRun = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(new Response("fixture diagnostic payload", { status: 404 }))
    .mockResolvedValueOnce(Response.json(dossier))
    .mockRejectedValueOnce(new Error("fixture transport diagnostic"))
    .mockResolvedValueOnce(Response.json(legacy));
  vi.stubGlobal("fetch", fetchRun);
  const ids = ["missing", "dossier", "offline", "legacy"];
  const button = await selectReports(ids);
  fireEvent.click(button);
  await waitFor(() => expect(capture).toHaveBeenCalledOnce());
  const md = await capture.mock.calls[0][0].text();
  expect(fetchRun.mock.calls.map(([url]) => url)).toEqual(ids.map(id => `/api/research/runs/${id}`));
  expect(md).toContain("Retained market analysis.");
  expect(md).toContain(market.citations[0].snippet);
  expect(md).toContain(legacy.result);
  expect(md).toContain("Index entry missing");
  expect(md).toContain("HTTP 404");
  expect(md).toContain("**Browser-recorded keywords:** offline pilot");
  expect(md).toContain("**Browser-recorded date:** 2026-01-10");
  expect(md).not.toContain("Browser-recorded status");
  expect(md).toContain("Index entry offline");
  expect(md).not.toMatch(/fixture (?:transport diagnostic|diagnostic payload)/);
  expect(md).toContain("**Reports exported:** 2 of 4");
  expect(await screen.findByText("Exported 2 run(s); 2 failed.")).toBeTruthy();
  expect(button.disabled).toBe(false);
});

it("restores the selection for retry when the file download fails", async () => {
  const capture = captureDownload();
  capture.mockImplementationOnce(() => { throw new Error("fixture browser diagnostic"); });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(legacy)));
  const button = await selectReports(["legacy"]);
  fireEvent.click(button);
  await screen.findByText(/could not download the markdown export/i);
  expect(document.body.textContent).not.toContain("fixture browser diagnostic");
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await waitFor(() => expect(capture).toHaveBeenCalledTimes(2));
  expect(await capture.mock.calls[1][0].text()).toContain(legacy.result);
});
