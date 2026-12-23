import { always, eventually } from "@antithesishq/bombadil";
import {
  actions,
  extract,
  registerCustomAction,
  weighted,
} from "@antithesishq/bombadil/browser";
import { clicks } from "@antithesishq/bombadil/browser/defaults/actions";
import type { RawDraftContentState } from "draft-js";
export {
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

// Read the demo's own serialization. This catches errors even when the DOM still looks right.
const editors = extract(({ document }) =>
  Array.from(document.querySelectorAll(".DemoEditor"), (root) => {
    const box = root.querySelector(".public-DraftEditor-content");
    return {
      unlocked:
        root.querySelector(".EditorToolbar button:last-child")?.textContent ===
        "📖",
      active: box === document.activeElement,
      editable: box?.getAttribute("contenteditable") === "true",
      present: !!box,
      value: root.querySelector("textarea")?.value ?? "null",
      blocks: root.querySelectorAll("[data-block=true]").length,
    };
  }),
);
const documents = () =>
  editors.current.map(
    (item) => JSON.parse(item.value) as RawDraftContentState | null,
  );
export const loads = eventually(() => editors.current.length === 2).within(
  5,
  "seconds",
);
export const editorsStayUsable = always(() =>
  editors.current.every((e) => e.present && e.blocks > 0),
);
export const distinctBlockKeys = always(() =>
  documents().every(
    (raw) =>
      !raw ||
      (raw.blocks.length > 0 &&
        new Set(raw.blocks.map((b) => b.key)).size === raw.blocks.length),
  ),
);
export const validRanges = always(() =>
  documents().every(
    (raw) =>
      !raw ||
      raw.blocks.every((b) =>
        [...b.entityRanges, ...b.inlineStyleRanges].every(
          (r) =>
            Number.isInteger(r.offset) &&
            Number.isInteger(r.length) &&
            r.offset >= 0 &&
            r.length > 0 &&
            r.offset + r.length <= Array.from(b.text).length,
        ),
      ),
  ),
);
export const linkedEntities = always(() =>
  documents().every(
    (raw) =>
      !raw ||
      raw.blocks.every(
        (b) =>
          b.entityRanges.every((r) => Object.hasOwn(raw.entityMap, r.key)) &&
          (b.type !== "atomic" || b.entityRanges.length === 1),
      ),
  ),
);
const focus = registerCustomAction(
  "focusEditor",
  async (document, _window, index: number) => {
    document
      .querySelectorAll<HTMLElement>(".public-DraftEditor-content")
      .item(index)
      ?.focus();
  },
);
const edits = actions(() =>
  editors.current.flatMap((e, index) =>
    e.editable
      ? e.active
        ? [{ TypeText: { text: { Regexp: "(Hello|字|🍸|é|abc |123|א)" } } }]
        : [focus(index)]
      : [],
  ),
);
const keys = actions(() => [
  ...[8, 9, 13, 37, 39, 46].map((code) => ({ PressKey: { code } })),
  ...[9, 13, 37, 39].map((code) => ({ PressKey: { code, shift: true } })),
  ...[66, 73, 90, 89].map((code) => ({ PressKey: { code, ctrl: true } })),
]);
export const emptyIsNull = always(() =>
  documents().every(
    (raw) =>
      !raw ||
      raw.blocks.some(
        (b) =>
          b.text.trim() !== "" ||
          b.entityRanges.length > 0 ||
          b.inlineStyleRanges.length > 0,
      ),
  ),
);
export const readOnlyIsReflected = always(() =>
  editors.current.every((e) => !e.present || e.editable === e.unlocked),
);
const transfer = registerCustomAction(
  "transferSelection",
  async (document, _window, source: number, action: string) => {
    const boxes = document.querySelectorAll<HTMLElement>(
      ".public-DraftEditor-content",
    );
    const from = boxes[source],
      to = boxes[1 - source];
    if (!from || !to) return;
    const data = new DataTransfer();
    from.dispatchEvent(
      new ClipboardEvent(action, {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
    if (!data.getData("text/html")) return;
    to.focus();
    to.dispatchEvent(
      new ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  },
);
const transfers = actions(() =>
  editors.current.flatMap((e, i) =>
    e.active && e.editable && editors.current[1 - i]?.editable
      ? [transfer(i, "copy"), transfer(i, "cut")]
      : [],
  ),
);
export const interact = weighted([
  [6, edits],
  [5, keys],
  [3, clicks],
  [4, transfers],
  [1, "Wait"],
]);
