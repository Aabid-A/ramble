"use client";
// Which microphone is in use, and the other inputs to pick instead. The choice is
// saved, so a Bluetooth headset can be used on purpose.
import { useEffect, useState } from "react";

import { chooseMicrophone, watchMicrophone, type MicInfo } from "../main/audio";

export function MicChoice({ busy }: { busy: boolean }) {
  const [info, setInfo] = useState<MicInfo | null>(null);
  useEffect(() => watchMicrophone(setInfo), []);
  if (!info) return <p className="ms-muted">Mic: opens on your first tap.</p>;
  return (
    <div className="sp-mic">
      <p className="label">Mic: {info.inUse || "unknown"}</p>
      {info.inputs.length > 1 && (
        <select
          aria-label="Microphone"
          disabled={busy}
          value={info.saved ?? ""}
          onChange={(e) => void chooseMicrophone(e.target.value || null)}
        >
          <option value="">Automatic</option>
          {info.inputs.map((i) => (
            <option key={i.deviceId} value={i.label}>
              {i.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
