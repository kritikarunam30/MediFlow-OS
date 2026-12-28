import { useEffect, useRef } from "react";

import { dateKey, showDay } from "../dates.js";
import { Empty } from "./ui.jsx";

const formatTime = (timestamp) => {
  const date = new Date(timestamp);
  return `${showDay(dateKey(date))}, ${date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

const ChatPanel = ({ messages, currentUsername }) => {
  const box = useRef(null);
  const last = messages.at(-1)?.id;

  useEffect(() => {
    box.current.scrollTop = box.current.scrollHeight; // the newest message is at the bottom
  }, [last]);

  return (
    <div ref={box} role="log" aria-label="Messages" tabIndex={0} className="max-h-[60vh] space-y-3 overflow-y-auto rounded-lg p-1">
      {messages.length === 0 && <Empty>No messages yet. Write the first one below.</Empty>}
      {messages.map((message, index) => {
        const mine = message.sender_username === currentUsername;
        return (
          <div key={message.id ?? index} className={`rounded-lg p-3 ${mine ? "ml-8 bg-brand-soft" : "mr-8 bg-slate-100"}`}>
            <p className="flex flex-wrap justify-between gap-x-4 text-sm">
              <span className="font-semibold">{mine ? "You" : message.sender_username}<span className="font-normal text-ink-muted"> · {message.department}</span></span>
              <span className="text-ink-muted">{formatTime(message.timestamp)}</span>
            </p>
            <p className="mt-1 break-words">{message.message_text}</p>
          </div>
        );
      })}
    </div>
  );
};

export default ChatPanel;
