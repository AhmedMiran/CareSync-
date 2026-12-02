import Link from "next/link";
import {
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  ShieldCheck,
  Files,
  Stethoscope,
  Clock3,
  CreditCard,
  Check,
  HeartPulse,
} from "lucide-react";
export default function Home() {
  return (
    <main id="main">
      <section className="hero container">
        <div className="hero-copy">
          <p className="eyebrow">
            <span className="tiny-dot" /> A little less admin. A lot more care.
          </p>
          <h1>
            Your care.
            <br />
            Your time.
            <br />
            <em>All connected.</em>
          </h1>
          <p className="hero-description">
            Find your clinic, choose your doctor, and book a time that fits your
            life. Keep your appointments and care records together.
          </p>
          <div className="button-row">
            <Link className="button primary large" href="/register">
              Find your next appointment <ArrowUpRight size={19} />
            </Link>
            <Link className="text-link" href="#how-it-works">
              See how it works <ArrowRight size={18} />
            </Link>
          </div>
          <div className="hero-reassurance">
            <ShieldCheck size={18} /> Private records <span>•</span>
            <CreditCard size={18} /> Payments with Stripe
          </div>
        </div>
        <div className="hero-panel">
          <div className="panel-top">
            <span className="eyebrow">A clearer path to care</span>
            <HeartPulse size={27} />
          </div>
          <div className="hero-panel-title">
            Good care starts
            <br />
            with a simple step.
          </div>
          <div className="journey-card">
            <div className="journey-icon">
              <CalendarDays size={28} />
            </div>
            <div>
              <span className="micro-label">01 / FIND YOUR TIME</span>
              <h2>Make room for your health.</h2>
              <p>
                Choose from your doctor’s available appointments, in your
                clinic’s timezone.
              </p>
            </div>
            <Link
              href="/register"
              className="round-link"
              aria-label="Get started booking"
            >
              <ArrowUpRight />
            </Link>
          </div>
          <div className="journey-mini">
            <Files size={22} />
            <span>
              Your appointments & records.
              <br />
              <strong>One place to come back to.</strong>
            </span>
            <Check size={21} />
          </div>
          <div className="panel-bottom">
            <span>
              Thoughtfully connected.
              <br />
              From booking to follow-up.
            </span>
            <span className="outline-circle">
              <Stethoscope size={28} />
            </span>
          </div>
        </div>
      </section>
      <section className="benefit-strip">
        <div className="container">
          <span>
            <CalendarDays /> Book around your day
          </span>
          <span>
            <Stethoscope /> Choose your clinic’s doctors
          </span>
          <span>
            <Files /> Keep your care organized
          </span>
        </div>
      </section>
      <section className="section container" id="how-it-works">
        <div className="section-heading">
          <p className="eyebrow">Simple by design</p>
          <h2>
            From “I need an appointment”
            <br />
            to “it’s taken care of.”
          </h2>
        </div>
        <div className="three-grid">
          {[
            [
              "01",
              "Find the right clinic",
              "Explore clinics and their active doctors. See specializations and consultation fees before you choose.",
            ],
            [
              "02",
              "Choose a real opening",
              "Pick a date and an available time. Availability is checked again when you book.",
            ],
            [
              "03",
              "Confirm and stay connected",
              "Pay securely through Stripe, then follow your appointment status and view your own care records.",
            ],
          ].map(([n, title, body]) => (
            <article className="step" key={n}>
              <span className="step-number">{n}</span>
              <h3>{title}</h3>
              <p>{body}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="clinic-feature container" id="for-clinics">
        <div>
          <p className="eyebrow">For the people behind the care</p>
          <h2>
            A calmer day
            <br />
            at your clinic.
          </h2>
          <p>
            Give doctors, receptionists, and clinic administrators the tools for
            their part of the patient journey.
          </p>
          <Link href="/login" className="button light">
            Open your workspace <ArrowUpRight size={18} />
          </Link>
        </div>
        <div className="feature-list">
          {[
            [
              CalendarDays,
              "Schedules that reflect real life",
              "Weekly shifts, clinic closures, and doctor leave inform the available booking times.",
            ],
            [
              Stethoscope,
              "Room to focus on patients",
              "Doctors manage assigned appointments, author medical records, and issue structured prescriptions.",
            ],
            [
              ShieldCheck,
              "The right access for each role",
              "Clinic-specific staff access. Clinical records stay limited to the patient and authoring doctor.",
            ],
          ].map(([Icon, title, body], i) => {
            const I = Icon as typeof CalendarDays;
            return (
              <article key={i}>
                <I size={24} />
                <div>
                  <h3>{String(title)}</h3>
                  <p>{String(body)}</p>
                </div>
              </article>
            );
          })}
        </div>
      </section>
      <section className="section container two-grid">
        <article className="feature-card">
          <CreditCard />
          <p className="eyebrow">Payments, without the guesswork</p>
          <h2>
            Clear fees.
            <br />A secure checkout.
          </h2>
          <p>
            Your clinic sets the consultation fee. Stripe handles payment
            details, and your portal shows the payment status confirmed by the
            service.
          </p>
        </article>
        <article className="feature-card">
          <ShieldCheck />
          <p className="eyebrow">Your records are personal</p>
          <h2>
            Care information.
            <br />
            With considered access.
          </h2>
          <p>
            Patients see their own records and prescriptions. Administrative
            clinic roles do not automatically grant access to clinical content.
          </p>
          <Link href="/privacy" className="text-link">
            Read about privacy <ArrowRight size={17} />
          </Link>
        </article>
      </section>
      <section className="sample-quote container">
        <p className="eyebrow">
          An example of the experience · sample testimonial
        </p>
        <blockquote>
          “One place to book my visit and come back to my care notes. That’s the
          kind of simple I need.”
        </blockquote>
        <p>
          Illustrative patient perspective — not a verified customer review.
        </p>
      </section>
      <section className="section container faq">
        <div>
          <p className="eyebrow">A few things to know</p>
          <h2>
            Questions,
            <br />
            answered.
          </h2>
          <Clock3 size={36} />
        </div>
        <div>
          {[
            [
              "Can I choose my doctor?",
              "Yes. After signing in, select an active clinic to explore its active doctors, specializations, and consultation fees.",
            ],
            [
              "Can I cancel an appointment?",
              "Yes, from the appointment details. Patient cancellation at least five hours before the clinic-local appointment time is refundable, including the exact five-hour boundary. Later patient cancellation is non-refundable. The backend determines the final outcome.",
            ],
            [
              "Can I change the time of a booking?",
              "The supported process is to cancel your existing appointment and make a new booking. Review cancellation eligibility first.",
            ],
            [
              "Who can see my medical records?",
              "The patient and the doctor who authored the record. Staff and administrators do not automatically receive clinical access.",
            ],
            [
              "What if a payment is still processing?",
              "Keep the payment status page open or return through your appointment. Confirmation depends on the payment update received by the backend.",
            ],
          ].map(([title, body]) => (
            <details key={title}>
              <summary>{title}</summary>
              <p>{body}</p>
            </details>
          ))}
        </div>
      </section>
      <section className="contact-section container">
        <div>
          <p className="eyebrow">Contact</p>
          <h2>Need help with a visit?</h2>
          <p>
            Sign in to find your clinic’s contact details. For urgent medical
            needs, contact your local emergency service.
          </p>
          <Link href="/clinics" className="button secondary">
            Find clinic contact details <ArrowUpRight size={18} />
          </Link>
        </div>
        <form className="contact-form">
          <label>
            Your email
            <input type="email" disabled placeholder="you@example.com" />
          </label>
          <label>
            Message
            <textarea
              disabled
              placeholder="Contact messaging is not available here yet."
            />
          </label>
          <button className="button secondary" disabled>
            Message sending unavailable
          </button>
          <small>
            This form is not connected to a messaging service. Please contact
            your clinic directly.
          </small>
        </form>
      </section>
      <section className="bottom-cta container">
        <div>
          <p className="eyebrow">Start with one simple step</p>
          <h2>Make time for your health.</h2>
        </div>
        <Link href="/register" className="button primary large">
          Get started <ArrowUpRight size={20} />
        </Link>
      </section>
    </main>
  );
}
