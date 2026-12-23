import Editor from "../src/demo/components/DemoEditor";
export default { title: "Editor", component: Editor };
export const Clipboard = {
  render: () => (
    <>
      <Editor />
      <Editor extended />
    </>
  ),
};
export const NestedLists = {
  render: () => (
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
  ),
};
