// Monaco (the editor of VS Code), bundled apart from the page into monaco.js and monaco.css (scripts/build.mjs) and
// loaded by its own page, editor.html, in a frame of the right-hand panel the first time a file opens there
// (renderer/code-host.ts): the window starts as fast as before, and only that page's policy lets Monaco write the
// styles it needs (style attributes, <style> elements), never the chat's. The page that holds the frame drives Monaco
// through `agentduoMonaco` (same origin), and the icons come from the app's own codicon.css (same font, same code points:
// Monaco's copy of it is left out of the bundle). What it holds: the editor's core and the diff editor, the syntax colouring of every language Monaco knows
// (Monarch grammars, on the page's thread) and the editing features a file needs (find and replace, folding, multiple
// cursors, comments, moving lines, go to line). Not the language services (TypeScript, JSON, CSS, HTML: workers of
// their own), nor features that call out (links, which would open URLs) or ask about the file (unusual line endings).
import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/register.all";
import "monaco-editor/editor/browser/widget/codeEditor/codeEditorWidget";
import "monaco-editor/editor/browser/widget/diffEditor/diffEditor.contribution";
import "monaco-editor/editor/browser/coreCommands";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching";
import "monaco-editor/editor/contrib/caretOperations/browser/caretOperations";
import "monaco-editor/editor/contrib/caretOperations/browser/transpose";
import "monaco-editor/editor/contrib/clipboard/browser/clipboard";
import "monaco-editor/editor/contrib/comment/browser/comment";
import "monaco-editor/editor/contrib/contextmenu/browser/contextmenu";
import "monaco-editor/editor/contrib/cursorUndo/browser/cursorUndo";
import "monaco-editor/editor/contrib/dnd/browser/dnd";
import "monaco-editor/features/find/register";
import "monaco-editor/editor/contrib/find/browser/findController";
import "monaco-editor/editor/contrib/folding/browser/folding";
import "monaco-editor/editor/contrib/hover/browser/hoverContribution";
import "monaco-editor/editor/contrib/indentation/browser/indentation";
import "monaco-editor/editor/contrib/lineSelection/browser/lineSelection";
import "monaco-editor/editor/contrib/linesOperations/browser/linesOperations";
import "monaco-editor/editor/contrib/longLinesHelper/browser/longLinesHelper";
import "monaco-editor/editor/contrib/multicursor/browser/multicursor";
import "monaco-editor/editor/contrib/readOnlyMessage/browser/contribution";
import "monaco-editor/editor/contrib/smartSelect/browser/smartSelect";
import "monaco-editor/editor/contrib/stickyScroll/browser/stickyScrollContribution";
import "monaco-editor/editor/contrib/toggleTabFocusMode/browser/toggleTabFocusMode";
import "monaco-editor/editor/contrib/tokenization/browser/tokenization";
import "monaco-editor/editor/contrib/unicodeHighlighter/browser/unicodeHighlighter";
import "monaco-editor/editor/contrib/wordHighlighter/browser/wordHighlighter";
import "monaco-editor/editor/contrib/wordOperations/browser/wordOperations";
import "monaco-editor/editor/contrib/wordPartOperations/browser/wordPartOperations";
import "monaco-editor/editor/standalone/browser/quickAccess/standaloneGotoLineQuickAccess";
import "monaco-editor/editor/standalone/browser/quickAccess/standaloneCommandsQuickAccess";
import "monaco-editor/editor/standalone/browser/quickAccess/standaloneHelpQuickAccess";
import "monaco-editor/editor/common/standaloneStrings";

// Monaco computes a diff (the "old lines" view) in a worker of its own, from the app's files (editor.html's policy has
// worker-src 'self').
(globalThis as { MonacoEnvironment?: unknown }).MonacoEnvironment = { getWorker: () => new Worker("editor.worker.js", { name: "monaco-editor" }) };
(globalThis as { agentduoMonaco?: typeof monaco }).agentduoMonaco = monaco;
