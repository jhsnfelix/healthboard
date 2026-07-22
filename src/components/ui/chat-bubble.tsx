import type { ReactNode } from "react";

/**
 * A chat message bubble. Bot messages are bordered surface with a squared
 * bottom-left corner; user messages sit right with a distinct fill and a
 * squared bottom-right corner. Wraps long content and preserves newlines.
 */
export function ChatBubble({
  role,
  children,
}: {
  role: "assistant" | "user";
  children: ReactNode;
}) {
  const isUser = role === "user";
  return (
    <div className={isUser ? "flex flex-col items-end" : "flex flex-col items-start"}>
      <div
        className={`max-w-[87%] whitespace-pre-wrap break-words rounded-[15px] px-[15px] py-[13px] font-sans text-[13.5px] leading-[1.58] ${
          isUser
            ? "rounded-br-[5px] bg-[#232331] text-text"
            : "rounded-bl-[5px] border border-line bg-surface text-text"
        }`}
      >
        {children}
      </div>
    </div>
  );
}
