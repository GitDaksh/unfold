// These assertions fail compilation if a shared compiler guarantee is relaxed.
declare const paths: readonly string[];
declare function openPath(path: string): void;

const candidate = paths[0];
if (candidate !== undefined) openPath(candidate);

// @ts-expect-error An array lookup can miss.
openPath(paths[0]);
// @ts-expect-error A null path must be handled before use.
openPath(null);

type Lookup = { cursor?: string };
const firstPage: Lookup = {};
// @ts-expect-error Omitted and explicitly undefined have distinct wire semantics.
firstPage.cursor = undefined;
