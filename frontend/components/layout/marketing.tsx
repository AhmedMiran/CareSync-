"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { Brand } from "./brand";
export function MarketingLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="marketing-header container">
        <Brand />
        <button
          className="mobile-toggle"
          aria-label="Toggle navigation"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          className={open ? "marketing-nav open" : "marketing-nav"}
          aria-label="Main navigation"
        >
          <Link href="/#how-it-works" onClick={() => setOpen(false)}>
            How it works
          </Link>
          <Link href="/#for-clinics" onClick={() => setOpen(false)}>
            For clinics
          </Link>
          <Link href="/about">About</Link>
          <Link href="/register-clinic" onClick={() => setOpen(false)}>
            Register a clinic
          </Link>
          <Link href="/login">Log in</Link>
          <Link href="/register" className="button primary">
            Get started
          </Link>
        </nav>
      </header>
      {children}
      <footer className="footer">
        <div className="container footer-grid">
          <div>
            <Brand />
            <p>
              Less administration.
              <br />
              More room for care.
            </p>
          </div>
          <div>
            <strong>Explore</strong>
            <Link href="/about">About CareSync</Link>
            <Link href="/#how-it-works">How it works</Link>
            <Link href="/login">Your portal</Link>
          </div>
          <div>
            <strong>Information</strong>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/accessibility">Accessibility</Link>
          </div>
          <div>
            <strong>Your next step</strong>
            <p>Find a clinic and a time that works for you.</p>
            <Link href="/register">Create your account →</Link>
          </div>
        </div>
        <div className="container footer-bottom">
          © {new Date().getFullYear()} CareSync. For scheduled care. Not an
          emergency service.
        </div>
      </footer>
    </>
  );
}
