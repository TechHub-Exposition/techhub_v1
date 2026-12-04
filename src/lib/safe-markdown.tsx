import ReactMarkdown from "react-markdown";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import { isSafeHttpsUrl } from "./safe-url";

const markdownSanitizeSchema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: ["https"],
  },
};

export type SafeMarkdownProps = {
  content: string | null | undefined;
};

/**
 * SEC-8: Renders user markdown via react-markdown + rehype-sanitize.
 * Never uses rehype-raw or dangerouslySetInnerHTML. Only https:// links are clickable.
 */
export function SafeMarkdown({ content }: SafeMarkdownProps) {
  if (!content?.trim()) return null;

  return (
    <div className="prose prose-invert max-w-none space-y-3 text-sm leading-relaxed text-fg">
      <ReactMarkdown
        rehypePlugins={[[rehypeSanitize, markdownSanitizeSchema]]}
        components={{
          a: ({ href, children }) => {
            if (!isSafeHttpsUrl(href)) {
              return <span>{children}</span>;
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow ugc"
                className="text-amber-300 underline underline-offset-2 hover:text-amber-200"
              >
                {children}
              </a>
            );
          },
          img: () => null,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
