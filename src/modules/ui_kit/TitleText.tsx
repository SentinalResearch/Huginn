/**
 * `ui_kit` module: a page title ending in the brand's blue full stop, as every heading on
 * sentinalresearch.com does.
 */

/**
 * The words of a title with a blue full stop at the end. A full stop already in `text` is the
 * one coloured, so "Good evening." does not get two. Goes inside the page's own h1 or h2.
 */
export function TitleText({ text }: { text: string }) {
  return (
    <>
      {text.replace(/\.$/, "")}
      <span className="stop">.</span>
    </>
  );
}
