export default function SceneWindowInputs({
  idPrefix,
  startTime,
  endTime,
  onStartChange,
  onEndChange,
  disabled,
  hint = "Optional scene window (seconds or MM:SS)"
}) {
  const hasValue = Boolean(startTime.trim() || endTime.trim());

  return (
    <div className="scene-window-bar">
      <div className="scene-window-header">
        <span className="scene-window-label">{hint}</span>
        {hasValue && (
          <button
            type="button"
            className="scene-window-clear"
            onClick={() => {
              onStartChange("");
              onEndChange("");
            }}
            disabled={disabled}
          >
            Clear window
          </button>
        )}
      </div>
      <div className="scene-window-fields">
        <label className="scene-window-field" htmlFor={`${idPrefix}-start`}>
          <span>Start</span>
          <input
            id={`${idPrefix}-start`}
            type="text"
            inputMode="decimal"
            className="scene-window-input"
            placeholder="0:15 or 15"
            value={startTime}
            onChange={(e) => onStartChange(e.target.value)}
            disabled={disabled}
          />
        </label>
        <label className="scene-window-field" htmlFor={`${idPrefix}-end`}>
          <span>End</span>
          <input
            id={`${idPrefix}-end`}
            type="text"
            inputMode="decimal"
            className="scene-window-input"
            placeholder="0:45 or 45"
            value={endTime}
            onChange={(e) => onEndChange(e.target.value)}
            disabled={disabled}
          />
        </label>
      </div>
    </div>
  );
}
