// test/fixtures/client-static-resolve.mjs — a Node module-resolution hook, registered by test/client-static.test.js.
//
// Why: the browser shell's unit tests load client modules directly in Node. Client modules import each other
// relatively, with one documented exception — `public/client-shared/**` is isomerpoi's own publish copy and is kept
// verbatim (public/client-shared/README.md: 勿手改, 升级时整目录替换), so its files say `/client-shared/constants.js`.
// In the browser that is public/client-shared/constants.js; under plain Node an absolute specifier resolves from the
// filesystem root (`E:\client-shared\…`) and the import fails — which is exactly what happened when screens/lobby.js
// started importing client-shared/randomMode.js (task-21, 2026-12-06: client-static 5 red).
//
// The static graph check in client-static already reads these specifiers with browser URL semantics; this hook lets
// Node load the same modules the same way. Scope is deliberately narrow: ONLY the four web roots (/js, /client-shared,
// /vendor, /shared), and only when the importer is a file (a bare /js/x in some other context is left to Node).
// Anything else falls through to the default resolver untouched.
const WEB_ROOTS = /^(?:\/(js|client-shared|vendor|shared)\/(.+))$/;

export async function resolve(specifier, context, next) {
  const m = WEB_ROOTS.exec(specifier);
  if (m && context.parentURL && context.parentURL.startsWith('file:')) {
    // public/ = the importer's tree root: public/js/x.js → public/, public/client-shared/x.js → public/
    const parent = new URL(context.parentURL);
    const parts = parent.pathname.split('/').filter(Boolean);
    const publicIndex = parts.lastIndexOf('public');
    if (publicIndex >= 0) {
      const base = parts.slice(0, publicIndex + 1).join('/');
      return next(`${parent.protocol}//${base}/${m[1]}/${m[2]}`, context);
    }
  }
  return next(specifier, context);
}
