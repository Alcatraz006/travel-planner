"use client";
import { useEffect, useRef, useState } from "react";
import { WizardShell } from "@/components/layout/wizard-shell";
import { ActionLink, Button, Card, StatusLabel } from "@/components/ui/primitives";

export default function PlanningPreview() {
  const [method, setMethod] = useState<"manual" | "auto" | null>(null);
  const [step, setStep] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousStep = useRef(step);
  useEffect(() => {
    if (previousStep.current !== step) heading.current?.focus();
    previousStep.current = step;
  }, [step]);
  return <WizardShell step={step} total={2} backHref="/" onBack={step === 2 ? () => setStep(1) : undefined} actions={step === 1 ?
    <Button disabled={!method} onClick={() => setStep(2)}>Lanjutkan demo</Button> :
    <ActionLink href="/">Selesai demo</ActionLink>
  }>
    <div className="stack">
      <StatusLabel>Pratinjau antarmuka — tidak membuat perjalanan atau menyimpan data.</StatusLabel>
      {step === 1 ? <>
        <h1 ref={heading} tabIndex={-1}>Pilih cara merencanakan</h1>
        <fieldset className="stack">
          <legend className="text-muted">Metode perencanaan</legend>
          <label className="option"><input type="radio" name="method" checked={method === "manual"} onChange={() => setMethod("manual")} /><span><strong>Pilih sendiri</strong><br />Tentukan destinasi yang ingin dikunjungi.</span></label>
          <label className="option"><input type="radio" name="method" checked={method === "auto"} onChange={() => setMethod("auto")} /><span><strong>Buatkan untuk saya</strong><br />Dapatkan rekomendasi berdasarkan preferensi.</span></label>
        </fieldset>
      </> : <>
        <h1 ref={heading} tabIndex={-1}>Ringkasan pilihan demo</h1>
        <Card><h2>{method === "manual" ? "Pilih sendiri" : "Buatkan untuk saya"}</h2><p>Alur perencanaan yang sebenarnya akan dibangun pada paket pekerjaan berikutnya.</p></Card>
      </>}
    </div>
  </WizardShell>;
}
