// How a drawn link says it opens: the chat's links (renderer/chat.ts) and the inspector's Plan and Report
// (renderer/inspector.ts) mark the ones main granted an id, and only those are drawn as links (styles/documents.css).

/**
 * Draws a link (of the chat, or of a run's document) as one that opens: an id is granted for it, a file in the panel or,
 * with `web`, a page in the browser. Without an id it is drawn as the text it is, its target only its tooltip.
 */
export function markLink(el: HTMLElement, linkId: string | undefined, web = false): void {
  if (linkId) {
    el.classList.add("md-link-open");
    el.dataset.linkId = linkId;
    if (web) el.dataset.web = "";
    else delete el.dataset.web;
    el.setAttribute("role", "link");
    el.setAttribute("tabindex", "0");
    el.setAttribute("aria-description", web ? "Mở trong trình duyệt" : "Mở trong AgentDuo");
  } else if (el.dataset.linkId !== undefined) {
    el.classList.remove("md-link-open");
    delete el.dataset.linkId;
    delete el.dataset.web;
    el.removeAttribute("role");
    el.removeAttribute("tabindex");
    el.removeAttribute("aria-description");
  }
}
