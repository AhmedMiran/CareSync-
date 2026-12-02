"use client";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { Button, FormError } from "@/components/ui";
import { ApiError } from "@/lib/errors";
import { clinicRequestsApi } from "@/lib/api";

export function ClinicRequestVerification({ token }: { token: string }) {
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [invalidLink, setInvalidLink] = useState(!token);
  const [error, setError] = useState<unknown>(null);

  async function verifyEmail() {
    if (!token || verifying || verified || invalidLink) return;

    setVerifying(true);
    setError(null);
    try {
      await clinicRequestsApi.verifyEmail(token);
      setVerified(true);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 400) {
        setInvalidLink(true);
      } else {
        setError(cause);
      }
    } finally {
      setVerifying(false);
    }
  }

  return (
    <main id="main" className="clinic-registration">
      <section className="container clinic-verification-shell">
        <div className="clinic-registration-card">
          {verified ? (
            <div className="clinic-registration-success" role="status">
              <CheckCircle2 size={42} />
              <p className="eyebrow">Email verified</p>
              <h1>Your clinic request is under review.</h1>
              <p>
                Your email has been verified, and your request is now pending
                review. CareSync will be in touch with the next steps.
              </p>
            </div>
          ) : (
            <>
              <p className="eyebrow">Clinic email verification</p>
              <h1>Verify your email.</h1>
              <p className="muted">
                Confirm the contact email for your clinic application to move
                it to review.
              </p>
              {invalidLink && (
                <div className="alert error" role="alert">
                  This verification link is missing, invalid, expired, or has
                  already been used. Request a new verification email or
                  contact CareSync for help.
                </div>
              )}
              <FormError error={error} />
              <Button
                type="button"
                onClick={() => void verifyEmail()}
                disabled={!token || verifying || verified || invalidLink}
              >
                {verifying ? "Verifying…" : "Verify email"}
              </Button>
            </>
          )}
          <div className="clinic-registration-footer">
            <span>Need to return to the clinic application?</span>
            <Link href="/register-clinic">Register a clinic</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
