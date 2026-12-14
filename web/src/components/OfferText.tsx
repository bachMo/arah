import { Fragment, type ReactNode, useMemo } from "react";
import { parseOfferText } from "../lib/offerText";

const LINK = /(https?:\/\/[^\s<>"]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g;

function linkify(text: string): ReactNode[] {
  const parts = text.split(LINK);
  return parts.map((part, index) => {
    if (index % 2 === 0) return part;
    const trail = part.match(/[.,;:)\]]+$/)?.[0] ?? "";
    const value = trail ? part.slice(0, -trail.length) : part;
    const href = value.includes("@") && !value.startsWith("http") ? `mailto:${value}` : value;
    return (
      <Fragment key={index}>
        <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noreferrer noopener">
          {value}
        </a>
        {trail}
      </Fragment>
    );
  });
}

function isAllCaps(text: string) {
  return !/\p{Ll}/u.test(text);
}

export function OfferText({
  text,
  id,
  className,
  lang,
}: {
  text: string;
  id?: string;
  className?: string;
  lang?: string;
}) {
  const blocks = useMemo(() => parseOfferText(text), [text]);
  return (
    <div id={id} lang={lang} className={["offer-text", className].filter(Boolean).join(" ")}>
      {blocks.map((block, index) => {
        switch (block.type) {
          case "label":
            return (
              <p key={index} className="offer-text-label">
                {block.text}
              </p>
            );
          case "heading":
            return (
              <h3 key={index} className={isAllCaps(block.text) ? "is-caps" : undefined}>
                {block.text}
              </h3>
            );
          case "list":
            return (
              <ul key={index}>
                {block.items.map((item, i) => (
                  <li key={i}>{linkify(item)}</li>
                ))}
              </ul>
            );
          default:
            return (
              <p key={index}>
                {block.lines.map((line, i) => (
                  <Fragment key={i}>
                    {i > 0 && <br />}
                    {linkify(line)}
                  </Fragment>
                ))}
              </p>
            );
        }
      })}
    </div>
  );
}
