import ReactDOM from "react-dom";
import Editor from "../src/demo/components/DemoEditor";
import pkg from "draft-js/package.json";
import "../src/demo/utils/elements.css";
import "../src/demo/utils/typography.css";
import "../src/demo/utils/layout.css";
import "../src/demo/utils/objects.css";
import "draft-js/dist/Draft.css";
import "../src/demo/components/header.css";
import "../src/demo/components/page-nav.css";
import "../src/demo/utils/utilities.css";

document.documentElement.dataset.draftVersion = pkg.version;

const mode = new URLSearchParams(location.search).get("editor");
const fixture =
  mode === "nested-lists" ? (
    <Editor
      extended
      rawContentState={{
        entityMap: {},
        blocks: Array.from({ length: 8 }, (_, depth) => ({
          key: "row" + depth,
          text: "Level " + (depth + 1),
          depth,
          type: "ordered-list-item",
          inlineStyleRanges: [],
          entityRanges: [],
          data: {},
        })),
      }}
    />
  ) : (
    <>
      <Editor />
      <Editor extended />
    </>
  );
ReactDOM.render(fixture, document.getElementById("root"));
