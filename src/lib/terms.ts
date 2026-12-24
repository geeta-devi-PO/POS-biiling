export const TERMS_VERSION = '2026-DPDP-1.0';
export const PRIVACY_VERSION = '2026-DPDP-1.0';

export const GRIEVANCE_CONTACT = {
  role: 'Designated Grievance Officer (BB.com)',
  email: 'grievance@bb-pos.com',
  acknowledgement: 'Acknowledged within 24 hours; resolved within statutory DPDP timelines',
  authority: 'Data Protection Board of India (DPBI) for unresolved escalations',
};

export interface DpdpNoticeItem {
  category: string;
  fields: string;
  purpose: string;
  retention: string;
}

export const DPDP_NOTICE_ITEMS: DpdpNoticeItem[] = [
  {
    category: 'Merchant & Account Identity',
    fields: 'Email ID, Shop / Business Name, Business Type, Mobile Number, Physical Address',
    purpose:
      'Account authentication, multi-tenant workspace provisioning, receipt headers, and BB Admin profile verification.',
    retention:
      'Retained while account is active; erased upon verified consent withdrawal / closure subject to statutory audit holds (or after 3 years of inactivity with prior notice under DPDP Rules, 2025).',
  },
  {
    category: 'Tax & Statutory Registrations',
    fields: 'GSTIN, FSSAI License Number, Currency Code, Tax Rate',
    purpose:
      'Generating compliant POS bills, 80mm receipts, and CA Audit GST Tax Invoices strictly as configured by the merchant.',
    retention:
      'Retained while account is active or as required under Indian GST & tax record-keeping statutes.',
  },
  {
    category: 'Billing & Customer Transaction Data',
    fields: 'Bill Number, Itemized Sales, Customer Name, Optional Customer Mobile, Buyer GSTIN / Address',
    purpose:
      'Counter checkout, sales ledger, daily register closing, and CA/GST tax audit reconciliation.',
    retention:
      'Retained for merchant bookkeeping and up to 8 years where statutory GST/income-tax audit laws apply.',
  },
  {
    category: 'Consent & Security Audit Logs',
    fields: 'Consent Flag, Terms & Privacy Versions, UTC Timestamp, User Agent, Profile Change Requests',
    purpose:
      'Verifiable proof of free, specific, informed consent (Section 6), fraud prevention, and security incident logging (Rule 6).',
    retention:
      'Minimum 1 year for technical security logs and for the duration of compliance verification under the DPDP Act & Rules, 2025.',
  },
];

export interface LegalSection {
  title: string;
  body: string;
}

export const PRIVACY_SECTIONS: LegalSection[] = [
  {
    title: '1. Standalone Notice & Data Fiduciary Identity (Section 5 & Rule 3)',
    body: 'This Privacy Policy serves as an itemized Notice under Section 5 of India’s Digital Personal Data Protection (DPDP) Act, 2023 and Rule 3 of the DPDP Rules, 2025. Business Buddy POS ("Platform") is operated by BB.com as the Data Fiduciary for merchant registration and consent records. For customer details entered into bills by a shopkeeper, the shopkeeper acts as the primary merchant fiduciary for their retail customers and instructs the Platform solely to store and print invoices.',
  },
  {
    title: '2. Purpose Limitation & Data Minimization (Sections 4 & 6)',
    body: 'Personal data is collected strictly for the explicit, lawful purposes itemized in our DPDP Notice Table above—specifically cloud POS operation, inventory management, tax invoicing, CA audit readiness, and account security. BB.com does not sell, rent, or repurpose your personal or customer billing data for third-party advertising, behavioral profiling, or unrelated commercial use.',
  },
  {
    title: '3. Free, Specific & Informed Consent and Withdrawal Rights (Section 6)',
    body: 'Your consent is obtained through clear affirmative action at registration without pre-ticked boxes or bundled unrelated terms. You have the right to withdraw consent at any time via Settings → Privacy, Consent & DPDP Rights or by writing to our Grievance Officer. Withdrawal stops future non-mandatory processing; however, statutory GST/tax invoices and security logs required by Indian law may be retained solely for legal compliance.',
  },
  {
    title: '4. Reasonable Security Safeguards & Breach Notification (Section 8(5) & Rule 6)',
    body: 'In compliance with Rule 6 of the DPDP Rules, 2025, BB.com implements technical and organizational safeguards including TLS encryption in transit, encrypted cloud storage at rest, strict multi-tenant Row-Level Security (RLS) isolating every shop, immutable consent/profile triggers, role-based admin controls, and access audit logging. In the unlikely event of a personal data breach, BB.com will notify the Data Protection Board of India (DPBI) and affected users without undue delay and within prescribed statutory timelines (including the 72-hour notification standard).',
  },
  {
    title: '5. Storage Limitation, Retention & Erasure (Section 8(7) & Rule 8)',
    body: 'Personal data is not retained indefinitely. Upon account deletion, consent withdrawal, or completion of the specified purpose, personal data is erased from active systems unless retention is mandated by GST, accounting, or other Indian laws. In line with Rule 8 of the DPDP Rules, 2025, inactive merchant accounts are notified prior to automated data erasure.',
  },
  {
    title: '6. Data Principal Rights & Age Confirmation (Sections 9, 11–14)',
    body: 'Under the DPDP Act, 2023, you have the right to: (a) obtain a summary of personal data processed and processing activities (exportable anytime in Settings); (b) request correction, completion, or updating of inaccurate data (via Settings or Admin-verified Mobile/Address change requests); (c) request erasure where retention is no longer legally required; and (d) nominate another individual to exercise your rights in the event of death or incapacity. By registering, you confirm you are at least 18 years old (services are strictly for adult commercial merchants and not directed at children under 18).',
  },
  {
    title: '7. Grievance Redressal & DPBI Escalation (Section 13)',
    body: `Questions, consent withdrawals, correction/erasure requests, or privacy grievances may be submitted directly from Settings or emailed to ${GRIEVANCE_CONTACT.email}. If a grievance remains unresolved after exhausting our internal redressal channel, you have the right to file a complaint with the Data Protection Board of India (DPBI).`,
  },
];

export const TERMS_SECTIONS: LegalSection[] = [
  {
    title: '1. Platform Scope & Merchant Eligibility',
    body: 'Business Buddy POS ("Platform"), operated by BB.com, provides cloud point-of-sale, inventory management, custom billing, GST Tax Invoice generation, and analytics services for authorized businesses. You represent that you are 18 years of age or older and legally authorized to accept these Terms on behalf of the registered merchant.',
  },
  {
    title: '2. Registration Accuracy & Locked Business Profile',
    body: 'You agree to furnish accurate business details including Shop/Business Name, Business Type, Email ID, Mobile Number, and Physical Address. To safeguard invoice integrity and prevent impersonation, Shop Name and Business Type are locked after registration, and Mobile Number or Address updates require verification and approval by BB Admin.',
  },
  {
    title: '3. Tax, GST, FSSAI & CA Audit Compliance',
    body: 'Configurable tax rates, GSTIN/FSSAI fields, monthly invoice sequences, and CA Audit GST Tax Invoice templates are provided as productivity tools. The shopkeeper remains solely responsible for verifying HSN/SAC codes, tax slabs, customer GSTINs, pricing, discounts, and statutory tax filings under Indian GST and food safety laws, as well as obtaining appropriate notice/consent when collecting customer phone numbers or buyer GSTINs at the counter.',
  },
  {
    title: '4. Data Protection & Consent Incorporation',
    body: 'All processing of personal data under these Terms is governed by the Business Buddy Privacy Policy & DPDP Notice (compliant with India’s DPDP Act, 2023 and DPDP Rules, 2025), incorporating strict purpose limitation, transparency, affirmative consent, and security safeguards.',
  },
  {
    title: '5. Account Hold, Revocation & Termination',
    body: 'BB.com may place an account on hold, revoke POS access, or terminate access for unlawful usage, fraudulent billing, security threats, or unresolved compliance violations. Shopkeepers may continue to access DPDP grievance/erasure channels even during account hold or restriction.',
  },
  {
    title: '6. Intellectual Property & Limitation of Liability',
    body: 'All software, interfaces, and trademarks belong exclusively to BB.com (All rights reserved by BB.com since 2026). The Platform is provided on an "as-is" basis; to the extent permitted by Indian law, BB.com is not liable for indirect business losses, statutory tax penalties, or third-party connectivity/hardware failures.',
  },
];
