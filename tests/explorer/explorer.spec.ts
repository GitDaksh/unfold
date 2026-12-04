import { expect, test } from "@playwright/test";

test("explores the bundled commit with map, outline, search and pinned evidence", async ({
  page,
}, info) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Repository map", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: info.outputPath("explorer.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "apps", exact: true }).click();
  await page.getByRole("button", { name: "Explore folder" }).click();
  await expect(
    page.getByRole("navigation", { name: "Folder path" }),
  ).toContainText("apps");
  await page.getByRole("button", { name: "File list", exact: true }).click();
  const search = page.getByRole("textbox", { name: "Search all paths" });
  await page.keyboard.press("Control+k");
  await expect(search).toBeFocused();
  await search.fill("health/ready");
  await page
    .getByRole("button", { name: /apps\/web\/app\/health\/ready\/route.ts/ })
    .press("Enter");
  await expect(
    page.getByRole("link", { name: "View on GitHub" }),
  ).toHaveAttribute(
    "href",
    /\/blob\/[0-9a-f]{40}\/apps\/web\/app\/health\/ready\/route.ts$/,
  );
  await search.fill("no-such-unfold-path");
  await expect(page.getByText("No paths match your search.")).toBeVisible();
});

test("imports a public repository, explains failure and preserves the active map", async ({
  page,
}) => {
  const sha = "d".repeat(40);
  const entry = {
    type: "blob",
    mode: "100644",
    path: "index.ts",
    size: 21,
    sha: "a".repeat(40),
  };
  const calls: string[] = [];
  await page.route("https://api.github.com/**", async (route) => {
    const url = new URL(route.request().url());
    calls.push(url.pathname);
    const payloads: Record<string, unknown> = {
      "/repos/acme/reader": {
        full_name: "acme/reader",
        id: 42,
        private: false,
        default_branch: "main",
      },
      "/repos/acme/reader/git/ref/heads/main": {
        object: { type: "commit", sha },
      },
      [`/repos/acme/reader/git/trees/${sha}`]: {
        sha,
        truncated: true,
        tree: [entry],
      },
    };
    if (url.pathname.endsWith("/git/blobs/" + entry.sha)) {
      await route.fulfill({
        body: "export const n = 42;\n",
        contentType: "text/plain",
      });
      return;
    }
    const json = payloads[url.pathname];
    await route.fulfill({ status: json ? 200 : 404, json: json ?? {} });
  });
  await page.goto("/");
  const opener = page.getByRole("button", {
    name: "Open repository",
    exact: true,
  });
  await opener.click();
  let dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("GitHub repository URL")
    .fill("https://github.com/acme/reader");
  await dialog.getByRole("button", { name: "Open repository" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/Partial tree/)).toBeVisible();
  await page.getByRole("button", { name: "index.ts", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "View on GitHub" }),
  ).toHaveAttribute(
    "href",
    `https://github.com/acme/reader/blob/${sha}/index.ts`,
  );
  await page.getByRole("button", { name: "Preview source" }).press("Enter");
  await expect(
    page.getByRole("region", { name: "Source preview" }).locator("code"),
  ).toHaveText("export const n = 42;");
  await page.screenshot({
    path: test.info().outputPath("source-preview.png"),
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(calls).toContain(`/repos/acme/reader/git/trees/${sha}`);
  await opener.click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("GitHub repository URL")
    .fill("https://github.com/acme/missing");
  await dialog.getByRole("button", { name: "Open repository" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "Repository unavailable",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "View on GitHub" }),
  ).toHaveAttribute(
    "href",
    `https://github.com/acme/reader/blob/${sha}/index.ts`,
  );
});

test("keeps an abandoned source read out of the new selection and supports retry", async ({
  page,
}) => {
  let captured = false;
  let finish: (() => void) | undefined;
  const held = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let attempts = 0;
  await page.route("https://api.github.com/**/git/blobs/*", async (route) => {
    if (!captured) {
      captured = true;
      await held;
      await route.fulfill({ body: "old file" }).catch(() => {});
      return;
    }
    attempts++;
    if (attempts === 1) {
      await route.fulfill({
        status: 429,
        headers: { "Retry-After": "60" },
        body: "",
      });
      return;
    }
    // Match the actual 180-byte bundled inventory record.
    await route.fulfill({
      body: "# second file".padEnd(180),
      contentType: "text/plain",
    });
  });
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search all paths" });
  async function select(path: string) {
    await search.fill(path);
    await page
      .getByRole("button", { name: new RegExp(path) })
      .first()
      .click();
  }
  try {
    await select(".editorconfig");
    await page.getByRole("button", { name: "Preview source" }).click();
    await expect.poll(() => captured).toBe(true);
    await select(".dockerignore");
  } finally {
    finish?.();
  }
  await page.getByRole("button", { name: "Preview source" }).click();
  const preview = page.getByRole("region", { name: "Source preview" });
  await expect(preview.getByRole("alert")).toContainText("GitHub limited");
  await preview.getByRole("button", { name: "Retry preview" }).click();
  await expect(preview.locator("code")).toHaveText("# second file");
});

test("restores a durable import by URL and shows the published inventory", async ({
  page,
}) => {
  const id = "00000000-0000-4000-8000-000000000001";
  const sha = "c".repeat(40);
  let ready = false;
  await page.route("**/api/imports/" + id, (route) =>
    route.fulfill({
      json: ready
        ? {
            id,
            state: "ready",
            snapshot: {
              name: "team/durable",
              branch: "main",
              sha,
              partial: false,
              limit: null,
              entries: [
                {
                  path: "hello.ts",
                  kind: "file",
                  size: 8,
                  sha: "a".repeat(40),
                },
              ],
            },
          }
        : {
            id,
            state: "queued",
            error: null,
            target: { name: "team/durable", branch: "main", sha },
          },
    }),
  );
  await page.goto("/imports/" + id);
  await expect(
    page.getByRole("heading", { name: "Waiting for an indexer" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: sha.slice(0, 7) }),
  ).toHaveAttribute("href", `https://github.com/team/durable/tree/${sha}`);
  await page.screenshot({
    path: test.info().outputPath("durable-import.png"),
    fullPage: true,
  });
  ready = true;
  await page.reload();
  await page.getByRole("button", { name: "hello.ts", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "View on GitHub" }),
  ).toHaveAttribute(
    "href",
    `https://github.com/team/durable/blob/${sha}/hello.ts`,
  );
});

test("cancels a fetching subscription and can return to the explorer", async ({
  page,
}) => {
  const id = "00000000-0000-4000-8000-000000000002";
  await page.route("**/api/imports/" + id, (route) =>
    route.fulfill({
      json: {
        id,
        state: route.request().method() === "DELETE" ? "cancelled" : "fetching",
        error: null,
      },
    }),
  );
  await page.goto("/imports/" + id);
  await page.getByRole("button", { name: "Cancel import" }).press("Enter");
  await expect(
    page.getByRole("heading", { name: "Import cancelled" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Return to explorer" }).click();
  await expect(
    page.getByRole("heading", { name: "Repository map" }),
  ).toBeVisible();
});
