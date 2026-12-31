export function parseSceneWindow(startTime, endTime) {
  const start = startTime === "" ? undefined : Number(startTime);
  const end = endTime === "" ? undefined : Number(endTime);
  if (start !== undefined && (!Number.isFinite(start) || start < 0)) {
    return { error: "Start time cannot be negative." };
  }
  if (end !== undefined && (!Number.isFinite(end) || end < 0)) {
    return { error: "End time cannot be negative." };
  }
  if (start !== undefined && end !== undefined && end <= start) {
    return { error: "End time must be after start time." };
  }
  if (start === undefined && end === undefined) return { window: undefined };
  return { window: { startTime: start, endTime: end } };
}

export default function SceneWindowFields({ startTime, endTime, onStartChange, onEndChange, disabled }) {
  return (
    <fieldset className="scene-window" disabled={disabled}>
      <legend>Scene window (optional, seconds)</legend>
      <label>
        Start
        <input
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          placeholder="0"
          value={startTime}
          onChange={(event) => onStartChange(event.target.value)}
        />
      </label>
      <label>
        End
        <input
          type="number"
          min="0"
          step="1"
          inputMode="numeric"
          placeholder="End"
          value={endTime}
          onChange={(event) => onEndChange(event.target.value)}
        />
      </label>
    </fieldset>
  );
}
