import { useEffect, useId, useRef, useState } from 'react';
import { Lock, ShieldCheck, X } from 'lucide-react';
import {
  DPDP_NOTICE_ITEMS,
  GRIEVANCE_CONTACT,
  PRIVACY_SECTIONS,
  PRIVACY_VERSION,
  TERMS_SECTIONS,
  TERMS_VERSION,
} from '@/lib/terms';

export type LegalTab = 'privacy' | 'terms';

interface LegalDialogProps {
  open: boolean;
  initialTab?: LegalTab;
  showAcceptButton?: boolean;
  onClose: () => void;
  onAcceptAll?: () => void;
}

export default function LegalDialog({
  open,
  initialTab = 'privacy',
  showAcceptButton = false,
  onClose,
  onAcceptAll,
}: LegalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const [tab, setTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/60"
    >
      <div className="flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white rounded-t-2xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-emerald-300" />
            </div>
            <div className="min-w-0">
              <h1 id={titleId} className="text-base font-semibold truncate">
                DPDP Privacy Policy &amp; Terms of Service
              </h1>
              <p className="text-[11px] text-slate-300 truncate">
                Compliant with India&apos;s DPDP Act, 2023 &amp; DPDP Rules, 2025 &middot; v{PRIVACY_VERSION}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal notice dialog"
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-2 px-5 pt-3 border-b border-slate-200 bg-slate-50/70">
          <button
            type="button"
            onClick={() => setTab('privacy')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'privacy'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Privacy Policy &amp; DPDP Notice (v{PRIVACY_VERSION})
          </button>
          <button
            type="button"
            onClick={() => setTab('terms')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'terms'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Terms &amp; Conditions (v{TERMS_VERSION})
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs text-slate-600">
          {tab === 'privacy' ? (
            <>
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-1.5">
                <p className="font-semibold text-emerald-900">
                  Itemized Notice Under Section 5 (DPDP Act, 2023) &amp; Rule 3 (DPDP Rules, 2025)
                </p>
                <p className="text-emerald-800 leading-relaxed">
                  Below is the transparent breakdown of personal data collected, strict purpose
                  limitation, and lifecycle retention before you provide consent.
                </p>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
                      <th className="p-2.5 font-semibold">Category</th>
                      <th className="p-2.5 font-semibold">Data Collected</th>
                      <th className="p-2.5 font-semibold">Strict Purpose Limitation</th>
                      <th className="p-2.5 font-semibold">Retention &amp; Erasure</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {DPDP_NOTICE_ITEMS.map((item) => (
                      <tr key={item.category} className="align-top">
                        <td className="p-2.5 font-semibold text-slate-900 whitespace-nowrap">
                          {item.category}
                        </td>
                        <td className="p-2.5 text-slate-600">{item.fields}</td>
                        <td className="p-2.5 text-slate-600">{item.purpose}</td>
                        <td className="p-2.5 text-slate-500">{item.retention}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3.5">
                {PRIVACY_SECTIONS.map((sec) => (
                  <section key={sec.title} className="space-y-1">
                    <h2 className="text-xs font-semibold text-slate-900">{sec.title}</h2>
                    <p className="text-xs leading-relaxed text-slate-600">{sec.body}</p>
                  </section>
                ))}
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-600" />
                  Grievance Redressal &amp; Data Protection Contact
                </p>
                <p className="text-slate-600">
                  {GRIEVANCE_CONTACT.role} &middot;{' '}
                  <span className="font-mono font-medium text-slate-900">
                    {GRIEVANCE_CONTACT.email}
                  </span>
                </p>
                <p className="text-slate-500 text-[11px]">
                  {GRIEVANCE_CONTACT.acknowledgement}. Escalation authority:{' '}
                  {GRIEVANCE_CONTACT.authority}.
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-3.5">
              {TERMS_SECTIONS.map((sec) => (
                <section key={sec.title} className="space-y-1">
                  <h2 className="text-xs font-semibold text-slate-900">{sec.title}</h2>
                  <p className="text-xs leading-relaxed text-slate-600">{sec.body}</p>
                </section>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 px-5 py-4 border-t border-slate-100 bg-slate-50/70 rounded-b-2xl">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Close
          </button>
          {showAcceptButton && onAcceptAll && (
            <button
              type="button"
              onClick={() => {
                onAcceptAll();
                onClose();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              I Agree to Privacy Notice &amp; Terms
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}

