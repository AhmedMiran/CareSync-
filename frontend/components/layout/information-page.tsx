import Link from "next/link";
const pages = {
  about: {
    title: "Care, with fewer loose ends.",
    intro:
      "CareSync connects clinic appointments, staff scheduling, and personal care records in one place.",
    sections: [
      [
        "For patients",
        "Find active clinics, choose a doctor, and book an available appointment. Follow your booking and payment status, and read your own medical records and prescriptions.",
      ],
      [
        "For clinic teams",
        "Doctors manage their availability and clinical work. Receptionists support appointment booking. Clinic administrators manage their own clinic and staff.",
      ],
      [
        "A focused platform",
        "CareSync supports scheduled clinic care. It does not provide emergency services, medical advice, messaging, video consultations, or insurance claims.",
      ],
    ],
  },
  privacy: {
    title: "Your care information is personal.",
    intro:
      "This page describes how this application handles information. The deploying clinic must publish its complete privacy notice, operator identity, retention policy, and contact details before public launch.",
    sections: [
      [
        "Access to clinical content",
        "Medical records and prescriptions are limited to the patient and the authoring doctor by the backend. Administrative clinic roles do not automatically grant clinical access. Internal notes are omitted from ordinary patient views.",
      ],
      [
        "Sign-in and browser storage",
        "Session credentials use HTTP-only cookies. Clinical responses are not persisted in browser storage. Payment and appointment references may be retained for the current browser session to recover payment status. Sign out on shared devices.",
      ],
      [
        "Payment processing",
        "Stripe collects payment details through its payment interface. Card numbers are not sent to the Django application.",
      ],
      [
        "Questions and requests",
        "Contact your clinic using its published phone or email for privacy questions. Account deletion and medical retention requests are not automated by this frontend.",
      ],
    ],
  },
  terms: {
    title: "Using CareSync",
    intro:
      "These are product-use notes, not a finalized legal agreement. The deploying operator must provide its applicable terms and operator details before public launch.",
    sections: [
      [
        "Scheduled care",
        "Use CareSync for clinic appointments and care records. It is not an emergency service. Contact local emergency services when urgent help is needed.",
      ],
      [
        "Bookings and payments",
        "Available slots may be taken before submission. A paid booking is confirmed only after the backend processes payment confirmation. Consultation fees and currency are supplied by the backend.",
      ],
      [
        "Cancellation",
        "Patient cancellations at least five hours before clinic-local appointment time qualify for a refund, including the exact five-hour boundary. Later patient cancellations are non-refundable. The service determines eligibility and refund status.",
      ],
      [
        "Changing an appointment",
        "Rescheduling is not supported as a single action. Cancel the current appointment and create another after reviewing the cancellation policy.",
      ],
    ],
  },
  accessibility: {
    title: "Care should be easier to access.",
    intro:
      "CareSync is designed to support keyboard navigation, readable content, and clear feedback. This is an accessibility approach statement, not a certification of complete conformance.",
    sections: [
      [
        "Using the interface",
        "Use the Skip to content link to reach the page, Tab to move between controls, and Enter or Space to activate buttons. Form fields have visible labels. Statuses use text and icons as well as color.",
      ],
      [
        "Display preferences",
        "The interface adapts to smaller screens and larger text. Reduced-motion preferences are respected. Wide tables can be scrolled horizontally.",
      ],
      [
        "Help and feedback",
        "If something prevents you from booking or accessing your records, contact your clinic by phone or email. A dedicated accessibility feedback endpoint is not currently available.",
      ],
    ],
  },
};
export function InformationPage({ kind }: { kind: keyof typeof pages }) {
  const page = pages[kind];
  return (
    <main id="main" className="container prose">
      <p className="eyebrow">CareSync · {kind}</p>
      <h1>{page.title}</h1>
      <p>{page.intro}</p>
      {page.sections.map(([title, body]) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{body}</p>
        </section>
      ))}
      <Link className="text-link" href="/">
        Back to home →
      </Link>
    </main>
  );
}
