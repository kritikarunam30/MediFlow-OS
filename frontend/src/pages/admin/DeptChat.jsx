import { useState, useEffect, useContext } from "react";

import ChatPanel from "../../components/ChatPanel.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { Alert, Button, Card, fieldClass } from "../../components/ui.jsx";
import { AppContext } from "../../context/AppContext.jsx";
import { errorMessage, getAllChat, sendChatMessage } from "../../api/index.js";

const DeptChat = () => {
  const { selectedAdmin } = useContext(AppContext);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [loaded, setLoaded] = useState(false);

  // Fetch all messages on mount and set up polling
  useEffect(() => {
    fetchMessages();
    // Set up polling to refresh messages every 3 seconds
    const interval = setInterval(fetchMessages, 3000);
    return () => clearInterval(interval);
  }, []);

  const fetchMessages = async () => {
    try {
      const response = await getAllChat();
      setMessages(response.data.messages);
      setError(null);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setLoaded(true);
    }
  };

  const handleSend = async (event) => {
    event.preventDefault();
    if (!draft.trim() || !selectedAdmin) return;
    
    setIsLoading(true);
    try {
      await sendChatMessage(draft.trim());
      setDraft("");
      // Immediately fetch updated messages
      await fetchMessages();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Department Chat" subtitle="Everyone in Pharmacy, Radiology, General Ward and Administration reads this." />
      <Card>
        {error && <Alert tone="error" className="mb-4">{error}</Alert>}
        {loaded ? (
          <ChatPanel messages={messages} currentUsername={selectedAdmin?.username} />
        ) : (
          <p role="status" className="py-8 text-sm text-ink-muted">Loading…</p>
        )}
        <form onSubmit={handleSend} className="mt-4 flex items-end gap-3 border-t border-line pt-4">
          <label className="min-w-0 flex-1 text-sm font-semibold">
            Message
            <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={2000} autoComplete="off" className={fieldClass} />
          </label>
          <Button type="submit" disabled={isLoading || !draft.trim()}>{isLoading ? "Sending…" : "Send"}</Button>
        </form>
      </Card>
    </div>
  );
};

export default DeptChat;
