import { it, expect } from "vite-plus/test";
import * as hegel from "@hegeldev/hegel";
import * as g from "@hegeldev/hegel/generators";
import {
  ContentBlock,
  ContentState,
  EditorState,
  convertToRaw,
  type RawDraftContentBlock,
  type RawDraftContentState,
} from "draft-js";
import {
  createEditorStateFromRaw,
  serialiseEditorStateToRaw,
  getDraftEditorPastedContent,
  handleDraftEditorPastedText,
  getListNestingStyles,
  blockDepthStyleFn,
  generateListNestingStyles,
} from "./lib";

function property(name: string, fn: (tc: hegel.TestCase) => void) {
  it(name, () => hegel.test(fn, { testCases: 100 }));
}
const word = g
  .arrays(
    g.sampledFrom([
      "a",
      "中",
      "é",
      "e\u0301",
      "א",
      "🍸",
      "👩‍💻",
      "&",
      "<",
      ">",
      "'",
      '"',
    ]),
    { minSize: 1, maxSize: 7 },
  )
  .map((parts) => parts.join(""));
const depth = g.integers({ minValue: 0, maxValue: 12 });
const block = (text: string, key = "first"): RawDraftContentBlock => ({
  text,
  key,
  type: "unstyled",
  depth: 0,
  data: {},
  inlineStyleRanges: [],
  entityRanges: [],
});
function clipboard(raw: RawDraftContentState) {
  const outer = document.createElement("div");
  outer.setAttribute("data-draftjs-conductor-fragment", JSON.stringify(raw));
  return "<section>" + outer.outerHTML + "</section>";
}
function rich(tc: hegel.TestCase): RawDraftContentState {
  const parts = tc.draw(g.arrays(word, { minSize: 1, maxSize: 5 }));
  const blocks = parts.map((text, i) => {
    const b = block(text, "b" + i);
    b.type = tc.draw(
      g.sampledFrom(["ordered-list-item", "unstyled", "header-two"]),
    );
    b.depth = b.type === "ordered-list-item" ? tc.draw(depth) : 0;
    b.data = { index: i, label: text };
    const length = Array.from(text).length;
    b.inlineStyleRanges = [
      { offset: 0, length, style: "BOLD" },
      { offset: 0, length: 1, style: "ITALIC" },
    ];
    b.entityRanges = [{ offset: 0, length, key: 0 }];
    return b;
  });
  return {
    blocks,
    entityMap: {
      0: {
        type: "LINK",
        mutability: "MUTABLE",
        data: { url: "https://example.org/?q=" + tc.draw(word) },
      },
    },
  };
}
property(
  "raw conversion preserves block keys, list depth, data, overlapping styles and shared entities",
  (tc) => {
    const raw = rich(tc);
    const snapshot = JSON.stringify(raw);
    const state = createEditorStateFromRaw(raw);
    const saved = serialiseEditorStateToRaw(state);
    expect(saved).toEqual(raw);
    expect(serialiseEditorStateToRaw(createEditorStateFromRaw(saved))).toEqual(
      saved,
    );
    expect(JSON.stringify(raw)).toBe(snapshot);
    expect(state.getUndoStack().size).toBe(0);
  },
);
property(
  "whitespace-only documents collapse to null unless a style or entity is present",
  (tc) => {
    const lines = tc.draw(
      g.arrays(g.sampledFrom([" ", "\t", "\u00a0", " \n "]), {
        minSize: 1,
        maxSize: 5,
      }),
    );
    const blocks = lines.map((s, i) => block(s, "w" + i));
    const target =
      blocks[tc.draw(g.integers({ minValue: 0, maxValue: lines.length - 1 }))]!;
    const mode = tc.draw(g.sampledFrom(["empty", "style", "entity", "text"]));
    if (mode === "style")
      target.inlineStyleRanges = [{ offset: 0, length: 1, style: "BOLD" }];
    if (mode === "entity")
      target.entityRanges = [{ offset: 0, length: 1, key: 0 }];
    if (mode === "text") target.text += tc.draw(word);
    const state = createEditorStateFromRaw({
      blocks,
      entityMap: {
        0: { type: "IMAGE", mutability: "IMMUTABLE", data: { src: "img" } },
      },
    });
    const saved = serialiseEditorStateToRaw(state);
    expect(saved === null).toBe(mode === "empty");
    expect(serialiseEditorStateToRaw(createEditorStateFromRaw(saved))).toEqual(
      saved,
    );
  },
);
property(
  "HTML quoting preserves clipboard contents and data even with markup-like text",
  (tc) => {
    const raw = rich(tc);
    const decoded = getDraftEditorPastedContent(clipboard(raw));
    if (!decoded) throw Error("clipboard marker missing");
    expect(convertToRaw(decoded)).toEqual(raw);
  },
);
property(
  "unmarked HTML and truncated clipboard JSON fall through without editing",
  (tc) => {
    const node = document.createElement("span");
    node.textContent = tc.draw(word);
    if (tc.draw(g.booleans()))
      node.setAttribute(
        "data-draftjs-conductor-fragment",
        '{"blocks":' + JSON.stringify(node.textContent),
      );
    const state = createEditorStateFromRaw(rich(tc));
    const before = serialiseEditorStateToRaw(state);
    expect(getDraftEditorPastedContent(node.outerHTML)).toBeNull();
    expect(handleDraftEditorPastedText(node.outerHTML, state)).toBe(false);
    expect(serialiseEditorStateToRaw(state)).toEqual(before);
  },
);
property(
  "fragment paste replaces forward and backward selections in one reversible edit",
  (tc) => {
    const left = tc.draw(word),
      right = tc.draw(word);
    const middle = tc.draw(g.booleans()) ? tc.draw(word) : "";
    const state = EditorState.createWithContent(
      ContentState.createFromText(left + middle + right),
    );
    const reverse = middle.length > 0 && tc.draw(g.booleans());
    const end = left.length + middle.length;
    const before = EditorState.forceSelection(
      state,
      state.getSelection().merge({
        anchorOffset: reverse ? end : left.length,
        focusOffset: reverse ? left.length : end,
        isBackward: reverse,
      }),
    );
    const fragment = rich(tc);
    const result = handleDraftEditorPastedText(clipboard(fragment), before);
    if (!result) throw Error("paste rejected");
    const expected =
      left + fragment.blocks.map((b) => b.text).join("\n") + right;
    expect(result.getCurrentContent().getPlainText("\n")).toBe(expected);
    expect(result.getSelection().isCollapsed()).toBe(true);
    expect(result.getSelection().getFocusOffset()).toBe(
      result.getCurrentContent().getLastBlock().getLength() - right.length,
    );
    const first = result.getCurrentContent().getFirstBlock();
    expect(first.getInlineStyleAt(left.length).has("BOLD")).toBe(true);
    expect(
      result
        .getCurrentContent()
        .getEntity(first.getEntityAt(left.length))
        .getData(),
    ).toEqual(fragment.entityMap[0]!.data);
    expect(result.getLastChangeType()).toBe("insert-fragment");
    const undone = EditorState.undo(result);
    expect(undone.getCurrentContent()).toBe(before.getCurrentContent());
    expect(EditorState.redo(undone).getCurrentContent()).toBe(
      result.getCurrentContent(),
    );
  },
);
property(
  "pasting across blocks preserves outer text and removes the whole selected interior",
  (tc) => {
    const left = tc.draw(word),
      right = tc.draw(word);
    const content = ContentState.createFromText(
      [left + "a", tc.draw(word), "b" + right].join("\n"),
    );
    const state = EditorState.createWithContent(content);
    const selection = state.getSelection().merge({
      anchorOffset: left.length,
      focusKey: content.getLastBlock().getKey(),
      focusOffset: 1,
    });
    const text = tc.draw(word);
    const pasted = handleDraftEditorPastedText(
      clipboard({ blocks: [block(text)], entityMap: {} }),
      EditorState.forceSelection(state, selection),
    );
    if (!pasted) throw Error("paste rejected");
    expect(
      pasted
        .getCurrentContent()
        .getBlocksAsArray()
        .map((b) => b.getText()),
    ).toEqual([left + text + right]);
    expect(pasted.getSelection().getAnchorOffset()).toBe(
      left.length + text.length,
    );
  },
);
property(
  "repeated pastes, undo and redo agree with a text history model",
  (tc) => {
    const past: string[] = [],
      future: string[] = [];
    let text = "",
      state = createEditorStateFromRaw(null);
    for (const action of tc.draw(
      g.arrays(g.sampledFrom(["paste", "undo", "redo"]), {
        minSize: 2,
        maxSize: 16,
      }),
    )) {
      if (action === "paste") {
        const next = tc.draw(word);
        const result = handleDraftEditorPastedText(
          clipboard({ blocks: [block(next)], entityMap: {} }),
          EditorState.moveFocusToEnd(state),
        );
        if (!result) throw Error("paste rejected");
        past.push(text);
        future.length = 0;
        text += next;
        state = result;
      } else {
        const undo = action === "undo";
        const prior = (undo ? past : future).pop();
        if (prior !== undefined) {
          (undo ? future : past).push(text);
          text = prior;
        }
        state = undo ? EditorState.undo(state) : EditorState.redo(state);
      }
      expect(state.getCurrentContent().getPlainText()).toBe(text);
      expect(serialiseEditorStateToRaw(state)?.blocks[0]?.text ?? "").toBe(
        text,
      );
    }
  },
);
property(
  "extra depth classes start after Draft's last built-in depth",
  (tc) => {
    const level = tc.draw(depth);
    const item = new ContentBlock({
      type: tc.draw(
        g.sampledFrom(["ordered-list-item", "unordered-list-item"]),
      ),
      depth: level,
      text: tc.draw(word),
    });
    expect(blockDepthStyleFn(item)).toBe(
      level > 4 ? "public-DraftStyleDefault-depth" + level : "",
    );
  },
);
property(
  "generated list CSS mirrors indentation and cycles counters across an inclusive depth interval",
  (tc) => {
    const min = 5 + tc.draw(depth),
      max = min + tc.draw(depth);
    const prefix = tc.draw(g.sampledFrom(["demo-depth-", "custom", "ol-"]));
    const counters = tc.draw(
      g.arrays(g.sampledFrom(["decimal", "lower-roman", "upper-alpha"]), {
        minSize: 1,
        maxSize: 4,
      }),
    );
    const css = getListNestingStyles(max, min, prefix, counters);
    expect(generateListNestingStyles(prefix, min, max, counters)).toBe(css);
    expect(css.match(/counter-increment:/g)).toHaveLength(max - min + 1);
    for (let i = min; i <= max; i++) {
      const margin = (i + 1) * 1.5;
      expect(css).toContain(
        "." +
          prefix +
          i +
          ".public-DraftStyleDefault-listLTR { margin-left: " +
          margin +
          "em; }",
      );
      expect(css).toContain(
        "." +
          prefix +
          i +
          ".public-DraftStyleDefault-listRTL { margin-right: " +
          margin +
          "em; }",
      );
      expect(css).toContain(
        "counter(ol" + i + ", " + counters[i % counters.length] + ")",
      );
      expect(css).toContain("counter-reset: ol" + i + ";");
    }
  },
);
