"use client";
import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/features/auth/provider";
import { canManageEmailConfig } from "@/lib/permissions";
import { communicationsApi } from "@/lib/api";
import {
  PageHeading,
  Card,
  Empty,
  ErrorState,
  Skeleton,
  Pagination,
  Button,
  ConfirmDialog,
  FormError,
} from "@/components/ui";
import type { EmailMessageLog } from "@/types/api";

function emailStatusLabel(status: string) {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function emailStatusVariant(status: string) {
  if (status === "sent") return "positive";
  if (status === "failed") return "negative";
  return "pending";
}

export function EmailConfigPage({ clinicId }: { clinicId?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, clinicId: authClinicId, role } = useAuth();
  const id = clinicId || authClinicId;
  const [page, setPage] = useState(1);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const authorized = canManageEmailConfig(user, id, role);

  useEffect(() => {
    const connected = searchParams.get("connected");
    const err = searchParams.get("error");
    if (connected === "true") toast.success("Gmail connected successfully.");
    if (err) toast.error(err);
    if (connected || err) {
      const url = new URL(window.location.href);
      url.searchParams.delete("connected");
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!id) {
      router.push("/clinics");
      return;
    }
    if (!authorized) {
      router.push(`/clinics/${id}`);
      return;
    }
    if (clinicId && authClinicId && clinicId !== authClinicId) {
      router.push(`/clinics/${authClinicId}/email-config`);
      return;
    }
  }, [id, authorized, clinicId, authClinicId, router]);

  const connection = useQuery({
    queryKey: ["email-connection", id],
    queryFn: () => communicationsApi.status(id),
    enabled: authorized && !!id,
  });
  const emails = useQuery({
    queryKey: ["email-logs", id, page],
    queryFn: () => communicationsApi.emails(id, { page, page_size: 20 }),
    enabled: authorized && !!id,
  });

  if (!id)
    return (
      <Empty
        title="Choose a clinic"
        description="Use the clinic selector to open this workspace."
      />
    );
  if (!authorized)
    return (
      <ErrorState
        error={
          new Error(
            "Clinic administration access is required to manage email settings.",
          )
        }
      />
    );

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await communicationsApi.disconnect(id);
      setConfirmDisconnect(false);
      void connection.refetch();
      toast.success("Gmail disconnected.");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  async function resend(log: EmailMessageLog) {
    if (!log.source_id) return;
    setBusy(true);
    setError(null);
    try {
      await communicationsApi.resendStaffInvitationEmail(id, log.source_id);
      void emails.refetch();
      toast.success("Invitation email re-sent.");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const c = connection.data;
  const logs = emails.data;

  return (
    <>
      <PageHeading
        eyebrow="Email configuration"
        title={c && c.is_connected ? "Gmail connected" : "Connect Gmail"}
        description={
          c && c.is_connected
            ? `Sending from ${c.sender_email}. Connected ${new Date(
                c.connected_at!,
              ).toLocaleDateString()}.`
            : "Connect your clinic's Gmail account to send staff invitations and track email delivery."
        }
        action={
          c && c.is_connected ? (
            <Button
              variant="secondary"
              onClick={() => setConfirmDisconnect(true)}
            >
              Disconnect
            </Button>
          ) : (
            <Button
              onClick={() => {
                void communicationsApi.connect(id).then(({ auth_url }) => {
                  window.location.assign(auth_url);
                });
              }}
            >
              Connect Gmail
            </Button>
          )
        }
      />

      {c && c.is_connected ? (
        <>
          <Card>
            <div className="detail-grid">
              <div>
                <small>Sender email</small>
                <p>{c.sender_email}</p>
              </div>
              <div>
                <small>Sender name</small>
                <p>{c.sender_name || "—"}</p>
              </div>
              <div>
                <small>Connected at</small>
                <p>
                  {c.connected_at
                    ? new Date(c.connected_at).toLocaleString()
                    : "—"}
                </p>
              </div>
              <div>
                <small>Provider</small>
                <p>Gmail</p>
              </div>
            </div>
          </Card>

          <PageHeading
            eyebrow="Email tracking"
            title="Sent emails"
            description={
              "Log of emails sent from this clinic. Retry failed staff invitation emails."
            }
          />
          {emails.isPending ? (
            <Skeleton />
          ) : emails.error ? (
            <ErrorState
              error={emails.error}
              retry={() => void emails.refetch()}
            />
          ) : (
            <>
              <div
                className="table-scroll"
                role="region"
                aria-label="Email log"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Recipient</th>
                      <th>Subject</th>
                      <th>Provider</th>
                      <th>Status</th>
                      <th>Sent at</th>
                      <th>Created at</th>
                      <th>Source</th>
                      <th style={{ textAlign: "center" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs!.results.map((log) => (
                      <tr key={log.id}>
                        <td>{log.recipient}</td>
                        <td>{log.subject}</td>
                        <td>
                          <span
                            className="muted"
                            style={{ fontSize: "0.85rem" }}
                          >
                            {log.provider}
                          </span>
                        </td>
                        <td>
                          <span
                            className={`badge ${emailStatusVariant(log.status)}`}
                          >
                            {emailStatusLabel(log.status)}
                          </span>
                        </td>
                        <td>
                          {log.sent_at ? (
                            <span>
                              {new Date(log.sent_at).toLocaleString()}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>{new Date(log.created_at).toLocaleString()}</td>
                        <td>
                          <span
                            className="muted"
                            style={{ fontSize: "0.85rem" }}
                          >
                            {log.source_type || "—"}
                          </span>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          {log.status === "failed" &&
                          log.source_type === "staff_invitation" &&
                          log.source_id ? (
                            <Button
                              variant="ghost"
                              onClick={() => resend(log)}
                              disabled={busy}
                            >
                              Retry
                            </Button>
                          ) : (
                            <span
                              className="muted"
                              style={{ fontSize: "0.8rem" }}
                            >
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!logs!.count && <Empty title="No emails sent yet" />}
              <Pagination {...logs!} page={page} onChange={setPage} />
            </>
          )}
        </>
      ) : null}

      <ConfirmDialog
        open={confirmDisconnect}
        onOpenChange={setConfirmDisconnect}
        busy={busy}
        title="Disconnect Gmail?"
        description={
          "This will stop CareSync from sending emails through your clinic's Gmail account. " +
          "Staff invitations will fall back to the platform SMTP sender."
        }
        onConfirm={() => void disconnect()}
      >
        <FormError error={error} />
      </ConfirmDialog>
    </>
  );
}
