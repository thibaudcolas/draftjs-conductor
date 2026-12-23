import * as hegel from "@hegeldev/hegel";
import * as g from "@hegeldev/hegel/generators";
import { it, expect, beforeAll, afterAll } from "vite-plus/test";
import puppeteer from "puppeteer";
let browser;
beforeAll(async () => {
  browser = await puppeteer.launch();
});
afterAll(async () => {
  await browser?.close();
});
async function openFixture(name) {
  const page = await browser.newPage();
  await page.goto(globalThis.fixtureURL + name);
  await page.waitForSelector("[contenteditable=true]");
  const version = await page.evaluate(
    () => document.documentElement.dataset.draftVersion,
  );
  expect(version).toBe(
    process.env.DRAFTJS_VERSION === "0.10" ? "0.10.5" : "0.11.7",
  );
  return page;
}

it.each(["copy", "cut"])(
  "%s transfers styled content between editors",
  (action) =>
    hegel.testAsync(
      async (tc) => {
        const prefix = tc.draw(g.sampledFrom(["", "prefix ", "123"]));
        const text = tc
          .draw(
            g.arrays(g.sampledFrom(["a", "B", "7", "x", "z"]), {
              minSize: 1,
              maxSize: 9,
            }),
          )
          .join("");
        const style = tc.draw(g.sampledFrom(["BOLD", "ITALIC"]));
        const page = await openFixture("clipboard");
        try {
          await page.type("[contenteditable=true]", prefix + text);
          await page.keyboard.down("Shift");
          for (let i = 0; i < text.length; i++)
            await page.keyboard.press("ArrowLeft");
          await page.keyboard.up("Shift");
          await page.click(
            ".EditorToolbar button:nth-child(" +
              (style === "BOLD" ? 1 : 2) +
              ")",
          );
          await page.waitForFunction(
            (expected) =>
              document.querySelector("textarea").value.includes(expected),
            { timeout: 3000 },
            style,
          );
          const data = await page.evaluate((action) => {
            const [from, to] = document.querySelectorAll(
              "[contenteditable=true]",
            );
            const data = new DataTransfer();
            from.dispatchEvent(
              new ClipboardEvent(action, {
                clipboardData: data,
                bubbles: true,
                cancelable: true,
              }),
            );
            to.focus();
            to.dispatchEvent(
              new ClipboardEvent("paste", {
                clipboardData: data,
                bubbles: true,
                cancelable: true,
              }),
            );
            return [data.getData("text/plain"), data.getData("text/html")];
          }, action);
          expect(data[0]).toBe(text);
          expect(data[1]).toContain("data-draftjs-conductor-fragment");
          // Draft can finish cutting after the target editor has rendered.
          const expectedSource = action === "cut" ? prefix : prefix + text;
          await page.waitForFunction(
            (before, after) => {
              const [from, to] = Array.from(
                document.querySelectorAll("textarea"),
                (el) => JSON.parse(el.value)?.blocks[0].text ?? "",
              );
              return from === before && to === after;
            },
            { timeout: 3000 },
            expectedSource,
            text,
          );
          const [source, target] = await page.$$eval("textarea", (els) =>
            els.map((el) => JSON.parse(el.value)),
          );
          expect(target.blocks[0].inlineStyleRanges).toEqual([
            { offset: 0, length: text.length, style },
          ]);
          expect(target.blocks[0].text).toBe(text);
          expect(source?.blocks[0].text ?? "").toBe(expectedSource);
        } finally {
          await page.close();
        }
      },
      { testCases: 6, suppressHealthCheck: [hegel.HealthCheck.TooSlow] },
    ),
);
it("applies depth classes and indentation beyond the Draft.js limit", async () => {
  const page = await openFixture("nested-lists");
  try {
    const margins = await page.$$eval(".DemoEditor li", (items) =>
      items.map((el) => getComputedStyle(el).marginLeft),
    );
    expect(margins).toHaveLength(8);
    expect(parseFloat(margins[7])).toBeGreaterThan(parseFloat(margins[5]));
  } finally {
    await page.close();
  }
});

it.each(["Backspace", "Delete"])(
  "%s removes a rule without merging text into it",
  async (key) => {
    const page = await openFixture("clipboard");
    try {
      await page.focus("[contenteditable=true]");
      await page.click("button::-p-text(HR)");
      await page.click(".DemoEditor [data-block=true]:last-child");
      await page.keyboard.type("abc");
      await page.keyboard.press("Home");
      if (key === "Delete") await page.keyboard.press("ArrowLeft");
      await page.keyboard.press(key);
      const raw = await page.$eval("textarea", (el) => JSON.parse(el.value));
      expect(raw.blocks.map(({ type, text }) => [type, text])).toEqual([
        ["unstyled", ""],
        ["unstyled", "abc"],
      ]);
      expect(raw.entityMap).toEqual({});
    } finally {
      await page.close();
    }
  },
);
