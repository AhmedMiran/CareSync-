/* Authentication changes deliberately reload the document to discard private in-memory state. */
/* eslint-disable @next/next/no-location-assign-relative-destination */
"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { SmartForm, type FieldSpec } from "@/components/forms/smart-form";
import { authApi, usersApi, invitationsApi } from "@/lib/api";
import { sessionRequest } from "@/lib/api/client";
import { Brand } from "@/components/layout/brand";
const email: FieldSpec = {
  name: "email",
  label: "Email address",
  type: "email",
  required: true,
  autoComplete: "email",
};
const password: FieldSpec = {
  name: "password",
  label: "Password",
  type: "password",
  required: true,
  autoComplete: "current-password",
};
const names: FieldSpec[] = [
  { name: "first_name", label: "First name", required: true },
  { name: "last_name", label: "Last name", required: true },
  { name: "username", label: "Username", required: true },
  { name: "phone", label: "Phone", type: "tel" },
];
export type AuthMode =
  | "login"
  | "register"
  | "activate"
  | "resend"
  | "reset-password"
  | "confirm-password"
  | "reset-email"
  | "confirm-email"
  | "invitation";
export function AuthPage({
  mode,
  uid = "",
  token = "",
}: {
  mode: AuthMode;
  uid?: string;
  token?: string;
}) {
  const [done, setDone] = useState(false);
  const [existing, setExisting] = useState(false);
  const [invitationResult, setInvitationResult] = useState<Awaited<
    ReturnType<typeof invitationsApi.accept>
  > | null>(null);
  const [invitationFollowupError, setInvitationFollowupError] =
    useState<unknown>(null);
  const router = useRouter();
  const cache = useQueryClient();
  const titles: Record<AuthMode, string> = {
    login: "Welcome back.",
    register: "Your care starts here.",
    activate: "Activate your account",
    resend: "Resend activation email",
    "reset-password": "Forgot your password?",
    "confirm-password": "Choose a new password",
    "reset-email": "Reset your email",
    "confirm-email": "Confirm your new email",
    invitation: "Join your clinic",
  };
  const descriptions: Record<AuthMode, string> = {
    login: "Sign in to your personal care or clinic workspace.",
    register: "Create an account to find a clinic and book your next visit.",
    activate: "Confirm the email address associated with your account.",
    resend: "Enter the email you registered with.",
    "reset-password": "Request a password reset link by email.",
    "confirm-password": "Enter a new password for your account.",
    "reset-email": "Request an email reset link.",
    "confirm-email": "Enter the new email address for your account.",
    invitation: "Accept your invitation to work with the clinic.",
  };
  let fields: FieldSpec[] = [];
  if (mode === "login") fields = [email, password];
  if (mode === "register")
    fields = [
      ...names,
      email,
      { ...password, autoComplete: "new-password" },
      {
        name: "confirm_password",
        label: "Confirm password",
        type: "password",
        required: true,
        autoComplete: "new-password",
      },
    ];
  if (["resend", "reset-password", "reset-email"].includes(mode))
    fields = [email];
  if (mode === "confirm-password")
    fields = [
      {
        ...password,
        name: "new_password",
        label: "New password",
        autoComplete: "new-password",
      },
      {
        name: "confirm_password",
        label: "Confirm password",
        type: "password",
        required: true,
      },
    ];
  if (mode === "confirm-email")
    fields = [{ ...email, name: "new_email", label: "New email address" }];
  if (mode === "invitation")
    fields = existing
      ? [email, password]
      : [
          ...names,
          email,
          { ...password, autoComplete: "new-password" },
          {
            name: "re_password",
            label: "Confirm password",
            type: "password",
            required: true,
          },
        ];
  const tokenRequired = [
    "activate",
    "confirm-password",
    "confirm-email",
    "invitation",
  ].includes(mode);
  const invalidLink =
    tokenRequired && (!token || (mode !== "invitation" && !uid));
  async function submit(v: Record<string, string>) {
    if (mode === "login") {
      await sessionRequest("POST", v);
      const user = await usersApi.me();
      cache.clear();
      cache.setQueryData(["me"], user);
      window.location.assign("/dashboard");
      return;
    }
    if (mode === "register") {
      const { confirm_password: _, ...body } = v;
      void _;
      await authApi.register(body);
    }
    if (mode === "activate") await authApi.activate(uid, token);
    if (mode === "resend") await authApi.resend(v.email);
    if (mode === "reset-password") await authApi.resetPassword(v);
    if (mode === "confirm-password")
      await authApi.confirmPassword({
        uid,
        token,
        new_password: v.new_password,
      });
    if (mode === "reset-email") await authApi.resetEmail(v);
    if (mode === "confirm-email")
      await authApi.confirmEmail({ uid, token, new_email: v.new_email });
    if (mode === "invitation") {
      if (existing)
        await sessionRequest("POST", { email: v.email, password: v.password });
      const result = await invitationsApi.accept(
        existing
          ? { token }
          : {
              token,
              first_name: v.first_name,
              last_name: v.last_name,
              username: v.username,
              phone: v.phone,
              password: v.password,
              re_password: v.re_password,
            },
      );
      setInvitationResult(result);
      if (result.detail) toast.success(result.detail);
      if (!result.confirmation_email_sent)
        toast.warning(
          "The invitation was accepted, but the confirmation email could not be sent.",
        );
      try {
        if (result.account_created)
          await sessionRequest("POST", {
            email: v.email,
            password: v.password,
          });
        const user = await usersApi.me();
        cache.clear();
        cache.setQueryData(["me"], user);
      } catch (error) {
        setInvitationFollowupError(error);
        window.history.replaceState(null, "", "/account-action-complete");
        setDone(true);
        return;
      }
      window.history.replaceState(null, "", "/account-action-complete");
      router.replace("/dashboard");
      router.refresh();
      return;
    }
    if (tokenRequired)
      window.history.replaceState(null, "", "/account-action-complete");
    setDone(true);
  }
  return (
    <main
      id="main"
      className={`auth-page ${mode === "register" ? "auth-page-register" : ""}`}
    >
      <div className="container">
        <Brand />
      </div>
      <div
        className={`auth-card ${mode === "register" ? "auth-card-register" : ""}`}
      >
        <p className="eyebrow">Care, connected</p>
        <h1>{done ? "You’re all set." : titles[mode]}</h1>
        {done ? (
          <>
            <p>
              {mode === "invitation" && invitationResult
                ? invitationResult.detail
                : ["register", "resend"].includes(mode)
                  ? "Check your inbox for the activation link."
                  : ["reset-password", "reset-email"].includes(mode)
                    ? "If the account is eligible, a reset email has been requested. Check your inbox."
                    : "Your request completed successfully."}
            </p>
            {mode === "invitation" && invitationResult ? (
              <>
                {!invitationResult.confirmation_email_sent && (
                  <p className="alert">
                    Your invitation was accepted, but the confirmation email
                    could not be sent.
                  </p>
                )}
                {invitationFollowupError ? (
                  <>
                    <p className="alert">
                      Acceptance succeeded, but automatic sign-in or account
                      refresh did not complete. Sign in to continue.
                    </p>
                    <Link href="/login" className="button primary">
                      Sign in
                    </Link>
                  </>
                ) : (
                  <Link href="/dashboard" className="button primary">
                    Open your workspace
                  </Link>
                )}
              </>
            ) : (
              <Link href="/login" className="button primary">
                Continue to sign in
              </Link>
            )}
          </>
        ) : (
          <>
            <p className="muted">{descriptions[mode]}</p>
            {invalidLink ? (
              <div className="alert error" role="alert">
                This link is incomplete. Request a new link from the sign-in
                page.
              </div>
            ) : (
              <>
                {mode === "invitation" && (
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={existing}
                      onChange={(e) => setExisting(e.target.checked)}
                    />
                    I already have an account
                  </label>
                )}
                <SmartForm
                  key={`${mode}-${existing}`}
                  fields={fields}
                  onSubmit={submit}
                  submitLabel={
                    mode === "login"
                      ? "Sign in"
                      : mode === "register"
                        ? "Create account"
                        : mode === "activate"
                          ? "Activate account"
                          : mode === "invitation"
                            ? "Accept invitation"
                            : "Continue"
                  }
                  successMessage=""
                  validate={(v) =>
                    v.confirm_password &&
                    v.confirm_password !== (v.password || v.new_password)
                      ? "Passwords do not match."
                      : v.re_password && v.re_password !== v.password
                        ? "Passwords do not match."
                        : undefined
                  }
                />
              </>
            )}
            {["reset-password", "reset-email"].includes(mode) && (
              <p className="alert">
                Email delivery depends on your clinic platform’s email
                configuration. If you receive an error, the request has not been
                confirmed.
              </p>
            )}
            <div className="auth-links">
              <Link href={mode === "login" ? "/register" : "/login"}>
                {mode === "login" ? "Create an account" : "Back to sign in"}
              </Link>
              {mode === "login" && (
                <Link href="/password/reset">Forgot password?</Link>
              )}
            </div>
            {mode === "login" && (
              <div className="auth-links">
                <Link href="/resend-activation">Resend activation</Link>
                <Link href="/email/reset">Reset email</Link>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
