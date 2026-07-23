import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement scrollTo -- ChatPanel calls it to keep the
// transcript pinned to the latest message, which is presentational and not
// worth mocking away in the component itself.
if (typeof Element !== "undefined" && !Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => {};
}
