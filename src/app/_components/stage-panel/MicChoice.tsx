"use client";
// Which microphone is in use, and the other inputs to pick instead. The choice is
// saved, so a Bluetooth headset can be used on purpose.
import { useEffect, useState } from "react";

import { chooseMicrophone, watchMicrophone, type MicInfo } from "../main/audio";
import { micName } from "../main/mic";

export function MicChoice({ busy }: { busy: boolean }) {
  const [info, setInfo] = useState<MicInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => watchMicrophone(setInfo), []);
  const choose = (label: string | null) => {
    setError(null);
    chooseMicrophone(label).catch((e: unknown) =>
      setError(e instanceof Error ? e.message : "Couldn't change the mic."),
    );
  };
  if (!info) return <p className="ms-muted">Mic: opens on your first tap.</p>;
  return (
    <div className="sp-mic">
      <p className="label">
        Mic: {info.inUse ? micName(info.inUse) : "none open"}
      </p>
      {(error ?? info.problem) && (
        <p role="alert" className="ms-muted">
          {error ?? info.problem}
        </p>
      )}
      {info.inputs.length > 1 && (
        <select
          aria-label="Microphone"
          disabled={busy}
          value={info.saved ?? ""}
          onChange={(e) => choose(e.target.value || null)}
        >
          <option value="">Automatic</option>
          {info.inputs.map((i) => (
            <option key={i.deviceId} value={i.label}>
              {micName(i.label)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
