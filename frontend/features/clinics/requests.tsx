"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/provider";
import { clinicRequestsAdminApi } from "@/lib/api";
import {
  Button,
  Card,
  Empty,
  ErrorState,
  FormError,
  PageHeading,
  Pagination,
  Skeleton,
  StatusBadge,
} from "@/components/ui";

export function ClinicRequestReviewPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const requests = useQuery({
    queryKey: ["clinic-requests", page],
    queryFn: () =>
      clinicRequestsAdminApi.list(page === 1 ? undefined : { page }),
    enabled: !!user?.is_platform_admin,
  });
  const response = requests.data;
  const results = !response
    ? null
    : Array.isArray(response)
      ? response
      : Array.isArray(response.results)
        ? response.results
        : null;
  const pagination =
    response &&
    !Array.isArray(response) &&
    Array.isArray(response.results) &&
    typeof response.count === "number" &&
    (response.next === null || typeof response.next === "string") &&
    (response.previous === null || typeof response.previous === "string")
      ? response
      : null;

  if (!user?.is_platform_admin)
    return <Empty title="Platform administrator access required" />;

  async function review(id: string | number, action: "approve" | "reject") {
    const key = String(id);
    setBusyId(key);
    setActionError(null);
    try {
      if (action === "approve") await clinicRequestsAdminApi.approve(id);
      else
        await clinicRequestsAdminApi.reject(
          id,
          reasons[key]?.trim() || undefined,
        );
      await queryClient.invalidateQueries({ queryKey: ["clinic-requests"] });
    } catch (error) {
      setActionError(error);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="Platform administration"
        title="Clinic applications"
        description="Review clinic requests that have completed email verification."
      />
      <FormError error={actionError} />
      <Card>
        {requests.isPending ? (
          <Skeleton />
        ) : requests.error ? (
          <ErrorState
            error={requests.error}
            retry={() => void requests.refetch()}
          />
        ) : results === null ? (
          <ErrorState
            error={
              new Error(
                "The clinic request list returned an unsupported response format.",
              )
            }
            retry={() => void requests.refetch()}
          />
        ) : results.length === 0 ? (
          <Empty
            title="No clinic applications to review"
            description="New verified applications will appear here."
          />
        ) : (
          <>
            <div className="clinic-request-list">
              {results.map((request) => {
                const key = String(request.id);
                const busy = busyId === key;
                return (
                  <article className="clinic-request-card" key={key}>
                    <div className="clinic-request-heading">
                      <div>
                        <h2>{request.clinic_name}</h2>
                        <p>
                          Request #{request.id} · submitted{" "}
                          {new Date(request.created_at).toLocaleString()}
                        </p>
                      </div>
                      <StatusBadge status={request.status} />
                    </div>
                    <div className="clinic-request-details">
                      <p>
                        <strong>Clinic email:</strong> {request.clinic_email}
                      </p>
                      <p>
                        <strong>Phone:</strong> {request.clinic_phone}
                      </p>
                      <p>
                        <strong>Address:</strong> {request.clinic_address}
                      </p>
                      <p>
                        <strong>Contact:</strong> {request.contact_name} (
                        {request.contact_email})
                      </p>
                      {request.contact_role && (
                        <p>
                          <strong>Role:</strong> {request.contact_role}
                        </p>
                      )}
                      {request.message && (
                        <p>
                          <strong>Message:</strong> {request.message}
                        </p>
                      )}
                    </div>
                    <label>
                      Rejection reason (optional)
                      <textarea
                        value={reasons[key] || ""}
                        onChange={(event) =>
                          setReasons((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))
                        }
                        disabled={busy}
                      />
                    </label>
                    <div className="button-row">
                      <Button
                        disabled={!!busyId}
                        onClick={() => void review(request.id, "approve")}
                      >
                        {busy ? "Working…" : "Approve and invite"}
                      </Button>
                      <Button
                        variant="danger"
                        disabled={!!busyId}
                        onClick={() => void review(request.id, "reject")}
                      >
                        {busy ? "Working…" : "Reject"}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
            {pagination && (
              <Pagination {...pagination} page={page} onChange={setPage} />
            )}
          </>
        )}
      </Card>
    </>
  );
}
