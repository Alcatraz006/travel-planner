import type { ReactNode } from "react";
import { ActionLink, Button } from "@/components/ui/primitives";

export function WizardShell({ step, total, backHref, onBack, children, actions }: { step: number; total: number; backHref: string; onBack?: () => void; children: ReactNode; actions: ReactNode }) {
  return <div className="wizard-shell">
    <a href="#main-content" className="skip-link button button-primary">Lewati ke konten</a>
    <header className="wizard-header page-container">
      <div className="header-row">
        {onBack ? <Button variant="secondary" onClick={onBack}>Kembali</Button> : <ActionLink variant="secondary" href={backHref}>Kembali</ActionLink>}
        <p className="text-muted">Langkah {step} dari {total}</p>
      </div>
      <div aria-hidden="true" className="wizard-progress">{Array.from({ length: total }, (_, index) => <span key={index} data-complete={index < step} />)}</div>
    </header>
    <main id="main-content" tabIndex={-1} className="page-container wizard-main">{children}</main>
    <footer className="wizard-footer page-container"><div className="button-row">{actions}</div></footer>
  </div>;
}
