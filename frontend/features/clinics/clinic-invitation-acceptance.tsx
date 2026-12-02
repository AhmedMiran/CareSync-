"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Brand } from "@/components/layout/brand";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import { Button, FormError, Skeleton } from "@/components/ui";
import {
  authApi,
  clinicAdminInvitationsApi,
  usersApi,
} from "@/lib/api";
import { sessionRequest } from "@/lib/api/client";
import { ApiError } from "@/lib/errors";
import type { ClinicAdminInvitationAcceptance } from "@/types/api";

const signInFields: FieldSpec[] = [
  {
    name: "email",
    label: "Email address",
    type: "email",
    required: true,
    autoComplete: "email",
  },
  {
    name: "password",
    label: "Password",
    type: "password",
    required: true,
    autoComplete: "current-password",
  },
];

const registrationFields: FieldSpec[] = [
  { name: "first_name", label: "First name", required: true },
  { name: "last_name", label: "Last name", required: true },
  { name: "username", label: "Username", required: true },
  { name: "phone", label: "Phone", type: "tel" },
  {
    name: "email",
    label: "Invited email address",
    type: "email",
    required: true,
    autoComplete: "email",
    description: "Use the same email address that received this invitation.",
  },
  {
    name: "password",
    label: "Password",
    type: "password",
    required: true,
    autoComplete: "new-password",
  },
  {
    name: "confirm_password",
    label: "Confirm password",
    type: "password",
    required: true,
    autoComplete: "new-password",
  },
];

export function ClinicInvitationAcceptance({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: usersApi.me,
    retry: false,
    refetchOnWindowFocus: false,
    enabled: !!token,
  });
  const [mode, setMode] = useState<"sign-in" | "register">("sign-in");
  const [registeredEmail, setRegisteredEmail] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState<unknown>(null);
  const [acceptance, setAcceptance] =
    useState<ClinicAdminInvitationAcceptance | null>(null);
  const [refreshError, setRefreshError] = useState<unknown>(null);
  const [signOutError, setSignOutError] = useState<unknown>(null);

  async function signIn(values: Record<string, string>) {
    await sessionRequest("POST", {
      email: values.email,
      password: values.password,
    });
    const user = await usersApi.me();
    queryClient.setQueryData(["me"], user);
  }

  async function register(values: Record<string, string>) {
    const { confirm_password: _, ...body } = values;
    void _;
    await authApi.register(body);
    setRegisteredEmail(values.email);
    setMode("sign-in");
  }

  async function acceptInvitation() {
    if (!token || !me.data || accepting || acceptance) return;

    setAccepting(true);
    setAcceptError(null);
    setRefreshError(null);
    try {
      const result = await clinicAdminInvitationsApi.accept(token);
      setAcceptance(result);
      try {
        const updatedUser = await usersApi.me();
        queryClient.setQueryData(["me"], updatedUser);
      } catch (error) {
        setRefreshError(error);
      }
    } catch (error) {
      setAcceptError(error);
    } finally {
      setAccepting(false);
    }
  }

  async function signOut() {
    setSignOutError(null);
    try {
      await sessionRequest("DELETE");
      queryClient.removeQueries({ queryKey: ["me"] });
      window.location.reload();
    } catch (error) {
      setSignOutError(error);
    }
  }

  const busy = accepting;
  const queryUnauthenticated =
    me.error instanceof ApiError && me.error.status === 401;

  return (
    <main id="main" className="auth-page">
      <div className="container">
        <Brand />
      </div>
      <div className="auth-card clinic-invitation-card">
        <p className="eyebrow">CareSync clinic invitation</p>
        {!token ? (
          <>
            <h1>Invitation link unavailable.</h1>
            <p className="muted">
              This link is missing its invitation token. Open the complete
              invitation link from your email.
            </p>
          </>
        ) : acceptance ? (
          <>
            <h1>Invitation accepted.</h1>
            <p>
              Your clinic administrator membership is active. The clinic is
              ready in your workspace.
            </p>
            <p>
              Clinic ID: <strong>{acceptance.clinic_id}</strong>
            </p>
            {!acceptance.confirmation_email_sent && (
              <p className="alert">
                Your membership was created, but the confirmation email could
                not be sent.
              </p>
            )}
            {refreshError && (
              <div className="alert">
                The invitation was accepted, but your account data could not be
                refreshed. Reload the page or open your workspace again.
                <FormError error={refreshError} />
              </div>
            )}
            <Link href="/dashboard" className="button primary">
              Open your workspace
            </Link>
          </>
        ) : me.isPending ? (
          <Skeleton />
        ) : me.error && !queryUnauthenticated ? (
          <>
            <h1>We couldn’t check your sign-in.</h1>
            <FormError error={me.error} />
            <Button variant="secondary" onClick={() => void me.refetch()}>
              Try again
            </Button>
          </>
        ) : me.data ? (
          <>
            <h1>Accept your clinic invitation.</h1>
            <p className="muted">
              Signed in as <strong>{me.data.email}</strong>. The invitation
              will be accepted only if this email matches the invited address.
            </p>
            <FormError error={acceptError} />
            <FormError error={signOutError} />
            {acceptError instanceof ApiError &&
              acceptError.status === 403 && (
                <p className="alert error" role="alert">
                  This invitation belongs to a different email address. Sign
                  out and use the account associated with the invitation.
                </p>
              )}
            <div className="button-row">
              <Button
                onClick={() => void acceptInvitation()}
                disabled={busy || !!acceptance}
              >
                {busy ? "Accepting…" : "Accept invitation"}
              </Button>
              <Button variant="secondary" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          </>
        ) : (
          <>
            <h1>
              {mode === "sign-in"
                ? "Sign in to accept."
                : "Create your account."}
            </h1>
            <p className="muted">
              {mode === "sign-in"
                ? "Sign in with the email address that received this invitation."
                : "Register using the invited email address. After activating your account, return here to accept the invitation."}
            </p>
            {registeredEmail && (
              <p className="alert" role="status">
                Account created for {registeredEmail}. Check your inbox to
                activate it, then sign in here. This invitation token remains
                in this page’s URL.
              </p>
            )}
            <SmartForm
              key={mode}
              fields={mode === "sign-in" ? signInFields : registrationFields}
              initial={{ email: registeredEmail }}
              onSubmit={mode === "sign-in" ? signIn : register}
              submitLabel={
                mode === "sign-in" ? "Sign in" : "Create account"
              }
              successMessage=""
              validate={(values) =>
                mode === "register" &&
                values.confirm_password !== values.password
                  ? "Passwords do not match."
                  : undefined
              }
            />
            <div className="auth-links">
              <button
                type="button"
                className="button ghost"
                onClick={() =>
                  setMode(mode === "sign-in" ? "register" : "sign-in")
                }
              >
                {mode === "sign-in"
                  ? "Create an account"
                  : "I already have an account"}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
