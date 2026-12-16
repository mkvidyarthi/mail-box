"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import { Icons } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { FeedbackBanner } from "@/components/ui/FeedbackBanner";
import { EmailRichBody, EmailAttachmentList } from "@/components/mailbox/EmailRichBody";
import type { EmailWithState } from "@/types";

function stripHtmlAndEntities(html: string | null | undefined): string {
  if (!html) return '';
  
  // Create a temporary DOM element to decode HTML entities
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}

function getEmailPreview(email: EmailWithState): string {
  // First try bodyText, but strip any HTML that might be in it
  if (email.bodyText) {
    const plainText = stripHtmlAndEntities(email.bodyText);
    return plainText.substring(0, 50);
  }
  // Fall back to bodyHtml if bodyText is empty or unavailable
  if (email.bodyHtml) {
    const plainText = stripHtmlAndEntities(email.bodyHtml);
    return plainText.substring(0, 50);
  }
  return '';
}

interface PublicInboxData {
  mailbox: {
    address: string;
    displayName: string | null;
    isActive: boolean;
    createdAt: string;
    accessedAt: string;
  };
  emails: EmailWithState[];
  total: number;
  rateLimit: {
    remaining: number;
    resetTime: number;
  };
}

export default function PublicInboxPage({
  params,
}: {
  params: Promise<{ address: string }>;
}) {
  const t = useTranslations("PublicInbox");
  const router = useRouter();
  const [data, setData] = useState<PublicInboxData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEmail, setSelectedEmail] = useState<EmailWithState | null>(null);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [authCredentials, setAuthCredentials] = useState<{ username: string; password: string } | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [deletingEmailId, setDeletingEmailId] = useState<string | null>(null);
  
  // Unwrap params promise and decode URL-encoded address
  const { address } = use(params);
  const decodedAddress = decodeURIComponent(address);

  useEffect(() => {
    fetchInbox();
  }, [decodedAddress]);

  // Auto-select the first (most recent) email when data loads
  useEffect(() => {
    if (data && data.emails.length > 0 && !selectedEmail) {
      setSelectedEmail(data.emails[0]);
    }
  }, [data, selectedEmail]);

  const fetchInbox = async () => {
    try {
      setLoading(true);
      setError(null);

      const headers: HeadersInit = {};
      if (authCredentials) {
        const authString = btoa(`${authCredentials.username}:${authCredentials.password}`);
        headers['Authorization'] = `Basic ${authString}`;
      }

      const response = await fetch(`/api/public/inbox/${decodedAddress}`, { headers });

      if (!response.ok) {
        if (response.status === 401) {
          // Basic Auth required - show auth dialog
          setShowAuthDialog(true);
          setError("Authentication required. Please provide Basic Auth credentials.");
          return;
        }
        if (response.status === 429) {
          setError("Rate limit exceeded. Please try again later.");
          return;
        }
        if (response.status === 404) {
          setError("Mailbox not found.");
          return;
        }
        throw new Error("Failed to fetch inbox");
      }

      const result = await response.json();
      if (result.success) {
        setData(result.data);
      } else {
        setError(result.error || "Failed to fetch inbox");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = () => {
    fetchInbox();
  };

  const handleDeleteEmail = async (emailId: string) => {
    const confirmed = window.confirm('Are you sure you want to delete this email? This action cannot be undone.');
    if (!confirmed) return;

    try {
      setDeletingEmailId(emailId);

      const headers: HeadersInit = {};
      if (authCredentials) {
        const authString = btoa(`${authCredentials.username}:${authCredentials.password}`);
        headers['Authorization'] = `Basic ${authString}`;
      }

      const response = await fetch(`/api/public/inbox/${decodedAddress}/${emailId}`, {
        method: 'DELETE',
        headers,
      });

      if (!response.ok) {
        throw new Error('Failed to delete email');
      }

      const result = await response.json();
      if (result.success) {
        // Refresh inbox to update the list
        await fetchInbox();
        // Clear selected email if it was the deleted one
        if (selectedEmail?.id === emailId) {
          setSelectedEmail(null);
        }
      } else {
        throw new Error(result.error || 'Failed to delete email');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setDeletingEmailId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-text-secondary">
        <div className="text-center">
          <Icons.Spinner className="w-8 h-8 animate-spin mx-auto mb-4" />
          <p>Loading inbox...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="max-w-md w-full">
          <FeedbackBanner type="error" message={error} />
          <div className="mt-4 flex justify-center">
            <Button onClick={handleRefresh}>Retry</Button>
          </div>
        </div>
      </div>
    );
  }

  const handleAuthSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const username = formData.get('username') as string;
    const password = formData.get('password') as string;
    setAuthCredentials({ username, password });
    setShowAuthDialog(false);
    fetchInbox();
  };

  // Auth Dialog
  if (showAuthDialog) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="max-w-md w-full bg-surface border border-border rounded-lg p-6">
          <h2 className="text-xl font-bold text-text-primary mb-4">Authentication Required</h2>
          <p className="text-sm text-text-secondary mb-4">
            This inbox requires basic authentication. Please enter your credentials.
          </p>
          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="username" className="block text-sm font-medium text-text-primary mb-1">
                Username
              </label>
              <input
                type="text"
                id="username"
                name="username"
                required
                className="w-full px-3 py-2 border border-border rounded-md bg-background text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div>
              <label htmlFor="password" className="block text-sm font-medium text-text-primary mb-1">
                Password
              </label>
              <input
                type="password"
                id="password"
                name="password"
                required
                className="w-full px-3 py-2 border border-border rounded-md bg-background text-text-primary focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1">
                Authenticate
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setShowAuthDialog(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-text-secondary">
        <p>No data available</p>
      </div>
    );
  }

  const toggleGroup = (label: string) => {
  setCollapsedGroups((prev) => ({
    ...prev,
    [label]: !prev[label],
  }));
};

  const groupedEmails = data.emails.reduce<Record<string, typeof data.emails>>((groups, email) => {
  const date = new Date(email.receivedAt);
  const today = new Date();
  const yesterday = new Date();

  today.setHours(0, 0, 0, 0);
  yesterday.setDate(yesterday.getDate() - 1);
  yesterday.setHours(0, 0, 0, 0);

  const emailDate = new Date(date);
  emailDate.setHours(0, 0, 0, 0);

  let label: string;

  if (emailDate.getTime() === today.getTime()) {
    label = 'Today';
  } else if (emailDate.getTime() === yesterday.getTime()) {
    label = 'Yesterday';
  } else {
    label = date.toLocaleDateString([], {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }

  if (!groups[label]) {
    groups[label] = [];
  }

  groups[label].push(email);

  return groups;
}, {});

const groupedEmailEntries = Object.entries(groupedEmails).sort(([, emailsA], [, emailsB]) => {
  return (
    new Date(emailsB[0].receivedAt).getTime() -
    new Date(emailsA[0].receivedAt).getTime()
  );
});

  return (
    <div className="h-screen bg-background flex flex-col">
      {/* Header */}
      <div className="border-b border-border bg-surface shrink-0">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div>
              <Icons.SponsorcloudLogo className="w-15 h-9 mr-2" />
              <h1 className="text-2xl font-bold text-text-primary">
                {decodedAddress.split("@")[0]}
              </h1>
              <p className="text-sm text-text-secondary">{decodedAddress}</p>
            </div>
            <div className="flex items-center gap-2">
              <Button onClick={() => router.push("/login")} variant="ghost" size="icon" title="Home">
                <Icons.Home className="w-5 h-5" />
              </Button>
              <Button onClick={handleRefresh} variant="ghost" size="icon">
                <Icons.Refresh className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Rate Limit Warning */}
      {data.rateLimit.remaining < 10 && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2">
          <FeedbackBanner
            type="warning"
            message={`Rate limit: ${data.rateLimit.remaining} requests remaining`}
          />
        </div>
      )}

      {/* Split View */}
  <div className="flex-1 max-w-7xl mx-auto w-full px-3 sm:px-6 lg:px-8 py-1 overflow-hidden">
    {data.emails.length === 0 ? (
      <>
        {/* Desktop Empty State */}
        <div className="hidden md:flex h-full gap-4 overflow-hidden">
          {/* Left Empty Panel */}
          <div className="w-[400px] lg:w-[450px] bg-surface border border-border rounded-lg overflow-hidden flex flex-col shrink-0">
            <div className="p-3 border-b border-border bg-surface shrink-0">
              <h2 className="text-sm font-semibold text-text-primary">
                Inbox ({data.total})
              </h2>
            </div>
            <div className="flex-1 flex items-center justify-center text-text-secondary">
              <div className="text-center">
                <Icons.Mail className="w-12 h-12 mx-auto mb-3 text-text-muted" />
                <p className="text-sm">No emails yet</p>
              </div>
            </div>
          </div>

          {/* Right Empty Panel */}
          <div className="flex-1 min-w-0 bg-surface border border-border rounded-lg overflow-hidden">
            <div className="flex items-center justify-center h-full text-text-secondary">
              <div className="text-center">
                <Icons.Mail className="w-12 h-12 mx-auto mb-3 text-text-muted" />
                <p className="text-sm">Send an email to {decodedAddress} to see it appear here.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Mobile Empty State */}
        <div className="md:hidden h-full flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 bg-surface border border-border rounded-lg overflow-hidden flex flex-col">
            <div className="flex items-center justify-center h-full text-text-secondary">
              <div className="text-center">
                <Icons.Mail className="w-12 h-12 mx-auto mb-3 text-text-muted" />
                <p className="text-sm">No emails yet</p>
                <p className="text-xs text-text-secondary mt-2">
                  Send an email to {decodedAddress} to see it appear here.
                </p>
              </div>
            </div>
          </div>
        </div>
      </>
    ) : (
      <>
        {/* ============================= */}
        {/* Desktop */}
        {/* ============================= */}
        <div className="hidden md:flex h-full gap-4 overflow-hidden">
          {/* Left Email List */}
          <div className="w-[400px] lg:w-[450px] bg-surface border border-border rounded-lg overflow-hidden flex flex-col shrink-0">
            <div className="p-3 border-b border-border bg-surface shrink-0">
              <h2 className="text-sm font-semibold text-text-primary">
                Inbox ({data.total})
              </h2>
            </div>

            <div className="flex-1 overflow-y-auto">
              {groupedEmailEntries.map(([dateLabel, emails]) => {
                const isCollapsed =
                  collapsedGroups[dateLabel] ?? dateLabel !== "Today";

                return (
                  <div key={dateLabel}>
                    {/* Date Group Header */}
                    <button
                      type="button"
                      onClick={() => toggleGroup(dateLabel)}
                        className="w-full flex items-center justify-between px-3 py-2 bg-surface hover:bg-surface-hover border-b border-border text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <Icons.ChevronRight
                          className={`w-4 h-4 text-text-secondary transition-transform ${
                            !isCollapsed ? "rotate-90" : ""
                          }`}
                        />

                        <span className="text-xs font-semibold text-text-primary">
                          {dateLabel}
                        </span>

                        <span className="text-xs text-text-secondary">
                          {emails.length}
                        </span>
                      </div>
                    </button>

                    {!isCollapsed &&
                      emails.map((email) => (
                        <div
                          key={email.id}
                          className={`border-b border-border hover:bg-surface-hover p-3 ${
                            selectedEmail?.id === email.id
                              ? "bg-surface-hover"
                              : ""
                          }`}
                        >
                          <div
                            className="flex items-start justify-between mb-1 cursor-pointer"
                            onClick={() => setSelectedEmail(email)}
                          >
                            <p className="text-sm font-medium text-text-primary truncate flex-1">
                              {email.subject}
                            </p>

                            <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                              <span className="text-xs text-text-secondary">
                                {new Date(
                                  email.receivedAt
                                ).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              <Button
                                variant="ghost"
                                size="icon-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteEmail(email.id);
                                }}
                                title="Delete email"
                                disabled={deletingEmailId === email.id}
                              >
                                <Icons.Trash className="w-3 h-3" />
                              </Button>
                            </div>
                          </div>

                          <p className="text-xs text-text-secondary truncate">
                            {email.fromName || email.fromAddress}
                          </p>

                          <p className="text-xs text-text-secondary truncate mt-1">
                            {getEmailPreview(email)}...
                          </p>
                        </div>
                      ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Desktop Email Preview */}
          <div className="flex-1 min-w-0 bg-surface border border-border rounded-lg overflow-hidden">
            {selectedEmail ? (
              <div className="flex flex-col h-full min-w-0">
                <div className="p-4 border-b border-border shrink-0">
                  <div className="flex items-start justify-between mb-2">
                    <h2 className="text-lg font-semibold text-text-primary flex-1">
                      {selectedEmail.subject}
                    </h2>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteEmail(selectedEmail.id)}
                      title="Delete email"
                      disabled={deletingEmailId === selectedEmail.id}
                    >
                      <Icons.Trash className="w-5 h-5" />
                    </Button>
                  </div>

                  <div className="text-sm text-text-secondary space-y-1">
                    <p>
                      <strong>From:</strong>{" "}
                      {selectedEmail.fromName} [
                      {selectedEmail.fromAddress}]
                    </p>

                    <p>
                      <strong>Date:</strong>{" "}
                      {new Date(
                        selectedEmail.receivedAt
                      ).toLocaleString()}
                    </p>

                    <p>
                      <strong>Sent to:</strong> {decodedAddress}
                    </p>
                  </div>
                </div>

                <div className="px-6 py-2">
                  <EmailAttachmentList attachments={selectedEmail.attachments} />
                </div>

                <div className="flex-1 p-6 min-w-0 overflow-auto">
                  <EmailRichBody
                    html={selectedEmail.bodyHtml}
                    text={selectedEmail.bodyText}
                    attachments={selectedEmail.attachments}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center h-full text-text-secondary">
                <div className="text-center">
                  <Icons.Mail className="w-12 h-12 mx-auto mb-3 text-text-muted" />
                  <p>Select an email to preview</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ============================= */}
        {/* Mobile */}
        {/* ============================= */}
        <div className="md:hidden h-full flex flex-col overflow-hidden">
          {/* Open Inbox Drawer */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setIsMobileDrawerOpen(true)}
            title="Open inbox"
            className="shrink-0"
          >
            <Icons.Menu className="w-5 h-5" />
          </Button>
          {/* Mobile Email Preview */}
          <div className="flex-1 min-h-0 bg-surface border border-border rounded-lg overflow-hidden flex flex-col">
            {selectedEmail ? (
              <>                    
              
                {/* Mobile Preview Header */}
                <div className="p-4 border-b border-border shrink-0">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between mb-2">
                        <h2 className="text-lg font-semibold text-text-primary flex-1">
                          {selectedEmail.subject}
                        </h2>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteEmail(selectedEmail.id)}
                          title="Delete email"
                          disabled={deletingEmailId === selectedEmail.id}
                        >
                          <Icons.Trash className="w-5 h-5" />
                        </Button>
                      </div>

                      <div className="text-sm text-text-secondary space-y-1">
                        <p className="truncate">
                          <strong>From:</strong>{" "}
                          {selectedEmail.fromName ||
                            selectedEmail.fromAddress}
                        </p>

                        <p>
                          <strong>Date:</strong>{" "}
                          {new Date(
                            selectedEmail.receivedAt
                          ).toLocaleString()}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-4 py-2">
                  <EmailAttachmentList attachments={selectedEmail.attachments} />
                </div>

                {/* Email Body */}
                <div className="flex-1 overflow-y-auto p-4">
                  <EmailRichBody
                    html={selectedEmail.bodyHtml}
                    text={selectedEmail.bodyText}
                    attachments={selectedEmail.attachments}
                  />
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-text-secondary">
                <Button
                  variant="ghost"
                  onClick={() => setIsMobileDrawerOpen(true)}
                  className="mb-3"
                >
                  <Icons.Mail className="w-5 h-5 mr-2" />
                  Open Inbox
                </Button>

                <p>Select an email to preview</p>
              </div>
            )}
          </div>
        </div>

        {/* ============================= */}
        {/* Mobile Inbox Drawer */}
        {/* ============================= */}
        {isMobileDrawerOpen && (
          <div className="md:hidden fixed inset-0 z-50">
            {/* Backdrop */}
            <div
              className="absolute inset-0 bg-black/40"
              onClick={() => setIsMobileDrawerOpen(false)}
            />

            {/* Drawer */}
            <div className="absolute left-0 top-0 bottom-0 w-[88%] max-w-[420px] bg-surface shadow-2xl flex flex-col animate-in slide-in-from-left duration-200">
              {/* Drawer Header */}
              <div className="p-4 border-b border-border flex items-center justify-between shrink-0">
                <div>
                  <h2 className="text-sm font-semibold text-text-primary">
                    Inbox
                  </h2>

                  <p className="text-xs text-text-secondary">
                    {data.total} emails
                  </p>
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsMobileDrawerOpen(false)}
                  title="Close inbox"
                >
                  <Icons.Close className="w-5 h-5" />
                </Button>
              </div>

              {/* Email List */}
              <div className="flex-1 overflow-y-auto">
                {groupedEmailEntries.map(([dateLabel, emails]) => {
                  const isCollapsed =
                    collapsedGroups[dateLabel] ??
                    dateLabel !== "Today";

                  return (
                    <div key={dateLabel}>
                      {/* Date Group */}
                      <button
                        type="button"
                        onClick={() => toggleGroup(dateLabel)}
                        className="w-full flex items-center justify-between px-4 py-3 bg-surface hover:bg-surface-hover border-b border-border text-left"
                      >
                        <div className="flex items-center gap-2">
                          <Icons.ChevronRight
                            className={`w-4 h-4 text-text-secondary transition-transform ${
                              !isCollapsed ? "rotate-90" : ""
                            }`}
                          />

                          <span className="text-xs font-semibold text-text-primary">
                            {dateLabel}
                          </span>

                          <span className="text-xs text-text-secondary">
                            {emails.length}
                          </span>
                        </div>
                      </button>

                      {/* Emails */}
                      {!isCollapsed &&
                        emails.map((email) => (
                          <div
                            key={email.id}
                            className={`border-b border-border hover:bg-surface-hover p-4 ${
                              selectedEmail?.id === email.id
                                ? "bg-surface-hover"
                                : ""
                            }`}
                          >
                            <div
                              className="flex items-start justify-between mb-1 cursor-pointer"
                              onClick={() => {
                                setSelectedEmail(email);
                                setIsMobileDrawerOpen(false);
                              }}
                            >
                              <p className="text-sm font-medium text-text-primary truncate flex-1">
                                {email.subject}
                              </p>

                              <div className="flex items-center gap-1 ml-2 flex-shrink-0">
                                <span className="text-xs text-text-secondary">
                                  {new Date(
                                    email.receivedAt
                                  ).toLocaleTimeString([], {
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                </span>
                                <Button
                                  variant="ghost"
                                  size="icon-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteEmail(email.id);
                                  }}
                                  title="Delete email"
                                  disabled={deletingEmailId === email.id}
                                >
                                  <Icons.Trash className="w-3 h-3" />
                                </Button>
                              </div>
                            </div>

                            <p className="text-xs text-text-secondary truncate">
                              {email.fromName ||
                                email.fromAddress}
                            </p>

                            <p className="text-xs text-text-secondary truncate mt-1">
                              {getEmailPreview(email)}...
                            </p>
                          </div>
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </>
    )}
  </div>
  </div>
);
}
