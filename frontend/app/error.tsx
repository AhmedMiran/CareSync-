"use client";
import { Button } from "@/components/ui";
export default function ErrorPage({
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <main id="main" className="container section">
      <p className="eyebrow">Something went wrong</p>
      <h1>This page couldn’t load.</h1>
      <p>
        Please try again. No operation has been confirmed by this error screen.
      </p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
